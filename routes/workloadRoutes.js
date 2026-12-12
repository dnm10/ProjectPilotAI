const express = require('express');
const WorkloadController = require('../controllers/workloadController');

const router = express.Router();

router.get('/', WorkloadController.getTeamWorkload);
router.get('/burnout', WorkloadController.getBurnoutSignals);
router.get('/developer/:developerId', WorkloadController.getDeveloperDrilldown);

module.exports = router;
