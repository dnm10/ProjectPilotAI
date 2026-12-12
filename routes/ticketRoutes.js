const express = require('express');

const {
  createTickets,
  updateTicketStatus,
  getTicketById,
} = require('../controllers/ticketController');

const router = express.Router();

router.post('/', createTickets);
router.get('/:ticketId', getTicketById);
router.patch('/:ticketId/status', updateTicketStatus);

module.exports = router;