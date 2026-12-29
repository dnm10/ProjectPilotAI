const supabase = require('../config/supabase');

function toLocalDateString(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Pick the sprint to show on the dashboard. Sprints must be sorted newest first.
 * New sprints are saved as 'planned' and nothing in the app activates them, so
 * dates come before status:
 * 1. the newest unfinished sprint whose dates include today
 * 2. a sprint marked active that has not passed its end date
 * 3. the newest sprint
 */
function pickCurrentSprint(sprints, now = new Date()) {
  const list = sprints || [];
  const today = toLocalDateString(now);

  return (
    list.find(
      (s) =>
        s.status !== 'completed' &&
        s.start_date &&
        s.end_date &&
        s.start_date <= today &&
        s.end_date >= today
    ) ||
    list.find((s) => s.status === 'active' && (!s.end_date || s.end_date >= today)) ||
    list[0] ||
    null
  );
}

/**
 * Dashboard Model
 * Data access layer for aggregating live metrics, sprint health, team workload, and telemetry.
 */
class DashboardModel {
  static pickCurrentSprint = pickCurrentSprint;

  /**
   * Fetch the current sprint for a team along with its tickets.
   * @param {string} teamId
   */
  static async getSprintAndTickets(teamId) {
    let sprintQuery = supabase
      .from('sprints')
      .select('*')
      .order('created_at', { ascending: false });

    if (teamId) {
      sprintQuery = sprintQuery.or(`team_id.eq.${teamId},team_id.is.null`);
    }

    const { data: sprints, error: sprintErr } = await sprintQuery.limit(20);
    if (sprintErr) {
      console.error('Error fetching sprint for dashboard:', sprintErr);
    }

    const activeSprint = pickCurrentSprint(sprints);

    let tickets = [];
    if (activeSprint) {
      const { data: sprintTickets, error: ticketErr } = await supabase
        .from('tickets')
        .select('*, profiles:assignee_id(id, full_name, email, role)')
        .eq('sprint_id', activeSprint.id);

      if (!ticketErr && sprintTickets) {
        tickets = sprintTickets;
      }
    } else if (teamId) {
      // Fallback to latest team tickets
      const { data: teamTickets } = await supabase
        .from('tickets')
        .select('*, profiles:assignee_id(id, full_name, email, role)')
        .eq('team_id', teamId)
        .order('created_at', { ascending: false })
        .limit(20);

      tickets = teamTickets || [];
    }

    return { sprint: activeSprint, tickets };
  }

  /**
   * Fetch all tickets for a team to calculate risk metrics.
   * @param {string} teamId
   */
  static async getAllTeamTickets(teamId) {
    let query = supabase
      .from('tickets')
      .select('*, profiles:assignee_id(id, full_name, email, role)')
      .order('created_at', { ascending: false });

    if (teamId) {
      query = query.or(`team_id.eq.${teamId},team_id.is.null`);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching team tickets for dashboard:', error);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch team members with profile details.
   * @param {string} teamId
   */
  static async getTeamMembers(teamId) {
    let query = supabase
      .from('team_members')
      .select('*, profiles:user_id(id, full_name, email, role)');

    if (teamId) {
      query = query.eq('team_id', teamId);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching team members for dashboard:', error);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch recent notifications for activity feed and unread count.
   * @param {string} teamId
   */
  static async getRecentNotifications(teamId, limit = 10) {
    let query = supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (teamId) {
      query = query.or(`team_id.eq.${teamId},team_id.is.null`);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching notifications for dashboard:', error);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch latest report for the team.
   * @param {string} teamId
   */
  static async getLatestReport(teamId) {
    let query = supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(1);

    if (teamId) {
      query = query.eq('team_id', teamId);
    }

    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error('Error fetching latest report for dashboard:', error);
      return null;
    }
    return data;
  }
}

module.exports = DashboardModel;
