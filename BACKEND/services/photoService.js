const crypto = require('crypto');

// Magic byte signatures for image validation
function checkMagicBytes(buffer) {
    if (!buffer || buffer.length < 12) return null;

    // JPEG: FF D8 FF
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) {
        return 'image/jpeg';
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47 &&
        buffer[4] === 0x0D && buffer[5] === 0x0A && buffer[6] === 0x1A && buffer[7] === 0x0A
    ) {
        return 'image/png';
    }

    // WebP: RIFF .... WEBP
    if (
        buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
    ) {
        return 'image/webp';
    }

    return null;
}

// In-memory cache for recent image extractions (absorbs double-clicks, TTL 5 mins)
const extractionCache = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getCachedExtraction(buffer) {
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const entry = extractionCache.get(hash);
    if (!entry) return null;
    if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
        extractionCache.delete(hash);
        return null;
    }
    return entry.result;
}

function setCachedExtraction(buffer, result) {
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    if (extractionCache.size > 100) {
        const firstKey = extractionCache.keys().next().value;
        extractionCache.delete(firstKey);
    }
    extractionCache.set(hash, { result, timestamp: Date.now() });
}

// Per-user daily photo extraction count tracker
const userPhotoUsage = new Map(); // userId -> { count, dateString }

function checkAndIncrementPhotoLimit(userId, maxPerDay = 5) {
    const today = new Date().toISOString().slice(0, 10);
    const userRecord = userPhotoUsage.get(userId);

    if (!userRecord || userRecord.dateString !== today) {
        userPhotoUsage.set(userId, { count: 1, dateString: today });
        return { allowed: true, remaining: maxPerDay - 1 };
    }

    if (userRecord.count >= maxPerDay) {
        return { allowed: false, remaining: 0 };
    }

    userRecord.count++;
    return { allowed: true, remaining: maxPerDay - userRecord.count };
}

function getRemainingPhotos(userId, maxPerDay = 5) {
    const today = new Date().toISOString().slice(0, 10);
    const userRecord = userPhotoUsage.get(userId);
    if (!userRecord || userRecord.dateString !== today) {
        return maxPerDay;
    }
    return Math.max(0, maxPerDay - userRecord.count);
}

module.exports = {
    checkMagicBytes,
    getCachedExtraction,
    setCachedExtraction,
    checkAndIncrementPhotoLimit,
    getRemainingPhotos
};

