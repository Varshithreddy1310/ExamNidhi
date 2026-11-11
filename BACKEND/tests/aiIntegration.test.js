const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const { protect, authorize } = require('../middleware/authMiddleware');
const aiController = require('../controllers/aiController');

process.env.JWT_SECRET = 'test_secret_key_123';

function mockReqRes(options = {}) {
    const req = {
        cookies: options.cookies || {},
        user: options.user || null,
        body: options.body || {},
        params: options.params || {},
        query: options.query || {}
    };

    let statusCode = 200;
    let jsonBody = null;

    const res = {
        status(code) {
            statusCode = code;
            return this;
        },
        json(data) {
            jsonBody = data;
            return this;
        },
        getStatus: () => statusCode,
        getJson: () => jsonBody
    };

    let nextCalled = false;
    const next = () => {
        nextCalled = true;
    };

    return { req, res, next, isNextCalled: () => nextCalled };
}

test('Auth Middleware: rejects requests with no cookie token (401)', () => {
    const { req, res, next, isNextCalled } = mockReqRes({ cookies: {} });

    protect(req, res, next);

    assert.strictEqual(isNextCalled(), false);
    assert.strictEqual(res.getStatus(), 401);
    assert.ok(res.getJson().message.includes('Not authorized'));
});

test('Auth Middleware: allows valid token and populates req.user', () => {
    const token = jwt.sign({ id: 'user123', role: 'student' }, process.env.JWT_SECRET);
    const { req, res, next, isNextCalled } = mockReqRes({ cookies: { token } });

    protect(req, res, next);

    assert.strictEqual(isNextCalled(), true);
    assert.strictEqual(req.user.id, 'user123');
    assert.strictEqual(req.user.role, 'student');
});

test('Authorize Middleware: blocks student role from admin route (403)', () => {
    const { req, res, next, isNextCalled } = mockReqRes({
        user: { id: 'student123', role: 'student' }
    });

    const adminOnly = authorize('admin');
    adminOnly(req, res, next);

    assert.strictEqual(isNextCalled(), false);
    assert.strictEqual(res.getStatus(), 403);
    assert.ok(res.getJson().message.includes('Access denied'));
});

test('Authorize Middleware: grants access to admin role on admin route', () => {
    const { req, res, next, isNextCalled } = mockReqRes({
        user: { id: 'admin123', role: 'admin' }
    });

    const adminOnly = authorize('admin');
    adminOnly(req, res, next);

    assert.strictEqual(isNextCalled(), true);
});

test('Validation: searchPyqs returns 400 when query is empty', async () => {
    const { req, res } = mockReqRes({
        user: { id: 'user1' },
        body: { query: '   ' }
    });

    await aiController.searchPyqs(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getJson().error, 'Search query is required');
});

test('Validation: practice generator returns 400 when query is missing', async () => {
    const { req, res } = mockReqRes({
        user: { id: 'user1' },
        body: { query: '' }
    });

    await aiController.generatePractice(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getJson().error, 'Topic or query is required');
});

test('Validation: similar questions returns 400 when neither questionId nor text is provided', async () => {
    const { req, res } = mockReqRes({
        user: { id: 'user1' },
        body: {}
    });

    await aiController.similarQuestions(req, res);

    assert.strictEqual(res.getStatus(), 400);
    assert.strictEqual(res.getJson().error, 'questionId or text is required');
});
