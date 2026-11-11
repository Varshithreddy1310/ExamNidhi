const Paper = require('../models/Paper');
const User = require('../models/User');
const Question = require('../models/Question');
const { cloudinary } = require('../config/cloudinary');
const { invalidateApprovedCache } = require('../services/retrievalService');

// 1. Admin uploads a new paper
exports.uploadPaper = async (req, res) => {
    try {
        const { title, subject, year, academicYear, branch, semester } = req.body;
        const newPaper = new Paper({
            title,
            subject,
            year,
            academicYear: academicYear || "1st Year",
            branch: branch || "Computer Science",
            semester: semester || "Sem 1",
            fileUrl: req.file.path, 
            cloudinaryId: req.file.filename,
            uploadedBy: req.user.id,
            isVerified: true // Since only Admin uploads, we can set it to true immediately
        });
        await newPaper.save();
        invalidateApprovedCache();
        res.status(201).json({ message: "Paper uploaded successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 1a. Student uploads a new paper (Requires Admin Approval)
exports.studentUploadPaper = async (req, res) => {
    try {
        const { title, subject, year, academicYear, branch, semester, contributorName, scholarNumber } = req.body;
        const newPaper = new Paper({
            title,
            subject,
            year,
            academicYear: academicYear || "1st Year",
            branch: branch || "Computer Science",
            semester: semester || "Sem 1",
            fileUrl: req.file.path, 
            cloudinaryId: req.file.filename,
            uploadedBy: req.user.id,
            contributorName,
            scholarNumber,
            isVerified: false // Admin must verify
        });
        await newPaper.save();
        res.status(201).json({ message: "Your paper has been submitted successfully." });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 2. Get all verified papers for the Student Dashboard
exports.getAllPapers = async (req, res) => {
    try {
        const papers = await Paper.find({ isVerified: true });
        res.json(papers);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 3. Admin gets any pending papers (if you ever change logic to allow student uploads)
exports.getPendingPapers = async (req, res) => {
    try {
        const papers = await Paper.find({ isVerified: false });
        res.json(papers);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 4. Admin approves a paper
exports.verifyPaper = async (req, res) => {
    try {
        const paper = await Paper.findByIdAndUpdate(req.params.id, { isVerified: true }, { new: true });
        if (!paper) {
            return res.status(404).json({ message: "Paper not found" });
        }
        invalidateApprovedCache();
        res.json({ message: "Paper verified and published!", paper });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 5. Toggle progress (Check/Uncheck)
exports.toggleProgress = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        const paperId = req.params.id;

        const index = user.completedPapers.indexOf(paperId);
        if (index > -1) {
            user.completedPapers.splice(index, 1); // Uncheck
        } else {
            user.completedPapers.push(paperId); // Check
        }

        await user.save();
        res.json({ updatedProgress: user.completedPapers });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 6. Get current user data (including progress)
exports.getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('-password');
        res.json(user);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 7. Admin deletes a paper
exports.deletePaper = async (req, res) => {
    try {
        const paper = await Paper.findById(req.params.id);
        if (!paper) {
            return res.status(404).json({ message: "Paper not found" });
        }

        // Remove from Cloudinary
        if (paper.cloudinaryId) {
            try {
                // Try deleting as 'image' (new default) and 'raw' (legacy)
                await cloudinary.uploader.destroy(paper.cloudinaryId, { resource_type: 'image' });
                await cloudinary.uploader.destroy(paper.cloudinaryId, { resource_type: 'raw' });
            } catch (e) {
                console.error("Cloudinary deletion failed:", e);
            }
        }

        await Paper.findByIdAndDelete(req.params.id);
        
        // Remove associated Question records for this paper
        await Question.deleteMany({ paper: req.params.id });

        // Remove from all users' progress
        await User.updateMany({}, { $pull: { completedPapers: req.params.id } });

        // Invalidate vector and approved caches
        invalidateApprovedCache();

        res.json({ message: "Paper and associated questions deleted successfully" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 8. Get statistics mapping
exports.getStats = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        const totalPapers = await Paper.countDocuments({ isVerified: true });
        
        if (user.role === 'admin') {
            const uploadedPapers = await Paper.countDocuments({ uploadedBy: user._id });
            res.json({ type: 'admin', totalPapers, uploadedPapers });
        } else {
            const completedCount = user.completedPapers.length;
            res.json({ type: 'student', totalPapers, completedCount });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

// 9. Get progress dashboard data (overall + subject-wise)
exports.getProgressDashboard = async (req, res) => {
    try {
        const user = await User.findById(req.user.id);
        const allPapers = await Paper.find({ isVerified: true });

        // Build a Set of completed paper IDs for fast lookup
        const completedSet = new Set(user.completedPapers.map(id => id.toString()));

        const totalPapers = allPapers.length;
        const completedPapers = allPapers.filter(p => completedSet.has(p._id.toString())).length;
        const remainingPapers = totalPapers - completedPapers;
        const overallPercentage = totalPapers > 0 ? Math.round((completedPapers / totalPapers) * 100) : 0;

        // Group by subject
        const subjectMap = {};
        for (const paper of allPapers) {
            const subj = paper.subject;
            if (!subjectMap[subj]) {
                subjectMap[subj] = { subject: subj, total: 0, completed: 0 };
            }
            subjectMap[subj].total++;
            if (completedSet.has(paper._id.toString())) {
                subjectMap[subj].completed++;
            }
        }

        const subjects = Object.values(subjectMap)
            .map(s => ({
                ...s,
                remaining: s.total - s.completed,
                percentage: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0
            }))
            .sort((a, b) => b.percentage - a.percentage || a.subject.localeCompare(b.subject));

        res.json({
            overall: {
                total: totalPapers,
                completed: completedPapers,
                remaining: remainingPapers,
                percentage: overallPercentage
            },
            subjects
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};
