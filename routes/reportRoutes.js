const express = require('express');
const {
  getLatestReport,
  getReportWeeks,
  getReportById,
  generateWeeklyReport,
} = require('../controllers/reportController');

const router = express.Router();

// POST /reports/generate or /api/reports/generate
router.post('/generate', generateWeeklyReport);

// GET /reports/weeks or /api/reports/weeks
router.get('/weeks', getReportWeeks);

// GET /reports/latest or /api/reports/latest
router.get('/latest', getLatestReport);

// GET /reports/:report_id or /api/reports/:report_id
router.get('/:report_id', getReportById);

module.exports = router;
