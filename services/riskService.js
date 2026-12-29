const RiskModel = require('../models/riskModel');
const DashboardService = require('./dashboardService');
const WorkloadService = require('./workloadService');

function getInitials(name) {
  if (!name || name === 'Unassigned') return 'UN';
  return name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function formatRelativeTime(dateString) {
  if (!dateString) return 'Recently';
  const ts = new Date(dateString).getTime();
  if (Number.isNaN(ts)) return 'Recently';
  const diffMins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
  if (diffMins < 60) return `${diffMins} min ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} hr ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function daysSince(dateString) {
  if (!dateString) return 0;
  const ts = new Date(dateString).getTime();
  if (Number.isNaN(ts)) return 0;
  return Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
}

function normalizeShapReasons(shapJson) {
  if (!shapJson || !Array.isArray(shapJson.reasons)) return [];
  return shapJson.reasons.map((r) => ({
    reason: r.reason || r.feature || 'Risk factor detected',
    contribution: Number(r.contribution ?? Math.round((r.weight || 0.25) * 100)) || 10,
  }));
}

/**
 * Risk Service
 * Unified Explainable Risk Engine powering /risk, /dashboard, /tickets/[id], and /workload.
 */
class RiskService {
  static scoreTicket(ticket, storedRisk) {
    const reasons = [];
    let score = 20;

    if (ticket.priority === 'critical') {
      score = 72;
      reasons.push({ reason: 'Marked as critical priority deliverable', contribution: 34 });
    } else if (ticket.priority === 'high') {
      score = 56;
      reasons.push({ reason: 'Marked as high priority deliverable', contribution: 24 });
    } else if (ticket.priority === 'medium') {
      score = 38;
      reasons.push({ reason: 'Medium priority sprint item', contribution: 14 });
    } else {
      score = 18;
      reasons.push({ reason: 'Low priority / normal delivery pace', contribution: 10 });
    }

    const pts = Number(ticket.story_points) || 0;
    if (pts >= 8) {
      score += 14;
      reasons.push({
        reason: `Large scope (${pts} story points) increases delivery variance`,
        contribution: 18,
      });
    } else if (pts >= 5) {
      score += 7;
      reasons.push({
        reason: `Moderate complexity (${pts} story points)`,
        contribution: 10,
      });
    }

    if (!ticket.assignee_id) {
      score += 14;
      reasons.push({ reason: 'No developer assigned yet', contribution: 22 });
    }

    const staleDays = daysSince(ticket.updated_at || ticket.created_at);
    if (ticket.status === 'in_progress' && staleDays >= 2) {
      score += Math.min(18, staleDays * 4);
      reasons.push({
        reason: `In progress without updates for ${staleDays} day(s)`,
        contribution: Math.min(28, staleDays * 6),
      });
    } else if (ticket.status === 'todo' && ticket.sprints?.status === 'active') {
      score += 6;
      reasons.push({ reason: 'Still in To Do during active sprint', contribution: 12 });
    }

    if (ticket.status === 'done') {
      score = Math.min(22, score);
    }

    // Override with persisted ML score if available in Supabase risk_scores
    const finalScore = storedRisk
      ? Math.round(Number(storedRisk.score))
      : Math.min(96, Math.max(10, Math.round(score)));

    const storedReasons = storedRisk ? normalizeShapReasons(storedRisk.shap_explanation) : [];
    const finalReasons = storedReasons.length > 0 ? storedReasons : reasons;

    const riskType =
      storedRisk?.risk_type ||
      (ticket.priority === 'critical' ? 'code_aware' : 'delay');

    const assigneeName = ticket.profiles?.full_name || 'Unassigned';
    const ticketKey =
      ticket.jira_ticket_key || `TICK-${String(ticket.id).slice(0, 4).toUpperCase()}`;

    return {
      id: ticketKey,
      raw_id: ticket.id,
      entity_type: 'ticket',
      title: ticket.title,
      description: ticket.description || '',
      status: ticket.status || 'todo',
      assignee: {
        id: ticket.assignee_id || 'unassigned',
        name: assigneeName,
        initials: getInitials(assigneeName),
      },
      story_points: pts,
      priority: ticket.priority || 'medium',
      risk_score: finalScore,
      risk_type: riskType,
      top_reason: finalReasons[0]?.reason || 'Active sprint deliverable',
      sprint_id: ticket.sprint_id || '',
      sprint_status: ticket.sprints?.status || null,
      created_at: ticket.created_at
        ? new Date(ticket.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : '',
      updated_at: formatRelativeTime(ticket.updated_at || ticket.created_at),
      shap_explanation: {
        overall_score: finalScore,
        risk_type: riskType,
        reasons: finalReasons,
      },
    };
  }

  static scorePullRequest(pr, storedRisk) {
    const reasons = [];
    let score = 35;

    const linesAdded = Number(pr.lines_added) || 0;
    const covDelta = pr.test_coverage_delta !== null ? Number(pr.test_coverage_delta) : null;
    const reviewCount = Number(pr.review_count) || 0;
    const openDays = daysSince(pr.opened_at);

    if (linesAdded >= 300) {
      score += 18;
      reasons.push({
        reason: `Large diff (${linesAdded} lines added across ${pr.files_changed || 1} files)`,
        contribution: 24,
      });
    }
    if (covDelta !== null && covDelta <= 0) {
      score += 20;
      reasons.push({
        reason: `Test coverage delta is ${covDelta}% (missing new tests)`,
        contribution: 28,
      });
    }
    if (reviewCount === 0) {
      score += 15;
      reasons.push({
        reason: 'Zero peer reviews recorded so far',
        contribution: 20,
      });
    }
    if (openDays >= 2) {
      score += Math.min(15, openDays * 4);
      reasons.push({
        reason: `PR open for ${openDays} day(s) without merge`,
        contribution: 16,
      });
    }

    if (reasons.length === 0) {
      reasons.push({ reason: 'Open pull request awaiting final review', contribution: 20 });
    }

    const finalScore = storedRisk
      ? Math.round(Number(storedRisk.score))
      : Math.min(95, Math.max(20, Math.round(score)));
    const storedReasons = storedRisk ? normalizeShapReasons(storedRisk.shap_explanation) : [];
    const finalReasons = storedReasons.length > 0 ? storedReasons : reasons;

    const authorName = pr.profiles?.full_name || 'Unassigned';

    return {
      id: `PR #${pr.pr_number}`,
      raw_id: pr.id,
      entity_type: 'pull_request',
      title: pr.title || `Pull Request #${pr.pr_number}`,
      description: `${linesAdded} additions, ${pr.lines_removed || 0} deletions`,
      status: 'in_review',
      assignee: {
        id: pr.author_id || 'unassigned',
        name: authorName,
        initials: getInitials(authorName),
      },
      story_points: 0,
      priority: finalScore >= 70 ? 'high' : 'medium',
      risk_score: finalScore,
      risk_type: 'code_aware',
      top_reason: finalReasons[0]?.reason || 'Code-aware PR risk detected',
      sprint_id: '',
      sprint_status: 'active',
      created_at: pr.opened_at
        ? new Date(pr.opened_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : '',
      updated_at: formatRelativeTime(pr.opened_at),
      shap_explanation: {
        overall_score: finalScore,
        risk_type: 'code_aware',
        reasons: finalReasons,
      },
    };
  }

  /**
   * Unified Risk List for /risk and /dashboard
   */
  static async getTeamRisks(teamId, filterType = 'all') {
    const resolvedTeamId = await DashboardService.resolveTeamId(teamId);

    const [storedScores, tickets, openPRs, burnoutSignals] = await Promise.all([
      RiskModel.getStoredRiskScores(resolvedTeamId),
      RiskModel.getTeamTicketsWithSprint(resolvedTeamId),
      RiskModel.getOpenPullRequests(resolvedTeamId),
      WorkloadService.getBurnoutSignals(resolvedTeamId).catch(() => []),
    ]);

    const storedByEntity = new Map();
    storedScores.forEach((row) => {
      storedByEntity.set(`${row.entity_type}:${row.entity_id}`, row);
    });

    const ticketRisks = tickets
      .filter((t) => t.status !== 'done')
      .map((t) => this.scoreTicket(t, storedByEntity.get(`ticket:${t.id}`)));

    const prRisks = openPRs.map((pr) =>
      this.scorePullRequest(pr, storedByEntity.get(`pull_request:${pr.id}`))
    );

    const burnoutRisks = (burnoutSignals || []).map((sig) => ({
      id: sig.developer_name,
      raw_id: sig.developer_id,
      entity_type: 'user',
      title: `Workload signal — ${sig.role || 'Developer'} capacity`,
      description: sig.burnout_notes,
      status: 'in_progress',
      assignee: {
        id: sig.developer_id,
        name: sig.developer_name,
        initials: sig.initials,
      },
      story_points: 0,
      priority: sig.risk_level === 'high' ? 'high' : 'medium',
      risk_score: sig.burnout_score,
      risk_type: 'burnout',
      top_reason: sig.reasons?.[0]?.reason || 'High sprint workload allocation',
      sprint_id: '',
      sprint_status: 'active',
      created_at: '',
      updated_at: sig.last_evaluated || 'Live',
      shap_explanation: {
        overall_score: sig.burnout_score,
        risk_type: 'burnout',
        reasons: sig.reasons || [],
      },
    }));

    let combined = [...ticketRisks, ...prRisks, ...burnoutRisks];

    if (filterType === 'code_aware' || filterType === 'delay' || filterType === 'burnout') {
      combined = combined.filter((item) => item.risk_type === filterType);
    } else if (filterType === 'active_sprint' || filterType === 'sprint-3') {
      combined = combined.filter(
        (item) => item.sprint_status === 'active' || item.entity_type !== 'ticket'
      );
    }

    combined.sort((a, b) => b.risk_score - a.risk_score);
    return combined;
  }

  /**
   * Single ticket risk + SHAP explanation for /tickets/[id]
   */
  static async getTicketRisk(ticketId) {
    const ticket = await RiskModel.getTicketById(ticketId);
    if (!ticket) return null;
    const storedScores = await RiskModel.getStoredRiskScores(ticket.team_id);
    const stored = storedScores.find(
      (s) => s.entity_type === 'ticket' && s.entity_id === ticket.id
    );
    return this.scoreTicket(ticket, stored);
  }

  /**
   * Summary counts for Dashboard / Reports
   */
  static async getTeamSummary(teamId) {
    const risks = await this.getTeamRisks(teamId, 'all');
    const highCount = risks.filter((r) => r.risk_score >= 70).length;
    const mediumCount = risks.filter((r) => r.risk_score >= 45 && r.risk_score < 70).length;
    const lowCount = risks.filter((r) => r.risk_score < 45).length;

    return {
      total: risks.length,
      highCount,
      mediumCount,
      lowCount,
      byType: {
        code_aware: risks.filter((r) => r.risk_type === 'code_aware').length,
        delay: risks.filter((r) => r.risk_type === 'delay').length,
        burnout: risks.filter((r) => r.risk_type === 'burnout').length,
      },
    };
  }
}

module.exports = RiskService;
