require('dotenv').config();
const mongoose = require('mongoose');
const Paper = require('../models/Paper');
const Question = require('../models/Question');

async function inspectDb() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to DB');
    const papers = await Paper.find({}).lean();
    console.log('Papers count:', papers.length);
    papers.forEach(p => console.log('Paper:', p._id.toString(), '|', p.subject, '| Year:', p.year, '| Verified:', p.isVerified, '| Status:', p.aiStatus, '| Qs:', p.aiQuestionCount));
    const qCount = await Question.countDocuments({});
    console.log('Total questions in DB:', qCount);
    const topics = await Question.distinct('topic');
    console.log('Unique raw topics (' + topics.length + '):', topics);
    
    // Group by subject and count
    const subjectCounts = await Question.aggregate([
      { $group: { _id: '$subject', count: { $sum: 1 }, topics: { $addToSet: '$topic' } } }
    ]);
    console.log('Questions by subject:', JSON.stringify(subjectCounts, null, 2));

  } catch (err) {
    console.error('Inspection error:', err);
  } finally {
    await mongoose.disconnect();
  }
}
inspectDb();
