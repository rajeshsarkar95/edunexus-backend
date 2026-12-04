const mongoose = require('mongoose');

const schoolSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  schoolId: { type: String, required: true, unique: true, trim: true, uppercase: true },
  email: { type: String, trim: true, lowercase: true },
  phone: { type: String, trim: true },
  logo: { type: String, trim: true },
  address: { type: String, trim: true },
  city: { type: String, trim: true },
  state: { type: String, trim: true },
  country: { type: String, trim: true },
  postalCode: { type: String, trim: true },
  website: { type: String, trim: true },
  principalName: { type: String, trim: true },
  schoolType: { type: String, trim: true },
  board: { type: String, trim: true },
  adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active', index: true },
  suspendedAt: { type: Date },
  deletedAt: { type: Date },
}, { timestamps: true });

schoolSchema.index({ name: 1 });
schoolSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.models.School || mongoose.model('School', schoolSchema);
