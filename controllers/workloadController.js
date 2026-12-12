const WorkloadService = require('../services/workloadService');

class WorkloadController {
  static async getTeamWorkload(req, res) {
    try {
      const { team_id } = req.query;
      const workload = await WorkloadService.getTeamWorkload(team_id);

      return res.status(200).json({
        success: true,
        workload,
      });
    } catch (error) {
      console.error('Error fetching team workload:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch team workload',
        error: error.message,
      });
    }
  }

  static async getDeveloperDrilldown(req, res) {
    try {
      const { developerId } = req.params;
      const { team_id } = req.query;

      if (!developerId) {
        return res.status(400).json({
          success: false,
          message: 'Developer ID is required',
        });
      }

      const data = await WorkloadService.getDeveloperDrilldown(developerId, team_id);

      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      console.error('Error fetching developer drilldown:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch developer drilldown',
        error: error.message,
      });
    }
  }

  static async getBurnoutSignals(req, res) {
    try {
      const { team_id } = req.query;
      const signals = await WorkloadService.getBurnoutSignals(team_id);

      return res.status(200).json({
        success: true,
        signals,
      });
    } catch (error) {
      console.error('Error fetching burnout signals:', error);
      return res.status(500).json({
        success: false,
        message: 'Failed to fetch burnout signals',
        error: error.message,
      });
    }
  }
}

module.exports = WorkloadController;
