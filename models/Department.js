const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const departmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, trim: true, maxlength: 1000 },
  head: { type: String, trim: true },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

departmentSchema.index({ schoolId: 1, name: 1 }, { unique: true });
departmentSchema.plugin(tenantPlugin);

module.exports = mongoose.models.Department || mongoose.model('Department', departmentSchema);
