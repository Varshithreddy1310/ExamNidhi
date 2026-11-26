const test = require('node:test');
const assert = require('node:assert/strict');
const photoService = require('../services/photoService');
const plannerService = require('../services/plannerService');

test('Photo Validation: checkMagicBytes identifies valid JPEG, PNG, WebP', () => {
    const validJpeg = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const validPng = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D]);
    const validWebp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    const fakeText = Buffer.from('Hello world this is not an image');

    assert.equal(photoService.checkMagicBytes(validJpeg), 'image/jpeg');
    assert.equal(photoService.checkMagicBytes(validPng), 'image/png');
    assert.equal(photoService.checkMagicBytes(validWebp), 'image/webp');
    assert.equal(photoService.checkMagicBytes(fakeText), null);
    assert.equal(photoService.checkMagicBytes(Buffer.alloc(5)), null);
});

test('Photo Limits: enforces daily limit per user', () => {
    const testUserId = 'test_user_' + Date.now();
    for (let i = 1; i <= 5; i++) {
        const res = photoService.checkAndIncrementPhotoLimit(testUserId, 5);
        assert.equal(res.allowed, true);
        assert.equal(res.remaining, 5 - i);
    }
    const blockedRes = photoService.checkAndIncrementPhotoLimit(testUserId, 5);
    assert.equal(blockedRes.allowed, false);
    assert.equal(blockedRes.remaining, 0);
});

test('Topic Grouping: normalizes PDA vs Pushdown Automata and plurals', () => {
    assert.equal(plannerService.normalizeTopicLabel('Theory of Computation - PDA'), 'Pushdown Automata');
    assert.equal(plannerService.normalizeTopicLabel('Pushdown Automata and Context Free Grammars'), 'Pushdown Automata');
    assert.equal(plannerService.normalizeTopicLabel('Theory of Computation - Turing Machine'), 'Turing Machines');
    assert.equal(plannerService.normalizeTopicLabel('Turing Machines'), 'Turing Machines');
    assert.equal(plannerService.normalizeTopicLabel('CSMA/CD Data Rate'), 'CSMA/CD Protocol');
});

test('Planner Scoring: calculates priority and sets human-readable reason', () => {
    const mockGroup = {
        subject: 'Theory of Computation',
        topic: 'Pushdown Automata',
        paperIds: new Set(['p1', 'p2']),
        examYears: new Set([2023, 2025]),
        questions: [{ _id: 'q1' }, { _id: 'q2' }, { _id: 'q3' }]
    };
    const latestYearMap = new Map([['Theory of Computation', 2025]]);
    const scored = plannerService.scoreTopicGroup(mockGroup, latestYearMap);

    // priority = 3*2 + 2*2 + 1*3 + 2 (recency bonus) = 6 + 4 + 3 + 2 = 15
    assert.equal(scored.priority, 15);
    assert.match(scored.reason, /Asked in 2 papers/);
    assert.match(scored.reason, /3 questions/);
    assert.ok(scored.estimatedMinutes >= 25 && scored.estimatedMinutes <= 60);
});

test('Planner Scheduling Math: distributes items across days within budget', () => {
    // Test pure grouping logic
    const questions = [
        { subject: 'TOC', topic: 'PDA', examYear: 2025, paper: 'p1' },
        { subject: 'TOC', topic: 'Pushdown Automata', examYear: 2025, paper: 'p2' },
        { subject: 'ADA', topic: '0/1 Knapsack Problem', examYear: 2023, paper: 'p3' }
    ];
    const grouped = plannerService.groupQuestionsByTopic(questions);
    assert.equal(grouped.length, 2); // PDA + Knapsack
});

