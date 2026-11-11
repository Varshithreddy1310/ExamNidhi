const Question = require('../models/Question');
const Paper = require('../models/Paper');
const aiProvider = require('./aiProvider');

// In-memory cache for Question vectors: Map<questionId, Float32Array>
let vectorCache = new Map();
// Metadata lookup: Map<questionId, QuestionDoc>
let metadataCache = new Map();
let isCacheLoaded = false;
let lastCacheLoadTime = 0;
const CACHE_STALE_MS = 10 * 60 * 1000; // 10 minutes

function invalidateCache() {
    vectorCache.clear();
    metadataCache.clear();
    isCacheLoaded = false;
    lastCacheLoadTime = 0;
}

/**
 * Ensure vector cache is populated with verified papers' questions
 */
async function ensureCacheLoaded() {
    const now = Date.now();
    if (isCacheLoaded && now - lastCacheLoadTime < CACHE_STALE_MS) {
        return;
    }

    // 1. Find all verified papers
    const verifiedPapers = await Paper.find({ isVerified: true, aiStatus: 'ready' }).select('_id');
    const verifiedPaperIds = verifiedPapers.map(p => p._id);

    // 2. Load questions with embeddings
    const questions = await Question.find({
        paper: { $in: verifiedPaperIds },
        processingStatus: 'completed',
        embeddingModel: aiProvider.GEMINI_EMBEDDING_MODEL
    }).select('+embedding');

    vectorCache.clear();
    metadataCache.clear();

    for (const q of questions) {
        if (q.embedding && q.embedding.length === aiProvider.GEMINI_EMBEDDING_DIM) {
            const idStr = q._id.toString();
            vectorCache.set(idStr, new Float32Array(q.embedding));
            metadataCache.set(idStr, {
                _id: q._id,
                paper: q.paper,
                questionNumber: q.questionNumber,
                questionText: q.questionText,
                topic: q.topic,
                marks: q.marks,
                subject: q.subject,
                academicYear: q.academicYear,
                branch: q.branch,
                semester: q.semester,
                examYear: q.examYear,
                sourceFileUrl: q.sourceFileUrl,
                repeatGroupId: q.repeatGroupId,
                repeatCount: q.repeatCount
            });
        }
    }

    isCacheLoaded = true;
    lastCacheLoadTime = now;
}

/**
 * Compute semantic similarity against all cached candidates matching paperIds / filters
 */
async function searchSemantic(queryVector, candidateQuestionIds = null, limit = 10) {
    await ensureCacheLoaded();

    const scored = [];
    const targetIds = candidateQuestionIds || vectorCache.keys();

    for (const qId of targetIds) {
        const idStr = qId.toString();
        const vec = vectorCache.get(idStr);
        if (!vec) continue;

        const score = aiProvider.dotProduct(queryVector, vec);
        scored.push({
            questionId: idStr,
            score,
            question: metadataCache.get(idStr)
        });
    }

    // Sort by cosine descending
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, limit);
}

/**
 * Get question embedding directly from cache or DB if exists
 */
async function getStoredEmbedding(questionId) {
    const idStr = questionId.toString();
    if (vectorCache.has(idStr)) {
        return Array.from(vectorCache.get(idStr));
    }
    const q = await Question.findById(questionId).select('+embedding');
    if (q && q.embedding && q.embedding.length > 0) {
        return q.embedding;
    }
    return null;
}

module.exports = {
    ensureCacheLoaded,
    invalidateCache,
    searchSemantic,
    getStoredEmbedding
};

