const Question = require('../models/Question');
const Paper = require('../models/Paper');
const aiProvider = require('./aiProvider');

const SIMILARITY_THRESHOLD = 0.86; // Cosine similarity threshold for near-duplicate questions

/**
 * Compute repeat clusters and update Question records for a subject (Zero AI calls)
 */
async function computeSubjectRepeats(subject) {
    const verifiedPapers = await Paper.find({ isVerified: true, aiStatus: 'ready', subject }).select('_id year');
    const paperYearMap = new Map(verifiedPapers.map(p => [p._id.toString(), p.year]));
    const paperIds = Array.from(paperYearMap.keys());

    if (paperIds.length === 0) return [];

    const questions = await Question.find({
        paper: { $in: paperIds },
        processingStatus: 'completed'
    }).select('+embedding');

    if (questions.length === 0) return [];

    // Group questions by pairwise cosine similarity
    const clusters = []; // Array of Set of question indices
    const visited = new Set();

    for (let i = 0; i < questions.length; i++) {
        if (visited.has(i)) continue;
        const vecA = questions[i].embedding;
        if (!vecA || vecA.length === 0) continue;

        const cluster = [questions[i]];
        visited.add(i);

        for (let j = i + 1; j < questions.length; j++) {
            if (visited.has(j)) continue;
            // Only compare across different papers or different years
            if (questions[i].paper.toString() === questions[j].paper.toString()) continue;

            const vecB = questions[j].embedding;
            if (!vecB || vecB.length === 0) continue;

            const sim = aiProvider.dotProduct(vecA, vecB);
            if (sim >= SIMILARITY_THRESHOLD) {
                cluster.push(questions[j]);
                visited.add(j);
            }
        }

        if (cluster.length > 1) {
            clusters.push(cluster);
        }
    }

    // Update database records with repeat group information
    for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
        const cluster = clusters[cIdx];
        const groupId = `repeat_${subject.replace(/\s+/g, '_')}_${cIdx + 1}`;
        const count = cluster.length;

        const qIds = cluster.map(q => q._id);
        await Question.updateMany(
            { _id: { $in: qIds } },
            { $set: { repeatGroupId: groupId, repeatCount: count } }
        );
    }

    return clusters;
}

/**
 * Get Topic Insights and Repeat Frequency for a subject / branch / semester
 */
async function getSubjectInsights({ subject, branch, semester }) {
    const query = { isVerified: true, aiStatus: 'ready' };
    if (subject) query.subject = subject;
    if (branch) query.branch = branch;
    if (semester) query.semester = semester;

    const verifiedPapers = await Paper.find(query).select('_id subject year');
    const paperIds = verifiedPapers.map(p => p._id);

    if (paperIds.length === 0) {
        return {
            subject: subject || 'All',
            topTopics: [],
            repeatClusters: [],
            totalQuestions: 0
        };
    }

    const questions = await Question.find({
        paper: { $in: paperIds },
        processingStatus: 'completed'
    }).lean();

    // 1. Topic frequency analysis
    const topicMap = new Map(); // topic -> { count, years: Set }
    for (const q of questions) {
        const topic = (q.topic || 'General').trim();
        if (!topicMap.has(topic)) {
            topicMap.set(topic, { topic, count: 0, years: new Set() });
        }
        const entry = topicMap.get(topic);
        entry.count++;
        if (q.examYear) entry.years.add(q.examYear);
    }

    const topTopics = Array.from(topicMap.values())
        .map(t => ({
            topic: t.topic,
            count: t.count,
            years: Array.from(t.years).sort((a, b) => b - a)
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 15);

    // 2. Repeat clusters
    const repeatMap = new Map(); // repeatGroupId -> [questions]
    for (const q of questions) {
        if (q.repeatGroupId && q.repeatCount > 1) {
            if (!repeatMap.has(q.repeatGroupId)) {
                repeatMap.set(q.repeatGroupId, []);
            }
            repeatMap.get(q.repeatGroupId).push(q);
        }
    }

    const repeatClusters = Array.from(repeatMap.entries()).map(([groupId, groupQuestions]) => {
        const years = [...new Set(groupQuestions.map(q => q.examYear))].sort((a, b) => a - b);
        return {
            repeatGroupId: groupId,
            questionText: groupQuestions[0].questionText,
            topic: groupQuestions[0].topic || '',
            repeatCount: groupQuestions.length,
            years,
            instances: groupQuestions.map(q => ({
                questionNumber: q.questionNumber,
                examYear: q.examYear,
                sourceFileUrl: q.sourceFileUrl
            }))
        };
    }).sort((a, b) => b.repeatCount - a.repeatCount);

    return {
        subject: subject || 'All',
        topTopics,
        repeatClusters,
        totalQuestions: questions.length
    };
}

module.exports = {
    computeSubjectRepeats,
    getSubjectInsights
};

