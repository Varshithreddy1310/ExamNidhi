const Paper = require('../models/Paper');
const Question = require('../models/Question');
const vectorStore = require('./vectorStore');
const aiProvider = require('./aiProvider');

// Approved Paper IDs Cache (60s TTL)
let approvedPapersCache = null;
let lastApprovedCacheTime = 0;
const APPROVED_CACHE_TTL = 60 * 1000;

function invalidateApprovedCache() {
    approvedPapersCache = null;
    lastApprovedCacheTime = 0;
    vectorStore.invalidateCache();
}

async function getApprovedPaperIds(filters = {}) {
    const query = { isVerified: true, aiStatus: 'ready' };
    if (filters.subject) query.subject = filters.subject;
    if (filters.branch) query.branch = filters.branch;
    if (filters.semester) query.semester = filters.semester;
    if (filters.examYear) query.year = filters.examYear;

    const papers = await Paper.find(query).select('_id');
    return papers.map(p => p._id);
}

/**
 * Hybrid Retrieval: Semantic + Keyword search merged with RRF
 */
async function hybridRetrieve(queryText, filters = {}, limit = 6) {
    const targetPaperIds = await getApprovedPaperIds(filters);
    if (targetPaperIds.length === 0) {
        return { results: [], degraded: false, totalFound: 0 };
    }

    // 1. Fetch matching Question IDs under the filtered papers
    const candidateQuestions = await Question.find({
        paper: { $in: targetPaperIds },
        processingStatus: 'completed'
    }).select('_id questionText topic');

    if (candidateQuestions.length === 0) {
        return { results: [], degraded: false, totalFound: 0 };
    }

    const candidateIds = candidateQuestions.map(q => q._id.toString());
    const candidateIdSet = new Set(candidateIds);

    let semanticResults = [];
    let degraded = false;

    // 2. Semantic Search
    try {
        const queryEmbeddings = await aiProvider.embedTexts([queryText], 'RETRIEVAL_QUERY');
        if (queryEmbeddings && queryEmbeddings.length > 0) {
            semanticResults = await vectorStore.searchSemantic(
                queryEmbeddings[0],
                candidateIds,
                Math.max(limit * 2, 20)
            );
        }
    } catch (semErr) {
        console.warn('Semantic retrieval failed or throttled, falling back to keyword-only:', semErr.message);
        degraded = true;
    }

    // 3. Keyword Search (MongoDB text index + regex fallback)
    let keywordResults = [];
    try {
        keywordResults = await Question.find({
            _id: { $in: candidateIds },
            $text: { $search: queryText }
        }, {
            score: { $meta: 'textScore' }
        })
        .sort({ score: { $meta: 'textScore' } })
        .limit(Math.max(limit * 2, 20))
        .lean();
    } catch {
        // Fallback regex search on topic or question text
        const safeRegex = new RegExp(queryText.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&').split(' ').filter(Boolean).join('|'), 'i');
        keywordResults = await Question.find({
            _id: { $in: candidateIds },
            $or: [
                { questionText: safeRegex },
                { topic: safeRegex }
            ]
        }).limit(Math.max(limit * 2, 20)).lean();
    }

    // 4. Reciprocal Rank Fusion (RRF)
    const RRF_K = 60;
    const rrfScores = new Map(); // questionId -> { rrfScore, semanticScore, doc }

    // Add semantic ranks
    semanticResults.forEach((item, index) => {
        const qId = item.questionId;
        const current = rrfScores.get(qId) || { rrfScore: 0, semanticScore: item.score, doc: item.question };
        current.rrfScore += 1 / (RRF_K + index + 1);
        current.semanticScore = item.score;
        rrfScores.set(qId, current);
    });

    // Add keyword ranks
    keywordResults.forEach((item, index) => {
        const qId = item._id.toString();
        const current = rrfScores.get(qId) || { rrfScore: 0, semanticScore: 0, doc: item };
        current.rrfScore += 1 / (RRF_K + index + 1);
        rrfScores.set(qId, current);
    });

    // Sort by combined RRF score descending
    const combined = Array.from(rrfScores.entries())
        .map(([qId, data]) => ({
            questionId: qId,
            score: data.semanticScore || (data.rrfScore * 10), // keep display score sensible
            rrfScore: data.rrfScore,
            question: data.doc
        }))
        .sort((a, b) => b.rrfScore - a.rrfScore)
        .slice(0, limit);

    // Format output
    const formatted = combined.map(c => ({
        questionId: c.questionId,
        questionText: c.question.questionText,
        questionNumber: c.question.questionNumber || '',
        topic: c.question.topic || '',
        marks: c.question.marks || null,
        subject: c.question.subject,
        academicYear: c.question.academicYear,
        branch: c.question.branch,
        semester: c.question.semester,
        examYear: c.question.examYear,
        paperId: c.question.paper,
        sourceFileUrl: c.question.sourceFileUrl,
        score: Math.round(c.score * 100) / 100,
        repeatGroupId: c.question.repeatGroupId || '',
        repeatCount: c.question.repeatCount || 1
    }));

    return {
        results: formatted,
        degraded,
        totalFound: formatted.length
    };
}

/**
 * Find questions similar to a given question (Zero AI call when questionId exists!)
 */
async function findSimilarQuestions({ questionId, text }, limit = 6) {
    let queryVector = null;

    if (questionId) {
        queryVector = await vectorStore.getStoredEmbedding(questionId);
    }

    if (!queryVector && text) {
        const embeddings = await aiProvider.embedTexts([text], 'SEMANTIC_SIMILARITY');
        queryVector = embeddings[0];
    }

    if (!queryVector) {
        throw new Error('Could not compute embedding for similar search');
    }

    const verifiedPaperIds = await getApprovedPaperIds();
    const candidates = await Question.find({
        paper: { $in: verifiedPaperIds },
        processingStatus: 'completed',
        ...(questionId ? { _id: { $ne: questionId } } : {})
    }).select('_id');

    const candidateIds = candidates.map(c => c._id.toString());
    const semanticResults = await vectorStore.searchSemantic(queryVector, candidateIds, limit);

    return semanticResults.map(r => ({
        questionId: r.questionId,
        questionText: r.question.questionText,
        questionNumber: r.question.questionNumber || '',
        topic: r.question.topic || '',
        marks: r.question.marks || null,
        subject: r.question.subject,
        academicYear: r.question.academicYear,
        branch: r.question.branch,
        semester: r.question.semester,
        examYear: r.question.examYear,
        paperId: r.question.paper,
        sourceFileUrl: r.question.sourceFileUrl,
        score: Math.round(r.score * 100) / 100,
        repeatGroupId: r.question.repeatGroupId || '',
        repeatCount: r.question.repeatCount || 1
    }));
}

/**
 * Filter metadata for UI
 */
async function getAvailableFilters() {
    const verifiedPapers = await Paper.find({ isVerified: true, aiStatus: 'ready' });
    const subjects = [...new Set(verifiedPapers.map(p => p.subject).filter(Boolean))].sort();
    const branches = [...new Set(verifiedPapers.map(p => p.branch || 'Computer Science').filter(Boolean))].sort();
    const semesters = [...new Set(verifiedPapers.map(p => p.semester).filter(Boolean))].sort();
    const examYears = [...new Set(verifiedPapers.map(p => p.year).filter(Boolean))].sort((a, b) => b - a);

    return { subjects, branches, semesters, examYears };
}

module.exports = {
    hybridRetrieve,
    findSimilarQuestions,
    getAvailableFilters,
    invalidateApprovedCache
};

