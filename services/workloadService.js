const supabase = require('../config/supabase');
const DashboardService = require('./dashboardService');
const DashboardModel = require('../models/dashboardModel');

const TARGET_SPRINT_CAPACITY_POINTS = 12;

function getInitials(name) {
  const cleaned = String(name || '').trim();
  if (!cleaned) return 'DV';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getRelativeTime(isoDateStr) {
  if (!isoDateStr) return 'Recently';
  const diffMs = Date.now() - new Date(isoDateStr).getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHrs = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin} min ago`;
  if (diffHrs < 24) return `${diffHrs} hr ago`;
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
}

class WorkloadService {
  static async getTeamWorkload(teamId) {
    const resolvedTeamId = await DashboardService.resolveTeamId(teamId);
    const [members, tickets] = await Promise.all([
      DashboardModel.getTeamMembers(resolvedTeamId),
      DashboardModel.getAllTeamTickets(resolvedTeamId),
    ]);

    const openTickets = (tickets || []).filter((t) => t.status !== 'done');
    const devMap = new Map();

    (members || []).forEach((member) => {
      const profile = member.profiles || {};
      const devId = member.user_id || profile.id || member.id;
      const name = profile.full_name || profile.email || 'Developer';

      devMap.set(devId, {
        id: devId,
        name,
        role: member.role_in_team || profile.role || 'Member',
        email: profile.email || '',
        initials: getInitials(name),
        story_points: 0,
        assigned_tickets_count: 0,
        workload_percentage: 0,
        is_overloaded: false,
      });
    });

    openTickets.forEach((ticket) => {
      if (!ticket.assignee_id) return;
      const profile = ticket.profiles || {};
      const devId = ticket.assignee_id;

      if (!devMap.has(devId)) {
        const name = profile.full_name || profile.email || 'Assigned Developer';
        devMap.set(devId, {
          id: devId,
          name,
          role: profile.role || 'Member',
          email: profile.email || '',
          initials: getInitials(name),
          story_points: 0,
          assigned_tickets_count: 0,
          workload_percentage: 0,
          is_overloaded: false,
        });
      }

      const entry = devMap.get(devId);
      entry.story_points += Number(ticket.story_points) || 0;
      entry.assigned_tickets_count += 1;
    });

    return Array.from(devMap.values())
      .map((dev) => {
        const pct =
          dev.story_points === 0 && dev.assigned_tickets_count === 0
            ? 0
            : Math.min(
                100,
                Math.round(
                  ((dev.story_points || dev.assigned_tickets_count * 2) /
                    TARGET_SPRINT_CAPACITY_POINTS) *
                    100
                )
              );

        return {
          ...dev,
          workload_percentage: pct,
          is_overloaded: pct > 80,
        };
      })
      .sort((a, b) => b.workload_percentage - a.workload_percentage);
  }

  static async getDeveloperDrilldown(developerId, teamId) {
    const teamWorkload = await this.getTeamWorkload(teamId);
    let workload = teamWorkload.find((d) => d.id === developerId) || null;

    if (!workload) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('id', developerId)
        .maybeSingle();

      const name = profile?.full_name || profile?.email || 'Developer';
      workload = {
        id: developerId,
        name,
        role: profile?.role || 'Member',
        email: profile?.email || '',
        initials: getInitials(name),
        story_points: 0,
        assigned_tickets_count: 0,
        workload_percentage: 0,
        is_overloaded: false,
      };
    }

    const [{ data: commitsData }, { data: prsData }] = await Promise.all([
      supabase
        .from('commits')
        .select('*')
        .eq('author_id', developerId)
        .order('committed_at', { ascending: false })
        .limit(10),
      supabase
        .from('pull_requests')
        .select('*')
        .eq('author_id', developerId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const commits = (commitsData || []).map((c) => ({
      id: c.id,
      hash: String(c.sha || '').slice(0, 7) || 'commit',
      message: c.message || 'Commit pushed',
      timestamp: getRelativeTime(c.committed_at || c.created_at),
      branch: 'main',
      lines_added: Number(c.lines_added) || 0,
      lines_deleted: Number(c.lines_removed) || 0,
    }));

    const prs = prsData || [];
    const mergedPrs = prs.filter((p) => p.opened_at && p.merged_at);
    const avgMergeHours =
      mergedPrs.length > 0
        ? Number(
            (
              mergedPrs.reduce(
                (sum, p) =>
                  sum +
                  Math.max(
                    0.5,
                    (new Date(p.merged_at) - new Date(p.opened_at)) / 3600000
                  ),
                0
              ) / mergedPrs.length
            ).toFixed(1)
          )
        : 0;

    const totalReviews = prs.reduce((sum, p) => sum + (Number(p.review_count) || 0), 0);
    const avgReviewHours =
      prs.length > 0 ? Number(Math.max(1.5, avgMergeHours / 4 || 4).toFixed(1)) : 0;

    return {
      workload,
      commits,
      prTurnaround: {
        avg_review_hours: avgReviewHours,
        prs_reviewed_count: totalReviews || prs.length,
        avg_time_to_merge_hours: avgMergeHours,
        turnaround_rating: avgReviewHours > 8 ? 'slow' : avgReviewHours > 4 ? 'moderate' : 'fast',
      },
    };
  }

  static async getBurnoutSignals(teamId) {
    const resolvedTeamId = await DashboardService.resolveTeamId(teamId);
    const [teamWorkload, allTickets] = await Promise.all([
      this.getTeamWorkload(resolvedTeamId),
      DashboardModel.getAllTeamTickets(resolvedTeamId),
    ]);

    if (teamWorkload.length === 0) {
      return [];
    }

    const sortedAsc = [...teamWorkload].sort(
      (a, b) => a.workload_percentage - b.workload_percentage
    );
    const leastLoaded = sortedAsc[0];

    const signals = [];

    teamWorkload.forEach((dev) => {
      const devOpenTickets = (allTickets || []).filter(
        (t) => t.assignee_id === dev.id && t.status !== 'done'
      );
      const highPriorityCount = devOpenTickets.filter(
        (t) => t.priority === 'critical' || t.priority === 'high'
      ).length;

      if (dev.workload_percentage < 70 && dev.assigned_tickets_count < 3 && highPriorityCount === 0) {
        return;
      }

      const reasons = [];
      if (dev.workload_percentage >= 70) {
        reasons.push({
          reason: `Sprint capacity allocation at ${dev.workload_percentage}% (${dev.story_points} story points)`,
          contribution: Math.min(45, Math.round(dev.workload_percentage * 0.45)),
        });
      }
      if (dev.assigned_tickets_count >= 2) {
        reasons.push({
          reason: `Handling ${dev.assigned_tickets_count} concurrent active tickets`,
          contribution: Math.min(35, dev.assigned_tickets_count * 9),
        });
      }
      if (highPriorityCount > 0) {
        reasons.push({
          reason: `${highPriorityCount} high/critical priority deliverable(s) assigned`,
          contribution: Math.min(30, highPriorityCount * 14),
        });
      }

      const burnoutScore = Math.min(
        95,
        Math.max(
          dev.workload_percentage,
          reasons.reduce((sum, r) => sum + r.contribution, 0)
        )
      );

      const riskLevel =
        burnoutScore >= 75 ? 'high' : burnoutScore >= 50 ? 'medium' : 'low';

      const rebalanceTarget =
        leastLoaded && leastLoaded.id !== dev.id
          ? `Consider rebalancing open tasks to ${leastLoaded.name} (${leastLoaded.workload_percentage}% capacity).`
          : 'Consider splitting or deferring lower-priority tasks to protect sprint sustainability.';

      signals.push({
        id: `burnout-${dev.id}`,
        developer_id: dev.id,
        developer_name: dev.name,
        initials: dev.initials,
        role: dev.role,
        burnout_score: burnoutScore,
        risk_level: riskLevel,
        reasons,
        last_evaluated: 'Updated from live sprint tasks',
        burnout_notes: `${dev.name} currently holds ${dev.story_points} open story points across ${dev.assigned_tickets_count} ticket(s). ${rebalanceTarget}`,
      });
    });

    return signals.sort((a, b) => b.burnout_score - a.burnout_score);
  }
}

module.exports = WorkloadService;
