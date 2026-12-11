const Groq = require('groq-sdk');
const supabase = require('../config/supabase');
const DashboardService = require('./dashboardService');
const DashboardModel = require('../models/dashboardModel');

const groq = process.env.GROQ_API_KEY
  ? new Groq({ apiKey: process.env.GROQ_API_KEY })
  : null;

/**
 * Gather live project telemetry from Supabase for the given team.
 */
async function gatherProjectContext(teamId) {
  const resolvedTeamId = await DashboardService.resolveTeamId(teamId);

  let team = null;
  if (resolvedTeamId) {
    const { data } = await supabase
      .from('teams')
      .select('id, name, github_repo_url, jira_project_key')
      .eq('id', resolvedTeamId)
      .maybeSingle();
    team = data || null;
  }

  const [summary, sprintData, allTickets, members, latestReport] = await Promise.all([
    DashboardService.getFullSummary(resolvedTeamId),
    DashboardModel.getSprintAndTickets(resolvedTeamId),
    DashboardModel.getAllTeamTickets(resolvedTeamId),
    DashboardModel.getTeamMembers(resolvedTeamId),
    DashboardModel.getLatestReport(resolvedTeamId),
  ]);

  const sprintTickets = sprintData?.tickets || [];
  const activeSprint = sprintData?.sprint || null;

  return {
    teamId: resolvedTeamId,
    teamName: team?.name || summary?.teamName || 'ProjectPilot Team',
    githubRepoUrl: team?.github_repo_url || null,
    jiraProjectKey: team?.jira_project_key || null,
    stats: summary?.stats || null,
    topRisks: summary?.topRisks || [],
    workload: summary?.workload || [],
    recentActivity: summary?.activity || [],
    activeSprint: activeSprint
      ? {
          id: activeSprint.id,
          name: activeSprint.name,
          status: activeSprint.status,
          start_date: activeSprint.start_date,
          end_date: activeSprint.end_date,
          planned_velocity: activeSprint.planned_velocity,
        }
      : null,
    tickets: (sprintTickets.length > 0 ? sprintTickets : allTickets).slice(0, 25).map((t) => ({
      id: t.id,
      key: t.jira_ticket_key || `TICK-${String(t.id).slice(0, 4).toUpperCase()}`,
      title: t.title,
      status: t.status,
      priority: t.priority,
      story_points: t.story_points || 0,
      assignee: t.profiles?.full_name || t.profiles?.email || 'Unassigned',
    })),
    teamMembers: (members || []).map((m) => ({
      id: m.user_id,
      name: m.profiles?.full_name || m.profiles?.email || 'Member',
      role: m.role_in_team || m.profiles?.role || 'member',
    })),
    latestReportSummary: latestReport
      ? {
          week_start: latestReport.week_start,
          technical: (latestReport.technical_version_text || '').slice(0, 500),
          stakeholder: (latestReport.stakeholder_version_text || '').slice(0, 500),
        }
      : null,
  };
}

function buildContextChips(message, context) {
  const lower = (message || '').toLowerCase();
  const chips = [];

  if (lower.includes('risk') || lower.includes('delay') || lower.includes('block')) {
    chips.push({ id: 'chip-risk', label: 'Risk Overview', type: 'report', url: '/risk' });
  }
  if (lower.includes('workload') || lower.includes('capacity') || lower.includes('burnout') || lower.includes('overload')) {
    chips.push({ id: 'chip-workload', label: 'Team Workload', type: 'report', url: '/workload' });
  }
  if (lower.includes('team') || lower.includes('member')) {
    chips.push({ id: 'chip-team', label: `${context.teamName} Roster`, type: 'report', url: '/team' });
  }
  if (lower.includes('report')) {
    chips.push({ id: 'chip-reports', label: 'Weekly Reports', type: 'report', url: '/reports' });
  }

  if (chips.length === 0) {
    chips.push({
      id: 'chip-board',
      label: context.activeSprint?.name || 'Sprint Board',
      type: 'ticket',
      url: '/sprints/board',
    });
    chips.push({ id: 'chip-risk', label: 'Risk Overview', type: 'report', url: '/risk' });
  }

  return chips.slice(0, 4);
}

function buildFallbackReply(message, context) {
  const lower = (message || '').toLowerCase();
  const stats = context.stats || {};
  const tickets = context.tickets || [];
  const sprintLabel = context.activeSprint?.name || stats.sprintName || 'Current Sprint';

  if (lower.includes('risk') || lower.includes('delay') || lower.includes('block')) {
    if (context.topRisks.length === 0) {
      return `There are currently no high-risk tickets flagged for ${context.teamName} in ${sprintLabel}.`;
    }
    const topList = context.topRisks
      .slice(0, 3)
      .map((r) => `• **${r.ticketId} (${r.title})** — Risk **${r.riskScore}%**: ${r.reason}`)
      .join('\n');
    return `Here are the top delivery risks for **${context.teamName}** (${sprintLabel}):\n${topList}`;
  }

  if (lower.includes('workload') || lower.includes('overload') || lower.includes('capacity') || lower.includes('burnout')) {
    if (context.workload.length === 0) {
      return `No team workload entries are available yet for ${context.teamName}.`;
    }
    const sorted = [...context.workload].sort((a, b) => b.percentage - a.percentage);
    const lines = sorted.map((w) => `• **${w.name}**: **${w.percentage}%** capacity`).join('\n');
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    const advice =
      sorted.length > 1 && highest.percentage >= 75
        ? `\n\nRecommendation: Consider shifting upcoming tasks from **${highest.name}** (${highest.percentage}%) to **${lowest.name}** (${lowest.percentage}%).`
        : '';
    return `Current workload distribution for **${context.teamName}**:\n${lines}${advice}`;
  }

  if (lower.includes('team') || lower.includes('member')) {
    if (context.teamMembers.length === 0) {
      return `No members are currently assigned to **${context.teamName}**. You can add members from the Team page.`;
    }
    const list = context.teamMembers.map((m) => `• **${m.name}** (${m.role})`).join('\n');
    return `**${context.teamName}** has **${context.teamMembers.length}** member(s):\n${list}`;
  }

  const todoCount = tickets.filter((t) => t.status === 'todo').length;
  const inProgressCount = tickets.filter((t) => t.status === 'in_progress').length;
  const inReviewCount = tickets.filter((t) => t.status === 'in_review').length;
  const doneCount = tickets.filter((t) => t.status === 'done').length;

  return `**${context.teamName} — ${sprintLabel} Snapshot**\n• **Progress:** ${stats.sprintProgress ?? 0}% (${stats.sprintDayCount || 'Active'})\n• **Release Readiness:** ${stats.releaseReadinessScore ?? 0}/100\n• **Tickets (${tickets.length} total):** ${todoCount} To Do, ${inProgressCount} In Progress, ${inReviewCount} In Review, ${doneCount} Done\n• **High-Risk Items:** ${stats.highRiskCount ?? 0} | **Unread Alerts:** ${stats.unreadAlertsCount ?? 0}`;
}

async function generateAssistantReply({ message, teamId, userId, history = [] }) {
  const context = await gatherProjectContext(teamId);
  const defaultChips = buildContextChips(message, context);

  let reply = '';
  let sourceChips = defaultChips;

  if (groq) {
    try {
      const systemPrompt = `You are ProjectPilot AI, a concise, accurate engineering project assistant for team "${context.teamName}".
Answer the user's question using ONLY the live project telemetry JSON below. Never invent tickets, people, dates, or numbers that are not in the telemetry. If something is missing or empty, state that clearly.

Return ONLY valid JSON in this exact format:
{
  "reply": "Concise markdown answer using **bold** for key metrics, ticket keys, and names.",
  "source_chips": [
    { "id": "unique-id", "label": "Short label", "type": "ticket|report|meeting", "url": "/sprints/board|/sprints/plan|/risk|/workload|/team|/reports|/notifications" }
  ]
}

Live Project Telemetry:
${JSON.stringify(context)}`;

      const recentHistory = Array.isArray(history)
        ? history.slice(-6).map((m) => ({
            role: m.sender === 'user' ? 'user' : 'assistant',
            content: String(m.text || ''),
          }))
        : [];

      const completion = await groq.chat.completions.create({
        model: 'openai/gpt-oss-20b',
        messages: [
          { role: 'system', content: systemPrompt },
          ...recentHistory,
          { role: 'user', content: message },
        ],
        temperature: 0.2,
      });

      const raw = completion.choices[0]?.message?.content || '';
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (typeof parsed.reply === 'string' && parsed.reply.trim()) {
          reply = parsed.reply.trim();
        }
        if (Array.isArray(parsed.source_chips) && parsed.source_chips.length > 0) {
          sourceChips = parsed.source_chips.slice(0, 4).map((chip, idx) => ({
            id: chip.id || `chip-${idx}`,
            label: chip.label || 'View Details',
            type: ['ticket', 'report', 'meeting'].includes(chip.type) ? chip.type : 'report',
            url: typeof chip.url === 'string' && chip.url.startsWith('/') ? chip.url : '/dashboard',
          }));
        }
      } else if (raw.trim()) {
        reply = raw.trim();
      }
    } catch (err) {
      console.warn('Groq chat error, using live telemetry fallback:', err.message);
    }
  }

  if (!reply) {
    reply = buildFallbackReply(message, context);
  }

  // Persist conversation to chat_messages when valid UUIDs are available
  if (context.teamId && userId) {
    try {
      await supabase.from('chat_messages').insert([
        {
          team_id: context.teamId,
          user_id: userId,
          role: 'user',
          content: message,
        },
        {
          team_id: context.teamId,
          user_id: userId,
          role: 'assistant',
          content: reply,
          referenced_entities: sourceChips,
        },
      ]);
    } catch {
      // Non-critical persistence fallback
    }
  }

  return {
    reply,
    source_chips: sourceChips,
    contextSummary: {
      teamName: context.teamName,
      sprintName: context.activeSprint?.name || context.stats?.sprintName || null,
    },
  };
}

module.exports = {
  gatherProjectContext,
  generateAssistantReply,
};
