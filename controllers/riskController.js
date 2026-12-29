const RiskService = require('../services/riskService');

class RiskController {
  /**
   * GET /api/risk?team_id=...&type=...
   */
  static async getRiskOverview(req, res) {
    try {
      const { team_id, type = 'all' } = req.query;
      const risks = await RiskService.getTeamRisks(team_id, type);
      res.status(200).json({ success: true, data: risks });
    } catch (error) {
      console.error('Error in RiskController.getRiskOverview:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch risk overview',
      });
    }
  }

  /**
   * GET /api/risk/tickets/:ticketId
   */
  static async getTicketRisk(req, res) {
    try {
      const { ticketId } = req.params;
      const risk = await RiskService.getTicketRisk(ticketId);
      if (!risk) {
        return res.status(404).json({
          success: false,
          message: 'Ticket not found for risk analysis',
        });
      }
      res.status(200).json({ success: true, data: risk });
    } catch (error) {
      console.error('Error in RiskController.getTicketRisk:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to compute ticket risk',
      });
    }
  }

  /**
   * GET /api/risk/team-summary?team_id=...
   */
  static async getTeamSummary(req, res) {
    try {
      const { team_id } = req.query;
      const summary = await RiskService.getTeamSummary(team_id);
      res.status(200).json({ success: true, data: summary });
    } catch (error) {
      console.error('Error in RiskController.getTeamSummary:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch risk team summary',
      });
    }
  }
}

module.exports = RiskController;
