const mongoose = require('mongoose');
const tenantPlugin = require('./tenantPlugin');

const examSchema = new mongoose.Schema({
  name:{type:String,required:true,trim:true},
  class:{type:String,required:true,trim:true},
  subject:{type:String,required:true,trim:true},
  examDate:{type:Date,required:true},
  totalMarks:{type:Number,required:true,default:100},
  status:{type:String,enum:['upcoming','ongoing','completed','cancelled'],default:'upcoming'}
},{timestamps:true});

examSchema.plugin(tenantPlugin);

module.exports = mongoose.models.Exam || mongoose.model('Exam',examSchema);