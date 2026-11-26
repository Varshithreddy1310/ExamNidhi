const mongoose = require('mongoose');

const sourceSchema = new mongoose.Schema({
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    paperId: { type: mongoose.Schema.Types.ObjectId, ref: 'Paper' },
    questionText: String,
    questionNumber: String,
    subject: String,
    topic: String,
    examYear: Number,
    semester: String,
    branch: String,
    sourceFileUrl: String,
    score: Number,
    sourceStatus: { type: String, enum: ['available', 'unavailable'], default: 'available' }
}, { _id: false });

const practiceItemSchema = new mongoose.Schema({
    prompt: { type: String, required: true },
    answer: { type: String, default: '' },
    inspiredBy: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }]
}, { _id: false });

const messageSchema = new mongoose.Schema({
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    kind: { type: String, enum: ['chat', 'search', 'similar', 'practice', 'photo'], default: 'chat' },
    notEnoughContext: { type: Boolean, default: false },
    sources: [sourceSchema],
    practice: [practiceItemSchema],
    createdAt: { type: Date, default: Date.now }
});

const aiChatSchema = new mongoose.Schema({
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true, 
        index: true 
    },
    title: { 
        type: String, 
        default: 'New Conversation' 
    },
    filters: {
        subject: { type: String, default: '' },
        branch: { type: String, default: '' },
        semester: { type: String, default: '' },
        examYear: { type: Number, default: null }
    },
    messages: [messageSchema]
}, { timestamps: true });

// Limit chats per user query index
aiChatSchema.index({ user: 1, updatedAt: -1 });

module.exports = mongoose.model('AiChat', aiChatSchema);

