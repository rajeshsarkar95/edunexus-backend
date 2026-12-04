const { Schema, models, model } = require("mongoose");
const tenantPlugin = require('./tenantPlugin');

const counterSchema = new Schema(
  { _id: String, seq: { type: Number, default: 0 } },
  { versionKey: false }
);

counterSchema.plugin(tenantPlugin);
module.exports = models.ReportCounter || model("ReportCounter", counterSchema);
