const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const subjectSchema = new mongoose.Schema({
  name:     { type: String, required: true, trim: true },       // e.g. "Mathematics"
  code:     { type: String, required: true, uppercase: true },  // e.g. "MATH10"
  type:     { type: String, enum: ['theory','practical','both'], default: 'theory' },
  fullMarks: { type: Number, default: 100 },
  passMarks: { type: Number, default: 33 },
  classes:  [{ type: mongoose.Schema.Types.ObjectId, ref: 'Class' }],
  teachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' }],
  description: { type: String },
}, { timestamps: true });

subjectSchema.index({ schoolId: 1, code: 1 }, { unique: true });
subjectSchema.plugin(tenantPlugin);

module.exports = mongoose.models.Subject || mongoose.model('Subject', subjectSchema);
