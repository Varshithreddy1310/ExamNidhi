const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const { protect, authorize } = require('../middleware/authMiddleware');
const {
    createPlan,
    listPlans,
    getPlan,
    toggleItemDone,
    deletePlan
} = require('../controllers/plannerController');

const userKeyGenerator = (req) => req.user?.id || req.ip || 'anonymous';

const plannerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    keyGenerator: userKeyGenerator,
    validate: false,
    message: { error: 'Too many planner requests. Please wait a moment.' },
    standardHeaders: true,
    legacyHeaders: false
});

// All routes are protected for students & admins
router.post('/', protect, authorize('student', 'admin'), plannerLimiter, createPlan);
router.get('/', protect, authorize('student', 'admin'), listPlans);
router.get('/:id', protect, authorize('student', 'admin'), getPlan);
router.patch('/:id/items/:itemId', protect, authorize('student', 'admin'), toggleItemDone);
router.delete('/:id', protect, authorize('student', 'admin'), deletePlan);

module.exports = router;

