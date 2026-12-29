const express = require('express');
const RiskController = require('../controllers/riskController');

const router = express.Router();

router.get('/', RiskController.getRiskOverview);
router.get('/team-summary', RiskController.getTeamSummary);
router.get('/tickets/:ticketId', RiskController.getTicketRisk);

module.exports = router;
