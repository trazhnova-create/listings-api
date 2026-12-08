const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authenticate = require('../middleware/auth');

router.get('/', authenticate, authController.getProfile);
router.get('/favorites', authenticate, authController.getFavorites);
router.post('/favorites/:listingId', authenticate, authController.toggleFavorite);
router.post('/telegram/link', authenticate, authController.createTelegramLink);
router.delete('/telegram/link', authenticate, authController.unlinkTelegram);

module.exports = router;