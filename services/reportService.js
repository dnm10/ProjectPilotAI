const Groq = require('groq-sdk');
const supabase = require('../config/supabase');
const ReportModel = require('../models/reportModel');
const DashboardModel = require('../models/dashboardModel');
const { validateVersion, serializeReport } = require('../schemas/reportSchema');

const groq = process.env.GROQ_API_KEY
  ? new Groq({ apiKey: process.env.GROQ_API_KEY })
  : null;

function getMondayDateString(dateInput) {
  const date = dateInput ? new Date(dateInput) : new Date();
  const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const day = validDate.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(validDate);
  monday.setDate(validDate.getDate() + diff);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, '0');
  const d = String(monday.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildWeeklyTaskBreakdown(tickets = [], sprintName = 'Active Sprint') {
  const mapTask = (t) => ({
    id: t.id,
    title: t.title,
    status: t.status || 'todo',
    priority: t.priority || 'medium',
    story_points: Number(t.story_points) || 0,
    assignee: t.profiles?.full_name || t.profiles?.email || 'Unassigned',
    sprint_name: sprintName,
  });

  const mapped = tickets.map(mapTask);
  const completed = mapped.filter((t) => t.status === 'done');
  const inProgress = mapped.filter(
    (t) => t.status === 'in_progress' || t.status === 'in_review'
  );
  const toBeDone = mapped.filter((t) => t.status === 'todo');

  const totalPoints = mapped.reduce((sum, t) => sum + t.story_points, 0);
  const completedPoints = completed.reduce((sum, t) => sum + t.story_points, 0);

  return {
    total_assigned: mapped.length,
    completed,
    in_progress: inProgress,
    to_be_done: toBeDone,
    total_points: totalPoints,
    completed_points: completedPoints,
  };
}

function buildDeterministicWeeklyTexts(teamName, weekStart, sprintName, breakdown) {
  const completionPct =
    breakdown.total_points > 0
      ? Math.round((breakdown.completed_points / breakdown.total_points) * 100)
      : breakdown.total_assigned > 0
        ? Math.round((breakdown.completed.length / breakdown.total_assigned) * 100)
        : 0;

  const formatList = (items, emptyMsg) =>
    items.length > 0
      ? items
          .slice(0, 8)
          .map((t) => `• ${t.title} (${t.story_points} pts — ${t.assignee})`)
          .join('\n')
      : `• ${emptyMsg}`;

  const technical_version_text = `### 1. Weekly Task Tracking (${weekStart})
• Total Assigned Tasks: ${breakdown.total_assigned} (${breakdown.total_points} story points) in ${sprintName}
• Completed Tasks (${breakdown.completed.length}): ${breakdown.completed_points} story points closed (${completionPct}% completion)
• In Progress / In Review (${breakdown.in_progress.length}): Active development & peer reviews underway
• To Be Done (${breakdown.to_be_done.length}): Remaining backlog items queued for completion

### 2. Completed Tasks This Week
${formatList(breakdown.completed, 'No tasks marked Done yet for this week.')}

### 3. In Progress & To Be Done
${formatList(breakdown.in_progress, 'No tasks currently In Progress / In Review.')}
${breakdown.to_be_done.length > 0 ? `\nPending To Be Done:\n${formatList(breakdown.to_be_done, '')}` : ''}`;

  const stakeholder_version_text = `### 1. Executive Weekly Summary — ${teamName}
For the week of ${weekStart} (${sprintName}), the team tracked ${breakdown.total_assigned} assigned deliverable(s) totaling ${breakdown.total_points} story points. Currently, ${breakdown.completed.length} task(s) (${completionPct}% of points) are completed.

### 2. Completed vs. Remaining Milestones
• Completed: ${breakdown.completed.length} deliverable(s) finished (${breakdown.completed_points} pts)
• Active Work: ${breakdown.in_progress.length} deliverable(s) in development or review
• Remaining To Be Done: ${breakdown.to_be_done.length} deliverable(s) queued next

### 3. Next Steps & Outlook
${breakdown.to_be_done.length > 0 || breakdown.in_progress.length > 0 ? `Focus remains on closing the ${breakdown.in_progress.length} in-flight task(s) and completing the remaining ${breakdown.to_be_done.length} planned item(s).` : 'All tracked tasks for this sprint period are complete.'}`;

  return { technical_version_text, stakeholder_version_text };
}

/**
 * Custom Service Error with HTTP status code
 */
class ServiceError extends Error {
  constructor(message, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Report Service
 * Implements business logic and access control for Reports.
 */
class ReportService {
  /**
   * Resolves the team ID for the requesting user context.
   * Checks context, then user's membership, then first available team in Supabase.
   * @param {object} context - { userId, teamId }
   * @returns {Promise<string>}
   */
  static async resolveUserTeamId(context = {}) {
    if (context.teamId) {
      return context.teamId;
    }

    if (context.userId) {
      const { teamId, error } = await ReportModel.findUserTeamId(context.userId);

      if (error) {
        throw new ServiceError(`Failed to determine user team: ${error.message}`, 500);
      }

      if (teamId) {
        return teamId;
      }
    }

    // Dynamic fallback: select primary active team from Supabase database
    const supabase = require('../config/supabase');
    const { data: teamData, error: teamError } = await supabase
      .from('teams')
      .select('id')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (teamError) {
      throw new ServiceError(`Failed to query teams: ${teamError.message}`, 500);
    }

    if (teamData && teamData.id) {
      return teamData.id;
    }

    throw new ServiceError('No team found in database', 404);
  }

  /**
   * Retrieves available report weeks for a team from the database.
   * @param {object} context
   * @returns {Promise<Array>}
   */
  static async getReportWeeks(context) {
    const teamId = await this.resolveUserTeamId(context);
    const { data, error } = await ReportModel.findWeeksByTeamId(teamId);

    if (error) {
      throw new ServiceError(`Database error fetching report weeks: ${error.message}`, 500);
    }

    return (data || []).map((r, index) => {
      const formattedDate = new Date(r.week_start).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return {
        weekStart: r.week_start,
        label: `Week of ${formattedDate}`,
        sprintName: `Sprint Report #${data.length - index}`,
      };
    });
  }

  /**
   * Retrieves the latest report for the authenticated user's team.
   * @param {object} context - { userId, teamId }
   * @param {string|undefined} versionParam
   * @param {string|undefined} weekStart
   * @returns {Promise<object>}
   */
  static async getLatestReport(context, versionParam, weekStart) {
    // 1. Validate version parameter
    const { isValid, sanitizedVersion, error: validationError } = validateVersion(versionParam);
    if (!isValid) {
      throw new ServiceError(validationError, 400);
    }

    // 2. Resolve the user's team
    const teamId = await this.resolveUserTeamId(context);

    // 3. Query report from database (by week_start if supplied, or latest)
    let report = null;
    if (weekStart) {
      const { data, error: dbError } = await ReportModel.findByTeamAndWeek(teamId, weekStart);
      if (dbError) {
        throw new ServiceError(`Database error fetching report: ${dbError.message}`, 500);
      }
      report = data;
    }

    if (!report) {
      const { data, error: dbError } = await ReportModel.findLatestByTeamId(teamId);
      if (dbError) {
        throw new ServiceError(`Database error fetching latest report: ${dbError.message}`, 500);
      }
      report = data;
    }

    if (!report) {
      throw new ServiceError('No report found for this team', 404);
    }

    // 4. Serialize according to requested version schema
    const serializedReport = serializeReport(report, sanitizedVersion);

    return {
      success: true,
      report: serializedReport,
    };
  }

  /**
   * Retrieves a specific report by ID, verifying team ownership.
   * @param {object} context - { userId, teamId }
   * @param {string} reportId
   * @returns {Promise<object>}
   */
  static async getReportById(context, reportId) {
    if (!reportId || !reportId.trim()) {
      throw new ServiceError('Report ID is required', 400);
    }

    // 1. Resolve user's team
    const teamId = await this.resolveUserTeamId(context);

    // 2. Query the report
    const { data: report, error: dbError } = await ReportModel.findById(reportId.trim());

    if (dbError) {
      throw new ServiceError(`Database error fetching report: ${dbError.message}`, 500);
    }

    // 3. Verify existence and cross-team security
    if (!report || report.team_id !== teamId) {
      // Return 404 for both non-existent and cross-team access to prevent ID probing
      throw new ServiceError('Report not found', 404);
    }

    // 4. Return serialized full report
    const serializedReport = serializeReport(report, null);

    return {
      success: true,
      report: serializedReport,
    };
  }

  /**
   * Generates (or refreshes) a weekly report for the team based on live sprints & tickets,
   * tracking tasks assigned, completed, in progress, and to be done.
   * @param {object} context - { userId, teamId }
   * @param {string|undefined} weekStartInput
   * @returns {Promise<object>}
   */
  static async generateWeeklyReport(context, weekStartInput) {
    const teamId = await this.resolveUserTeamId(context);
    const weekStart = getMondayDateString(weekStartInput);

    const [{ data: team }, sprintData, allTickets] = await Promise.all([
      supabase.from('teams').select('id, name').eq('id', teamId).maybeSingle(),
      DashboardModel.getSprintAndTickets(teamId),
      DashboardModel.getAllTeamTickets(teamId),
    ]);

    const teamName = team?.name || 'ProjectPilot Team';
    const sprintName = sprintData?.sprint?.name || 'Active Sprint';
    const relevantTickets =
      sprintData?.tickets && sprintData.tickets.length > 0
        ? sprintData.tickets
        : allTickets || [];

    const breakdown = buildWeeklyTaskBreakdown(relevantTickets, sprintName);
    let texts = buildDeterministicWeeklyTexts(teamName, weekStart, sprintName, breakdown);

    if (groq) {
      try {
        const prompt = `Generate concise weekly project reports for team "${teamName}" (week starting ${weekStart}, sprint "${sprintName}").
Use ONLY these exact task counts and lists (never invent tasks):
${JSON.stringify(breakdown)}

Return ONLY valid JSON:
{
  "technical_version_text": "Markdown with ### headings covering Weekly Task Tracking, Completed Tasks, and In Progress & To Be Done",
  "stakeholder_version_text": "Markdown with ### headings covering Executive Weekly Summary, Completed vs Remaining Milestones, and Next Steps"
}`;
        const completion = await groq.chat.completions.create({
          model: 'openai/gpt-oss-20b',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
        });
        const raw = completion.choices[0]?.message?.content || '';
        const match = raw.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[0]);
          if (parsed.technical_version_text && parsed.stakeholder_version_text) {
            texts = {
              technical_version_text: parsed.technical_version_text,
              stakeholder_version_text: parsed.stakeholder_version_text,
            };
          }
        }
      } catch (err) {
        console.warn('Groq report generation fallback:', err.message);
      }
    }

    const { data: savedReport, error: saveError } = await ReportModel.upsertReportByWeek({
      team_id: teamId,
      week_start: weekStart,
      technical_version_text: texts.technical_version_text,
      stakeholder_version_text: texts.stakeholder_version_text,
    });

    if (saveError) {
      throw new ServiceError(`Failed to save generated report: ${saveError.message}`, 500);
    }

    const serialized = serializeReport(savedReport, null);
    return {
      success: true,
      report: {
        ...serialized,
        sprint_name: sprintName,
        task_breakdown: breakdown,
      },
    };
  }
}

module.exports = {
  ReportService,
  ServiceError,
};
