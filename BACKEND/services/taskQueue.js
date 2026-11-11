const Paper = require('../models/Paper');
const { processPaper } = require('./paperProcessor');

let isQueueRunning = false;
let queueStats = {
    total: 0,
    current: 0,
    successful: 0,
    failed: 0,
    isProcessing: false
};

async function processAllUnprepared() {
    if (isQueueRunning) {
        return { isProcessing: true, message: 'Bulk processing is already in progress', stats: queueStats };
    }

    const eligiblePapers = await Paper.find({
        isVerified: true,
        $or: [
            { aiStatus: { $in: ['idle', 'failed'] } },
            { aiStatus: { $exists: false } },
            { aiStatus: null },
            { aiStatus: '' }
        ]
    }).select('_id title');

    if (eligiblePapers.length === 0) {
        return { isProcessing: false, message: 'All approved papers are already prepared!', stats: queueStats };
    }

    isQueueRunning = true;
    queueStats = {
        total: eligiblePapers.length,
        current: 0,
        successful: 0,
        failed: 0,
        isProcessing: true
    };

    // Run sequentially in background
    (async () => {
        try {
            for (const paper of eligiblePapers) {
                queueStats.current++;
                try {
                    await processPaper(paper._id);
                    queueStats.successful++;
                } catch (err) {
                    console.error(`Bulk processing failed for paper ${paper._id}:`, err.message);
                    queueStats.failed++;
                }
                // Short pacing pause between papers
                await new Promise(res => setTimeout(res, 2000));
            }
        } finally {
            isQueueRunning = false;
            queueStats.isProcessing = false;
        }
    })();

    return {
        isProcessing: true,
        message: `Started processing ${eligiblePapers.length} papers in background`,
        stats: queueStats
    };
}

function getQueueStatus() {
    return { ...queueStats };
}

module.exports = {
    processAllUnprepared,
    getQueueStatus
};

