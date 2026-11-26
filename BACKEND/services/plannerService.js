const Question = require('../models/Question');
const Paper = require('../models/Paper');
const aiProvider = require('./aiProvider');

// Topic synonyms and acronym normalization dictionary
const TOPIC_SYNONYMS = {
    'pda': 'Pushdown Automata',
    'pushdown automata': 'Pushdown Automata',
    'pushdown automaton': 'Pushdown Automata',
    'pushdown automata and context free grammars': 'Pushdown Automata',
    'cfg': 'Context Free Grammar',
    'context free grammar': 'Context Free Grammar',
    'context free grammars': 'Context Free Grammar',
    'deterministic context free languages': 'Context Free Grammar',
    'dfa': 'DFA Construction',
    'dfa construction': 'DFA Construction',
    'nfa': 'NFA Construction',
    'pumping lemma': 'Pumping Lemma',
    'turing machine': 'Turing Machines',
    'turing machines': 'Turing Machines',
    'turing machines and decidability': 'Turing Machines',
    'recursive languages': 'Decidability and Languages',
    'regular languages and automata': 'Regular Languages',
    'regular languages': 'Regular Languages',
    'csma/cd': 'CSMA/CD Protocol',
    'csma/cd data rate': 'CSMA/CD Protocol',
    'slotted aloha': 'ALOHA & Channel Access',
    'channel utilization': 'Network Performance & Delay',
    'network delay': 'Network Performance & Delay',
    '0/1 knapsack problem': '0/1 Knapsack Problem',
    'matrix chain multiplication': 'Matrix Chain Multiplication',
    'merge sort': 'Divide and Conquer Sorting',
    'quicksort': 'Divide and Conquer Sorting',
    'graph coloring and backtracking': 'Backtracking & Branch Bound',
    'sum of subsets': 'Backtracking & Branch Bound',
    'travelling salesman problem': 'NP-Completeness & TSP',
    'interval graphs and greedy algorithms': 'Greedy Algorithms',
    'complexity theory': 'Complexity Theory',
    'algorithm analysis': 'Algorithm Analysis'
};

function normalizeTopicLabel(rawTopic) {
    if (!rawTopic || typeof rawTopic !== 'string') return 'General Concepts';
    let cleaned = rawTopic.trim();
    cleaned = cleaned.replace(/^[^:-]+[-:]\s*/, '').trim();
    const lower = cleaned.toLowerCase().trim();
    if (TOPIC_SYNONYMS[lower]) {
        return TOPIC_SYNONYMS[lower];
    }
    // Simple plural normalizations
    if (lower.endsWith('machines')) return cleaned.slice(0, -1);
    if (lower.endsWith('grammars')) return cleaned.slice(0, -1);
    return cleaned;
}

/**
 * Group questions by subject and normalized topic
 */
function groupQuestionsByTopic(questions) {
    const groups = new Map(); // key: `${subject}:::${normalizedTopic}`

    for (const q of questions) {
        const normTopic = normalizeTopicLabel(q.topic);
        const key = `${q.subject}:::${normTopic}`;

        if (!groups.has(key)) {
            groups.set(key, {
                subject: q.subject,
                topic: normTopic,
                questions: [],
                paperIds: new Set(),
                examYears: new Set()
            });
        }

        const g = groups.get(key);
        g.questions.push(q);
        if (q.paper) g.paperIds.add(q.paper.toString());
        if (q.examYear) g.examYears.add(q.examYear);
    }

    return Array.from(groups.values());
}

/**
 * Score each topic group:
 * priority = 3 * distinctPapers + 2 * distinctExamYears + 1 * totalQuestions + recencyBonus
 */
function scoreTopicGroup(group, latestYearMap) {
    const distinctPapers = group.paperIds.size;
    const distinctExamYears = group.examYears.size;
    const totalQuestions = group.questions.length;

    const maxSubjectYear = latestYearMap.get(group.subject) || 0;
    const hasLatestYear = group.examYears.has(maxSubjectYear);
    const recencyBonus = hasLatestYear ? 2 : 0;

    const priority = (3 * distinctPapers) + (2 * distinctExamYears) + (1 * totalQuestions) + recencyBonus;

    // Build human-friendly reason
    const sortedYears = Array.from(group.examYears).sort((a, b) => b - a);
    const yearStr = sortedYears.length > 0 ? sortedYears.slice(0, 3).join(', ') : 'recent';
    const reason = `Asked in ${distinctPapers} paper${distinctPapers > 1 ? 's' : ''} (${yearStr}) · ${totalQuestions} question${totalQuestions > 1 ? 's' : ''}`;

    return {
        ...group,
        priority,
        reason,
        // Estimate minutes: 20 mins base + 10 mins per distinct question, bounded between 25 and 60 mins
        estimatedMinutes: Math.min(60, Math.max(25, 20 + (totalQuestions * 10)))
    };
}

/**
 * Generate Day-by-Day Study Plan (Deterministic, zero AI calls required)
 */
async function generatePlanSchedule({
    userId,
    title,
    examDateStr,
    subjects,
    filters = {},
    hoursPerDay = 3,
    includeRevisionDay = true
}) {
    const examDate = new Date(examDateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    examDate.setHours(0, 0, 0, 0);

    const msPerDay = 24 * 60 * 60 * 1000;
    const totalDaysAvailable = Math.round((examDate.getTime() - today.getTime()) / msPerDay);

    if (totalDaysAvailable <= 0) {
        throw new Error('Exam date must be in the future.');
    }

    const maxDays = parseInt(process.env.PLANNER_MAX_DAYS || '90', 10);
    if (totalDaysAvailable > maxDays) {
        throw new Error(`Plan duration cannot exceed ${maxDays} days.`);
    }

    // 1. Fetch only verified, approved papers for the selected subjects & filters
    const paperQuery = {
        isVerified: true,
        aiStatus: 'ready',
        subject: { $in: subjects }
    };
    if (filters.branch) paperQuery.branch = filters.branch;
    if (filters.semester) paperQuery.semester = filters.semester;

    const verifiedPapers = await Paper.find(paperQuery).select('_id subject year').lean();
    const verifiedPaperIds = verifiedPapers.map(p => p._id);

    if (verifiedPaperIds.length === 0) {
        throw new Error('No approved question papers found for the selected subject(s).');
    }

    // Latest exam year map per subject for recency bonus
    const latestYearMap = new Map();
    verifiedPapers.forEach(p => {
        const cur = latestYearMap.get(p.subject) || 0;
        if (p.year > cur) latestYearMap.set(p.subject, p.year);
    });

    // 2. Fetch questions strictly linked to approved papers
    const questions = await Question.find({
        paper: { $in: verifiedPaperIds },
        processingStatus: 'completed'
    }).select('_id questionNumber questionText topic subject examYear paper marks').lean();

    if (questions.length === 0) {
        throw new Error('No prepared questions found for the selected subject(s).');
    }

    // 3. Group and score topics
    const rawGroups = groupQuestionsByTopic(questions);
    const scoredTopics = rawGroups.map(g => scoreTopicGroup(g, latestYearMap));

    // Sort by priority descending
    scoredTopics.sort((a, b) => b.priority - a.priority);

    // 4. Interleave subjects so no single subject is starved or dumped at the end
    const bySubjectMap = new Map();
    for (const item of scoredTopics) {
        if (!bySubjectMap.has(item.subject)) bySubjectMap.set(item.subject, []);
        bySubjectMap.get(item.subject).push(item);
    }

    const interleavedTopics = [];
    let added = true;
    while (added) {
        added = false;
        for (const subj of subjects) {
            const list = bySubjectMap.get(subj);
            if (list && list.length > 0) {
                interleavedTopics.push(list.shift());
                added = true;
            }
        }
    }

    // 5. Determine study days and daily budget
    const hasRevision = Boolean(includeRevisionDay && totalDaysAvailable >= 2);
    const studyDaysCount = hasRevision ? totalDaysAvailable - 1 : totalDaysAvailable;
    const maxDailyMinutes = Math.min(10, Math.max(1, hoursPerDay)) * 60;

    // Calculate total required minutes for all topics
    const totalRequiredMinutes = interleavedTopics.reduce((sum, t) => sum + t.estimatedMinutes, 0);

    // Dynamic daily target: evenly distribute topics across all available study days
    // while strictly respecting the student's maximum daily limit
    const idealDailyMinutes = Math.ceil(totalRequiredMinutes / studyDaysCount);
    // Give a 20% flex cushion to group topics naturally without packing everything onto day 1
    const dailyTargetMinutes = Math.min(maxDailyMinutes, Math.max(30, Math.ceil(idealDailyMinutes * 1.25)));

    const days = [];
    for (let i = 0; i < studyDaysCount; i++) {
        const d = new Date(today);
        d.setDate(today.getDate() + i);
        days.push({
            date: d,
            totalMinutes: 0,
            items: []
        });
    }

    const notScheduled = [];

    // Pass 1: Evenly distribute topics across the days using round-robin / target budget
    let currentDayIdx = 0;
    for (const topicItem of interleavedTopics) {
        let placed = false;

        // Try to place starting from currentDayIdx up to studyDaysCount
        for (let offset = 0; offset < studyDaysCount; offset++) {
            const d = (currentDayIdx + offset) % studyDaysCount;
            // Check if day has capacity under dailyTargetMinutes
            if (days[d].totalMinutes + topicItem.estimatedMinutes <= dailyTargetMinutes) {
                days[d].items.push({
                    topic: topicItem.topic,
                    subject: topicItem.subject,
                    minutes: topicItem.estimatedMinutes,
                    reason: topicItem.reason,
                    questionIds: topicItem.questions.slice(0, 5).map(q => q._id),
                    done: false
                });
                days[d].totalMinutes += topicItem.estimatedMinutes;
                placed = true;
                currentDayIdx = (d + 1) % studyDaysCount; // Advance pointer to next day for even spread
                break;
            }
        }

        // Pass 2: If ideal target was exceeded, place in any day that hasn't reached hard maxDailyMinutes
        if (!placed) {
            // Find the day with the lowest currently allocated minutes
            let minDayIdx = -1;
            let minDayMinutes = Infinity;

            for (let d = 0; d < studyDaysCount; d++) {
                if (days[d].totalMinutes + topicItem.estimatedMinutes <= maxDailyMinutes) {
                    if (days[d].totalMinutes < minDayMinutes) {
                        minDayMinutes = days[d].totalMinutes;
                        minDayIdx = d;
                    }
                }
            }

            if (minDayIdx !== -1) {
                days[minDayIdx].items.push({
                    topic: topicItem.topic,
                    subject: topicItem.subject,
                    minutes: topicItem.estimatedMinutes,
                    reason: topicItem.reason,
                    questionIds: topicItem.questions.slice(0, 5).map(q => q._id),
                    done: false
                });
                days[minDayIdx].totalMinutes += topicItem.estimatedMinutes;
                placed = true;
            }
        }

        if (!placed) {
            notScheduled.push(`${topicItem.subject}: ${topicItem.topic}`);
        }
    }

    // 6. Final Revision Day (if enabled)
    if (hasRevision) {
        const revDate = new Date(today);
        revDate.setDate(today.getDate() + studyDaysCount);

        // Collect top 5 highest priority questions across subjects for final review
        const topQuestions = questions.slice(0, 6).map(q => q._id);

        days.push({
            date: revDate,
            totalMinutes: Math.min(maxDailyMinutes, 120),
            items: [{
                topic: 'Final Revision & High-Yield PYQs',
                subject: subjects.join(', '),
                minutes: Math.min(maxDailyMinutes, 120),
                reason: 'Comprehensive review of top repeated concepts before the exam',
                questionIds: topQuestions,
                done: false
            }]
        });
    }

    // 7. Optional AI Coach Note (Deterministic fallback if disabled or failed)
    let coachNote = '';
    const enableCoach = process.env.PLANNER_COACH_NOTE !== 'false';

    if (enableCoach) {
        try {
            const prompt = `You are an academic exam strategy coach. Provide a brief 2-3 sentence motivational and strategic study tip for a student preparing for exams.
Subjects: ${subjects.join(', ')}.
Total study days: ${totalDaysAvailable}.
Hours per day: ${hoursPerDay} hours.
Topics covered: ${scoredTopics.slice(0, 6).map(t => t.topic).join(', ')}.
Guidelines:
- Keep it encouraging, concise, and focused on consistent practice.
- Do NOT predict that specific topics will definitely appear on the exam.
- Return plain text (no markdown headings, maximum 3 sentences).`;

            coachNote = await aiProvider.generateText(prompt, 200);
            coachNote = coachNote.trim();
        } catch (err) {
            console.warn('Optional coach note generation skipped:', err.message);
        }
    }

    if (!coachNote) {
        coachNote = `Stay consistent with your ${hoursPerDay}-hour daily target across ${subjects.join(' and ')}. Focus on understanding the core mechanisms behind these repeated questions rather than memorizing answers.`;
    }

    return {
        user: userId,
        title: title || `${subjects.join(' & ')} Exam Plan`,
        examDate,
        subjects,
        filters,
        hoursPerDay,
        includeRevisionDay: hasRevision,
        days,
        notScheduled,
        coachNote
    };
}

module.exports = {
    normalizeTopicLabel,
    groupQuestionsByTopic,
    scoreTopicGroup,
    generatePlanSchedule
};

