const mongoose = require('mongoose');
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const Question = require('../models/Question');
const Paper = require('../models/Paper');
const aiProvider = require('../services/aiProvider');
const vectorStore = require('../services/vectorStore');

async function reembedAll() {
    try {
        console.log('Connecting to MongoDB...');
        await mongoose.connect(process.env.MONGO_URI);
        console.log('MongoDB connected.');

        const targetModel = aiProvider.GEMINI_EMBEDDING_MODEL;
        const targetDim = aiProvider.GEMINI_EMBEDDING_DIM;

        console.log(`Target embedding model: ${targetModel} (dim: ${targetDim})`);

        // Find verified papers
        const verifiedPapers = await Paper.find({ isVerified: true }).select('_id');
        const verifiedIds = verifiedPapers.map(p => p._id);

        // Find questions needing re-embedding
        const questionsToUpdate = await Question.find({
            paper: { $in: verifiedIds },
            $or: [
                { embeddingModel: { $ne: targetModel } },
                { embeddingDim: { $ne: targetDim } }
            ]
        });

        console.log(`Found ${questionsToUpdate.length} questions requiring re-embedding.`);

        const BATCH_SIZE = 10;
        for (let i = 0; i < questionsToUpdate.length; i += BATCH_SIZE) {
            const batch = questionsToUpdate.slice(i, i + BATCH_SIZE);
            const texts = batch.map(q => [q.subject, q.topic, q.questionText].filter(Boolean).join(' | ').slice(0, 1000));

            console.log(`Embedding batch ${i / BATCH_SIZE + 1} of ${Math.ceil(questionsToUpdate.length / BATCH_SIZE)}...`);
            const vectors = await aiProvider.embedTexts(texts, 'RETRIEVAL_DOCUMENT');

            for (let j = 0; j < batch.length; j++) {
                batch[j].embedding = vectors[j];
                batch[j].embeddingModel = targetModel;
                batch[j].embeddingDim = targetDim;
                await batch[j].save();
            }

            // Brief pause for RPM rate limit pacing
            await new Promise(r => setTimeout(r, 2000));
        }

        vectorStore.invalidateCache();
        console.log('✅ Re-embedding completed successfully.');
        process.exit(0);
    } catch (err) {
        console.error('Re-embedding failed:', err);
        process.exit(1);
    }
}

if (require.main === module) {
    reembedAll();
}

module.exports = { reembedAll };

