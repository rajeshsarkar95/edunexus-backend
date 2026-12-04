const { Schema, models, model } = require("mongoose");
const tenantPlugin = require('./tenantPlugin');

const viewSchema = new Schema(
  {
    userKey: { type: String, required:true},
    reportId: { type: String, required:true},
    viewedAt: { type: Date, default: Date.now},
  },
  { versionKey:false}
);

viewSchema.index({ schoolId: 1, userKey: 1, reportId: 1 }, { unique: true });
viewSchema.plugin(tenantPlugin);
module.exports = models.ReportView || model("ReportView", viewSchema);
