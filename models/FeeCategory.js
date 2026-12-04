const mongoose = require('mongoose');

const feeCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  key: { type: String, required: true, lowercase: true, trim: true },
}, { timestamps: true });

feeCategorySchema.index({ schoolId: 1, key: 1 }, { unique: true });
feeCategorySchema.plugin(require('./tenantPlugin'));

module.exports = mongoose.models.FeeCategory || mongoose.model('FeeCategory', feeCategorySchema);
