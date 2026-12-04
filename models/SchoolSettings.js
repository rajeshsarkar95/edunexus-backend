const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const schoolSettingsSchema = new mongoose.Schema({
  academicYear: { type: String, trim: true, default: '' },
  schoolTiming: { start: { type: String, default: '' }, end: { type: String, default: '' } },
  timezone: { type: String, default: 'Asia/Kolkata' },
  currency: { type: String, uppercase: true, default: 'INR' },
  theme: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

schoolSettingsSchema.index({ schoolId: 1 }, { unique: true });
schoolSettingsSchema.plugin(tenantPlugin);

module.exports = mongoose.models.SchoolSettings || mongoose.model('SchoolSettings', schoolSettingsSchema);
