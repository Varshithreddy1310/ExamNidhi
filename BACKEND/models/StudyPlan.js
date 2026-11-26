const mongoose = require('mongoose');

const studyPlanItemSchema = new mongoose.Schema({
    itemId: { 
        type: mongoose.Schema.Types.ObjectId, 
        default: () => new mongoose.Types.ObjectId() 
    },
    topic: { 
        type: String, 
        required: true 
    },
    subject: { 
        type: String, 
        required: true 
    },
    minutes: { 
        type: Number, 
        required: true 
    },
    reason: { 
        type: String, 
        default: '' 
    },
    questionIds: [{ 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'Question' 
    }],
    done: { 
        type: Boolean, 
        default: false 
    }
}, { _id: false });

const studyPlanDaySchema = new mongoose.Schema({
    date: { 
        type: Date, 
        required: true 
    },
    totalMinutes: { 
        type: Number, 
        required: true 
    },
    items: [studyPlanItemSchema]
}, { _id: false });

const studyPlanSchema = new mongoose.Schema({
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true, 
        index: true 
    },
    title: { 
        type: String, 
        default: 'My Study Plan' 
    },
    examDate: { 
        type: Date, 
        required: true 
    },
    subjects: [{ 
        type: String, 
        required: true 
    }],
    filters: {
        branch: { type: String, default: '' },
        semester: { type: String, default: '' }
    },
    hoursPerDay: { 
        type: Number, 
        required: true, 
        min: 1, 
        max: 10 
    },
    includeRevisionDay: { 
        type: Boolean, 
        default: true 
    },
    days: [studyPlanDaySchema],
    notScheduled: [{ 
        type: String 
    }],
    coachNote: { 
        type: String, 
        default: '' 
    }
}, { timestamps: true });

studyPlanSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('StudyPlan', studyPlanSchema);

