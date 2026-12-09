const express = require('express');
const router = express.Router();
const barterController = require('../controllers/barterController');
const authenticate = require('../middleware/auth');

router.get('/proposals', authenticate, barterController.listMyProposals);
router.post('/proposals', authenticate, barterController.createProposal);
router.post('/proposals/:id/respond', authenticate, barterController.respondProposal);
router.delete('/proposals/:id', authenticate, barterController.deleteProposal);

module.exports = router;