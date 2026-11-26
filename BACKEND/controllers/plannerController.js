const StudyPlan = require('../models/StudyPlan');
const Question = require('../models/Question');
const Paper = require('../models/Paper');
const plannerService = require('../services/plannerService');

// 1. Generate and save a new study plan
exports.createPlan = async (req, res) => {
    try {
        const userId = req.user.id;
        const { title, examDate, subjects, filters, hoursPerDay, includeRevisionDay } = req.body;

        if (!examDate) {
            return res.status(400).json({ error: 'Exam date is required.' });
        }
        if (!subjects || !Array.isArray(subjects) || subjects.length === 0) {
            return res.status(400).json({ error: 'Please select at least one subject.' });
        }

        const hours = Math.min(10, Math.max(1, parseInt(hoursPerDay || '3', 10)));

        // Check user plan limit (default 5)
        const maxPlans = parseInt(process.env.PLANNER_MAX_PLANS || '5', 10);
        const count = await StudyPlan.countDocuments({ user: userId });
        if (count >= maxPlans) {
            // Check if user has an old plan to delete or warn
            const oldest = await StudyPlan.findOne({ user: userId }).sort({ createdAt: 1 });
            if (oldest) {
                await StudyPlan.findByIdAndDelete(oldest._id);
            }
        }

        const planData = await plannerService.generatePlanSchedule({
            userId,
            title,
            examDateStr: examDate,
            subjects,
            filters: filters || {},
            hoursPerDay: hours,
            includeRevisionDay: includeRevisionDay !== false
        });

        const newPlan = new StudyPlan(planData);
        await newPlan.save();

        return res.status(201).json(newPlan);
    } catch (err) {
        console.error('createPlan error:', err);
        return res.status(err.status || 400).json({ error: err.message || 'Failed to create study plan.' });
    }
};

// 2. List user's study plans
exports.listPlans = async (req, res) => {
    try {
        const userId = req.user.id;
        const plans = await StudyPlan.find({ user: userId })
            .select('title examDate subjects hoursPerDay days createdAt updatedAt')
            .sort({ createdAt: -1 })
            .lean();

        // Calculate progress summary for each plan
        const summaries = plans.map(p => {
            let totalItems = 0;
            let doneItems = 0;
            if (Array.isArray(p.days)) {
                for (const d of p.days) {
                    if (Array.isArray(d.items)) {
                        totalItems += d.items.length;
                        doneItems += d.items.filter(it => it.done).length;
                    }
                }
            }
            return {
                _id: p._id,
                title: p.title,
                examDate: p.examDate,
                subjects: p.subjects,
                hoursPerDay: p.hoursPerDay,
                daysCount: p.days ? p.days.length : 0,
                totalItems,
                doneItems,
                progressPercent: totalItems > 0 ? Math.round((doneItems / totalItems) * 100) : 0,
                createdAt: p.createdAt
            };
        });

        return res.json(summaries);
    } catch (err) {
        console.error('listPlans error:', err);
        return res.status(500).json({ error: 'Failed to list study plans.' });
    }
};

// 3. Get single study plan with source re-validation
exports.getPlan = async (req, res) => {
    try {
        const userId = req.user.id;
        const plan = await StudyPlan.findOne({ _id: req.params.id, user: userId })
            .populate({
                path: 'days.items.questionIds',
                select: 'questionNumber questionText topic subject examYear sourceFileUrl paper',
                populate: {
                    path: 'paper',
                    select: 'isVerified aiStatus fileUrl'
                }
            })
            .lean();

        if (!plan) {
            return res.status(404).json({ error: 'Study plan not found.' });
        }

        // Re-validate question sources: mark unavailable if paper was unverified or deleted
        if (Array.isArray(plan.days)) {
            for (const d of plan.days) {
                if (Array.isArray(d.items)) {
                    for (const it of d.items) {
                        if (Array.isArray(it.questionIds)) {
                            it.questionSources = it.questionIds.map(q => {
                                if (!q || !q.paper || !q.paper.isVerified) {
                                    return {
                                        _id: q ? q._id : null,
                                        isAvailable: false,
                                        questionNumber: q ? q.questionNumber : '',
                                        questionText: 'Source paper has been archived or unverified.'
                                    };
                                }
                                return {
                                    _id: q._id,
                                    isAvailable: true,
                                    questionNumber: q.questionNumber,
                                    questionText: q.questionText,
                                    topic: q.topic,
                                    subject: q.subject,
                                    examYear: q.examYear,
                                    sourceFileUrl: q.sourceFileUrl || q.paper.fileUrl
                                };
                            });
                        }
                    }
                }
            }
        }

        return res.json(plan);
    } catch (err) {
        console.error('getPlan error:', err);
        return res.status(500).json({ error: 'Failed to load study plan.' });
    }
};

// 4. Toggle item done
exports.toggleItemDone = async (req, res) => {
    try {
        const userId = req.user.id;
        const { id, itemId } = req.params;

        const plan = await StudyPlan.findOne({ _id: id, user: userId });
        if (!plan) {
            return res.status(404).json({ error: 'Study plan not found.' });
        }

        let foundItem = null;
        for (const day of plan.days) {
            for (const it of day.items) {
                if (it.itemId.toString() === itemId) {
                    it.done = !it.done;
                    foundItem = it;
                    break;
                }
            }
            if (foundItem) break;
        }

        if (!foundItem) {
            return res.status(404).json({ error: 'Study item not found.' });
        }

        await plan.save();
        return res.json({ itemId, done: foundItem.done });
    } catch (err) {
        console.error('toggleItemDone error:', err);
        return res.status(500).json({ error: 'Failed to update study item.' });
    }
};

// 5. Delete study plan
exports.deletePlan = async (req, res) => {
    try {
        const userId = req.user.id;
        const plan = await StudyPlan.findOneAndDelete({ _id: req.params.id, user: userId });
        if (!plan) {
            return res.status(404).json({ error: 'Study plan not found.' });
        }
        return res.json({ message: 'Study plan deleted successfully.' });
    } catch (err) {
        console.error('deletePlan error:', err);
        return res.status(500).json({ error: 'Failed to delete study plan.' });
    }
};

