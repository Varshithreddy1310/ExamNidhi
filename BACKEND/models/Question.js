const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
    paper: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Paper', 
        required: true, 
        index: true 
    },
    questionNumber: { 
        type: String, 
        default: '' 
    },
    questionText: { 
        type: String, 
        required: true 
    },
    topic: { 
        type: String, 
        default: '' 
    },
    marks: { 
        type: Number, 
        default: null 
    },
    // Denormalized from Paper at processing time (never invented by the model)
    subject: { 
        type: String, 
        required: true 
    },
    academicYear: { 
        type: String, 
        default: '1st Year' 
    },
    branch: { 
        type: String, 
        default: 'Computer Science' 
    },
    semester: { 
        type: String, 
        default: 'Sem 1' 
    },
    examYear: { 
        type: Number, 
        required: true 
    },
    sourceFileUrl: { 
        type: String, 
        required: true 
    },

    embedding: { 
        type: [Number], 
        select: false 
    }, // L2-normalized vector
    embeddingModel: { 
        type: String, 
        default: '' 
    },
    embeddingDim: { 
        type: Number, 
        default: 768 
    },
    contentHash: { 
        type: String, 
        required: true 
    },
    pageHint: { 
        type: Number, 
        default: null 
    },
    processingStatus: { 
        type: String, 
        enum: ['pending', 'processing', 'completed', 'failed'], 
        default: 'completed' 
    },
    repeatGroupId: { 
        type: String, 
        default: '' 
    },
    repeatCount: { 
        type: Number, 
        default: 1 
    }
}, { timestamps: true });

// Compound unique index per paper to ensure deduplication
questionSchema.index({ paper: 1, contentHash: 1 }, { unique: true });

// Filter index
questionSchema.index({ subject: 1, branch: 1, semester: 1, examYear: 1 });

// Full text index for keyword retrieval
questionSchema.index({ questionText: 'text', topic: 'text' });

module.exports = mongoose.model('Question', questionSchema);

