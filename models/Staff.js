const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const staffSchema = new mongoose.Schema({
  employeeNumber: { type: String, trim: true, uppercase: true, sparse: true },
  name: { type: String, required: true, trim: true },
  role: { type: String, required: true, trim: true },
  department: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true, match: /^\S+@\S+\.\S+$/ },
  phone: { type: String, trim: true, match: /^\d{10}$/ },
  joiningDate: { type: Date, default: Date.now },
  status: { type: String, enum: ['active', 'inactive', 'on leave'], default: 'active' },
}, { timestamps: true });

staffSchema.index({ schoolId: 1, employeeNumber: 1 }, { unique: true, partialFilterExpression: { employeeNumber: { $exists: true } } });
staffSchema.index({ schoolId: 1, name: 1, department: 1 });
staffSchema.plugin(tenantPlugin);

module.exports = mongoose.models.Staff || mongoose.model('Staff', staffSchema);
