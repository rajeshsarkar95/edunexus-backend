const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const auditLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  action: { type: String, required: true, trim: true },
  targetType: { type: String, required: true, trim: true },
  targetId: { type: String, trim: true },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

auditLogSchema.index({ schoolId: 1, createdAt: -1 });
auditLogSchema.plugin(tenantPlugin);

module.exports = mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
