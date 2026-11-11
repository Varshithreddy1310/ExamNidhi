const test = require('node:test');
const assert = require('node:assert/strict');

const aiProvider = require('../services/aiProvider');
const { computeNormalizedHash, assessTextQuality } = require('../services/paperProcessor');

test('Math: vector normalization produces unit vector (L2 norm = 1)', () => {
    const vec = [3, 4];
    const norm = aiProvider.normalizeVector(vec);
    assert.strictEqual(norm.length, 2);
    assert.ok(Math.abs(norm[0] - 0.6) < 1e-6);
    assert.ok(Math.abs(norm[1] - 0.8) < 1e-6);

    const length = Math.sqrt(norm[0] * norm[0] + norm[1] * norm[1]);
    assert.ok(Math.abs(length - 1.0) < 1e-6);
});

test('Math: zero vector normalization handles zero without NaN or crash', () => {
    const zeroVec = [0, 0, 0];
    const result = aiProvider.normalizeVector(zeroVec);
    assert.deepStrictEqual(result, [0, 0, 0]);
});

test('Math: dotProduct returns 1.0 for identical normalized vectors, 0 for orthogonal', () => {
    const v1 = aiProvider.normalizeVector([1, 0, 0]);
    const v2 = aiProvider.normalizeVector([1, 0, 0]);
    const v3 = aiProvider.normalizeVector([0, 1, 0]);

    assert.ok(Math.abs(aiProvider.dotProduct(v1, v2) - 1.0) < 1e-6);
    assert.ok(Math.abs(aiProvider.dotProduct(v1, v3) - 0.0) < 1e-6);
});

test('Math: dotProduct handles dimension mismatch gracefully by returning 0', () => {
    const v1 = [1, 2, 3];
    const v2 = [1, 2];
    assert.strictEqual(aiProvider.dotProduct(v1, v2), 0);
});

test('Text Hashing: normalizes casing, punctuation, and whitespace before SHA-256', () => {
    const text1 = 'Explain   the ACID properties in DBMS!';
    const text2 = 'explain the acid properties in dbms.';
    const text3 = 'What is Deadlock?';

    const hash1 = computeNormalizedHash(text1);
    const hash2 = computeNormalizedHash(text2);
    const hash3 = computeNormalizedHash(text3);

    assert.strictEqual(hash1, hash2, 'Hash 1 and 2 should match despite punctuation/casing/spacing');
    assert.notStrictEqual(hash1, hash3, 'Hash 1 and 3 should not match');
});

test('Text Quality Assessment: identifies high-quality text PDF content', () => {
    const goodPage = `
        DEPARTMENT OF COMPUTER SCIENCE & ENGINEERING
        END SEMESTER EXAMINATION 2024
        Subject: Theory of Computation
        Q1. Define deterministic finite automata (DFA) with formal 5-tuple definition. (5 Marks)
        Q2. (a) Construct a minimum state DFA equivalent to the given NFA.
            (b) State and prove the Pumping Lemma for regular languages.
        Q3. Explain Chomsky Normal Form with a suitable grammar example.
    `;
    const result = assessTextQuality([goodPage]);
    assert.strictEqual(result.ok, true);
    assert.ok(result.avgCharsPerPage > 100);
    assert.ok(result.questionMarkers >= 1);
});

test('Text Quality Assessment: identifies scanned or garbled PDF content', () => {
    const emptyPage = '';
    const garbledPage = '    1 2';
    
    assert.strictEqual(assessTextQuality([]).ok, false);
    assert.strictEqual(assessTextQuality([emptyPage]).ok, false);
    assert.strictEqual(assessTextQuality([garbledPage]).ok, false);
});

test('RRF logic: ranks item present in both top semantic and keyword higher', () => {
    const RRF_K = 60;
    const rrfScores = new Map();

    const semanticRanking = ['Q1', 'Q2', 'Q3'];
    const keywordRanking = ['Q2', 'Q4', 'Q1'];

    semanticRanking.forEach((qId, idx) => {
        const cur = rrfScores.get(qId) || 0;
        rrfScores.set(qId, cur + 1 / (RRF_K + idx + 1));
    });

    keywordRanking.forEach((qId, idx) => {
        const cur = rrfScores.get(qId) || 0;
        rrfScores.set(qId, cur + 1 / (RRF_K + idx + 1));
    });

    const sorted = Array.from(rrfScores.entries()).sort((a, b) => b[1] - a[1]);
    
    // Q2 is #2 in semantic and #1 in keyword -> should be top ranked overall
    assert.strictEqual(sorted[0][0], 'Q2');
});

test('Citation Tag Mapping: safely filters unknown or hallucinated source tags', () => {
    const allowedSources = {
        'S1': { questionId: 'id_1', title: 'Q1' },
        'S2': { questionId: 'id_2', title: 'Q2' }
    };

    const modelTags = ['S1', 'S3', 'S99', 'INVALID', '[S2]'];
    const mapped = [];

    for (const rawTag of modelTags) {
        const clean = rawTag.replace(/[^\w]/g, '').toUpperCase();
        if (allowedSources[clean]) {
            mapped.push(allowedSources[clean]);
        }
    }

    assert.strictEqual(mapped.length, 2);
    assert.strictEqual(mapped[0].questionId, 'id_1');
    assert.strictEqual(mapped[1].questionId, 'id_2');
});

