const express = require('express');
const {
  generateTasks,
  chatWithAssistant,
  getChatContext,
} = require('../controllers/aiController');

const router = express.Router();

router.post('/generate-tasks', generateTasks);
router.post('/chat', chatWithAssistant);
router.get('/chat/context', getChatContext);

module.exports = router;