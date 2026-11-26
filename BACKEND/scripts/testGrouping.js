require('dotenv').config();
const mongoose = require('mongoose');
const Question = require('../models/Question');
const vectorStore = require('../services/vectorStore');
const aiProvider = require('../services/aiProvider');

// Acronym and phrase normalization dictionary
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

function cleanAndNormalizeTopic(rawTopic) {
    if (!rawTopic || typeof rawTopic !== 'string') return 'General';
    let cleaned = rawTopic.trim();
    cleaned = cleaned.replace(/^[^:-]+[-:]\s*/, '').trim();
    const lower = cleaned.toLowerCase().trim();
    if (TOPIC_SYNONYMS[lower]) {
        return TOPIC_SYNONYMS[lower];
    }
    // General fallback: title case
    return cleaned;
}

async function runTest() {
    await mongoose.connect(process.env.MONGO_URI);
    const questions = await Question.find({}).lean();
    console.log(`Total questions: ${questions.length}`);

    const rawTopics = [...new Set(questions.map(q => q.topic))];
    console.log(`Initial raw topics count: ${rawTopics.length}`);

    const grouped = new Map();
    questions.forEach(q => {
        const norm = cleanAndNormalizeTopic(q.topic);
        if (!grouped.has(norm)) grouped.set(norm, []);
        grouped.get(norm).push(q);
    });

    console.log(`Normalized topic groups count: ${grouped.size}`);
    for (const [topic, qs] of grouped.entries()) {
        const distinctYears = [...new Set(qs.map(q => q.examYear))];
        const distinctPapers = [...new Set(qs.map(q => q.paper.toString()))];
        console.log(` - "${topic}" (${qs[0].subject}): ${qs.length} Qs across ${distinctPapers.length} papers, years: [${distinctYears.join(', ')}]`);
    }

    await mongoose.disconnect();
}
runTest();
