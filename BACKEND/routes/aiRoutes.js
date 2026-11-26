const express = require('express');
const router = express.Router();
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { protect, authorize } = require('../middleware/authMiddleware');

// Multer memory storage for photo extraction (never written to disk or Cloudinary)
const uploadMemory = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024 } // 4 MB limit
});

const {
    preparePaper,
    prepareAllPapers,
    getPaperAiStatus,
    searchPyqs,
    chat,
    listChats,
    getChat,
    deleteChat,
    similarQuestions,
    generatePractice,
    getInsights,
    getFilters,
    extractPhotoQuestion
} = require('../controllers/aiController');

// Per-user Rate limiters keyed by user ID
const userKeyGenerator = (req) => req.user?.id || req.ip || 'anonymous';

const chatLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 mins
    max: 40,
    keyGenerator: userKeyGenerator,
    validate: false,
    message: { error: 'Too many chat requests. Please wait a few minutes before asking again.' },
    standardHeaders: true,
    legacyHeaders: false
});

const practiceLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    keyGenerator: userKeyGenerator,
    validate: false,
    message: { error: 'Practice generation rate limit reached. Please try again in a few minutes.' },
    standardHeaders: true,
    legacyHeaders: false
});

const searchLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    keyGenerator: userKeyGenerator,
    validate: false,
    message: { error: 'Search rate limit reached. Please wait a moment.' },
    standardHeaders: true,
    legacyHeaders: false
});

// --- ADMIN ROUTES ---
router.post('/papers/:paperId/process', protect, authorize('admin'), preparePaper);
router.post('/papers/process-all', protect, authorize('admin'), prepareAllPapers);
router.get('/papers/:paperId/status', protect, authorize('admin'), getPaperAiStatus);

// --- STUDENT & ADMIN AI ROUTES ---
router.post('/search', protect, authorize('student', 'admin'), searchLimiter, searchPyqs);
router.post('/chat', protect, authorize('student', 'admin'), chatLimiter, chat);
router.get('/chats', protect, authorize('student', 'admin'), listChats);
router.get('/chats/:chatId', protect, authorize('student', 'admin'), getChat);
router.delete('/chats/:chatId', protect, authorize('student', 'admin'), deleteChat);
router.post('/similar', protect, authorize('student', 'admin'), searchLimiter, similarQuestions);
router.post('/practice', protect, authorize('student', 'admin'), practiceLimiter, generatePractice);
router.get('/insights', protect, authorize('student', 'admin'), getInsights);
router.get('/filters', protect, authorize('student', 'admin'), getFilters);

// Photo question extraction
router.post('/photo/extract', protect, authorize('student', 'admin'), searchLimiter, uploadMemory.single('photo'), extractPhotoQuestion);

module.exports = router;
