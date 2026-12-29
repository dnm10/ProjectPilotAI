const supabase = require('../config/supabase');

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Risk Model
 * Data access layer for risk_scores, tickets, sprints, and pull_requests.
 */
class RiskModel {
  /**
   * Fetch stored risk_scores rows for a team (optional risk_type filter).
   */
  static async getStoredRiskScores(teamId, type) {
    let query = supabase
      .from('risk_scores')
      .select('*')
      .order('score', { ascending: false });

    if (teamId) {
      query = query.eq('team_id', teamId);
    }
    if (type && ['delay', 'code_aware', 'burnout'].includes(type)) {
      query = query.eq('risk_type', type);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching risk_scores:', error.message);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch all tickets for a team with assignee profile and sprint status.
   */
  static async getTeamTicketsWithSprint(teamId) {
    let query = supabase
      .from('tickets')
      .select(
        '*, profiles:assignee_id(id, full_name, email, role), sprints:sprint_id(id, name, status)'
      )
      .order('created_at', { ascending: false });

    if (teamId) {
      query = query.or(`team_id.eq.${teamId},team_id.is.null`);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching tickets for risk analysis:', error.message);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch open pull requests for a team to compute code-aware risks.
   */
  static async getOpenPullRequests(teamId) {
    let query = supabase
      .from('pull_requests')
      .select('*, profiles:author_id(id, full_name, email)')
      .eq('status', 'open')
      .order('opened_at', { ascending: true });

    if (teamId) {
      query = query.eq('team_id', teamId);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching open pull_requests:', error.message);
      return [];
    }
    return data || [];
  }

  /**
   * Fetch a single ticket by UUID or jira_ticket_key.
   */
  static async getTicketById(ticketId) {
    const isUuid = UUID_REGEX.test(ticketId);
    let query = supabase
      .from('tickets')
      .select(
        '*, profiles:assignee_id(id, full_name, email, role), sprints:sprint_id(id, name, status)'
      );

    query = isUuid
      ? query.eq('id', ticketId)
      : query.eq('jira_ticket_key', ticketId);

    const { data, error } = await query.maybeSingle();
    if (error) {
      console.error('Error fetching ticket by ID for risk:', error.message);
      return null;
    }
    return data || null;
  }
}

module.exports = RiskModel;
