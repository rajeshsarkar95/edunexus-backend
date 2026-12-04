const crypto = require('crypto');
const School = require('../models/School');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const SchoolSettings = require('../models/SchoolSettings');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Class = require('../models/Class');
const Attendance = require('../models/Attendance');
const Exam = require('../models/Exam');
const Result = require('../models/Result');
const Fee = require('../models/Fee');
const Admission = require('../models/Admission');
const Notice = require('../models/Notice');
const Timetable = require('../models/Timetable');
const Book = require('../models/Book');
const Transport = require('../models/Transport');
const Staff = require('../models/Staff');
const Department = require('../models/Department');
const EmployeeRecord = require('../models/EmployeeRecord');
const SmsLog = require('../models/SmsLog');
const StudentRecord = require('../models/StudentRecord');
const Report = require('../models/Report');
const ReportActivity = require('../models/ReportActivity');
const ReportView = require('../models/ReportView');
const FeeCategory = require('../models/FeeCategory');
const FeeStructure = require('../models/FeeStructure');
const FinanceTransaction = require('../models/FinanceTransaction');
const { uploadBuffer } = require('../utils/cloudinary');

const SCHOOL_MODELS = [
  Student, Teacher, Class, Attendance, Exam, Result, Fee, Admission, Notice,
  Timetable, Book, Transport, Staff, Department, EmployeeRecord, SmsLog,
  StudentRecord, Report, ReportActivity, ReportView, FeeCategory, FeeStructure,
  FinanceTransaction,
];

const SCHOOL_FIELDS = [
  'name', 'email', 'phone', 'logo', 'address', 'city', 'state', 'country',
  'postalCode', 'website', 'principalName', 'schoolType', 'board',
];

function validEmail(value) {
  return typeof value === 'string' && /^\S+@\S+\.\S+$/.test(value.trim());
}

function validWebsite(value) {
  if (typeof value !== 'string') return false;
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function audit(req, action, school, details = {}) {
  return AuditLog.create({
    actor: req.user._id,
    action,
    targetType: 'School',
    targetId: String(school._id),
    schoolId: school._id,
    details: { schoolId: school.schoolId, ...details },
  });
}

async function schoolCounts(schoolObjectId) {
  const schoolId = schoolObjectId;
  const [students, teachers, parents, classes] = await Promise.all([
    Student.countDocuments({ schoolId }),
    Teacher.countDocuments({ schoolId }),
    Student.aggregate([
      { $match: { schoolId } },
      { $group: { _id: { $ifNull: ['$guardian.phone', '$guardian.email'] } } },
      { $match: { _id: { $ne: null } } },
      { $count: 'count' },
    ]).then((rows) => rows[0]?.count ?? 0),
    Class.countDocuments({ schoolId }),
  ]);
  return { students, teachers, parents, classes };
}

exports.dashboard = async (req, res) => {
  const [totalSchools, activeSchools, inactiveSchools, suspendedSchools, totalStudents, totalTeachers, totalAdmins] = await Promise.all([
    School.countDocuments({ deletedAt: null }),
    School.countDocuments({ status: 'active', deletedAt: null }),
    School.countDocuments({ status: 'inactive', deletedAt: null }),
    School.countDocuments({ status: 'suspended', deletedAt: null }),
    Student.countDocuments(),
    Teacher.countDocuments(),
    User.countDocuments({ role: 'admin' }),
  ]);
  res.json({
    success: true,
    data: { totalSchools, activeSchools, inactiveSchools, suspendedSchools, totalStudents, totalTeachers, totalAdmins },
  });
};

exports.listSchools = async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const filter = { deletedAt: null };
  if (['active', 'inactive', 'suspended'].includes(req.query.status)) filter.status = req.query.status;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { name: { $regex: escaped, $options: 'i' } },
      { schoolId: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
      { city: { $regex: escaped, $options: 'i' } },
    ];
  }
  const [schools, total] = await Promise.all([
    School.find(filter).populate('adminId', 'name email phone').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    School.countDocuments(filter),
  ]);
  const data = await Promise.all(schools.map(async (school) => ({
    ...school,
    counts: await schoolCounts(school._id),
  })));
  res.json({ success: true, count: data.length, total, page, pages: Math.ceil(total / limit), data });
};

exports.getSchool = async (req, res) => {
  const school = await School.findOne({ _id: req.params.id, deletedAt: null })
    .populate('adminId', 'name email phone role isActive')
    .lean();
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  const counts = await schoolCounts(school._id);
  res.json({ success: true, data: { ...school, counts } });
};

exports.createSchool = async (req, res) => {
  const body = req.body ?? {};
  const administrator = body.administrator ?? {};
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 160) {
    return res.status(400).json({ success: false, message: 'School name is required and must be 160 characters or fewer.' });
  }
  if (typeof administrator.name !== 'string' || !administrator.name.trim()
    || !validEmail(administrator.email)
    || typeof administrator.password !== 'string' || administrator.password.length < 12) {
    return res.status(400).json({ success: false, message: 'Provide an administrator name, valid email, and a password of at least 12 characters.' });
  }
  if (body.email && !validEmail(body.email)) {
    return res.status(400).json({ success: false, message: 'Provide a valid school email address.' });
  }
  if (body.website && !validWebsite(body.website)) {
    return res.status(400).json({ success: false, message: 'School website must be a valid HTTP or HTTPS URL.' });
  }

  let school;
  let admin;
  try {
    let schoolId;
    do {
      schoolId = `SCHOOL_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    } while (await School.exists({ schoolId }));

    const schoolData = { name: body.name.trim(), schoolId, status: 'active' };
    for (const field of SCHOOL_FIELDS) {
      if (typeof body[field] === 'string') schoolData[field] = body[field].trim();
    }
    school = await School.create(schoolData);
    admin = await User.create({
      name: administrator.name.trim(),
      email: administrator.email.trim().toLowerCase(),
      phone: typeof administrator.phone === 'string' ? administrator.phone.trim() : '',
      password: administrator.password,
      role: 'admin',
      schoolId: school._id,
      isActive: true,
    });
    school.adminId = admin._id;
    await school.save();
    await SchoolSettings.create({ schoolId: school._id });
    await audit(req, 'school.created', school, { adminId: String(admin._id) });
  } catch (error) {
    if (admin) await User.deleteOne({ _id: admin._id });
    if (school) {
      await SchoolSettings.deleteOne({ schoolId: school._id });
      await School.deleteOne({ _id: school._id });
    }
    if (error.code === 11000) return res.status(409).json({ success: false, message: 'That administrator email is already registered for this school.' });
    throw error;
  }

  res.status(201).json({
    success: true,
    data: {
      school,
      administrator: { id: admin._id, name: admin.name, email: admin.email, phone: admin.phone, role: admin.role },
    },
  });
};

exports.updateSchool = async (req, res) => {
  const school = await School.findOne({ _id: req.params.id, deletedAt: null });
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  for (const field of SCHOOL_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, field)) {
      if (typeof req.body[field] !== 'string' || req.body[field].length > (field === 'name' ? 160 : 300)) {
        return res.status(400).json({ success: false, message: `Invalid ${field}.` });
      }
      if (field === 'name' && !req.body[field].trim()) {
        return res.status(400).json({ success: false, message: 'School name cannot be empty.' });
      }
      if (field === 'email' && req.body[field] && !validEmail(req.body[field])) {
        return res.status(400).json({ success: false, message: 'Provide a valid school email address.' });
      }
      if (field === 'website' && req.body[field] && !validWebsite(req.body[field])) {
        return res.status(400).json({ success: false, message: 'School website must be a valid HTTP or HTTPS URL.' });
      }
      school[field] = req.body[field].trim();
    }
  }
  await school.save();
  await audit(req, 'school.updated', school);
  res.json({ success: true, data: school });
};

exports.uploadSchoolLogo = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'Select a JPEG, PNG, or WebP logo up to 2 MB.' });
  const school = await School.findOne({ _id: req.params.id, deletedAt: null });
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  const result = await uploadBuffer(req.file.buffer, {
    folder: `schools/${school.schoolId}`,
    public_id: `logo-${crypto.randomBytes(8).toString('hex')}`,
    resource_type: 'image',
    allowed_formats: ['jpg', 'png', 'webp'],
  });
  school.logo = result.secure_url;
  await school.save();
  await audit(req, 'school.logo_updated', school);
  res.json({ success: true, data: { logo: school.logo } });
};

exports.updateStatus = async (req, res) => {
  const status = req.body?.status;
  if (!['active', 'inactive', 'suspended'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status must be active, inactive, or suspended.' });
  }
  const school = await School.findOne({ _id: req.params.id, deletedAt: null });
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  const previousStatus = school.status;
  school.status = status;
  school.suspendedAt = status === 'suspended' ? new Date() : undefined;
  await school.save();
  await audit(req, 'school.status_changed', school, { previousStatus, status });
  res.json({ success: true, data: school });
};

exports.listAdministrators = async (req, res) => {
  const school = await School.findOne({ _id: req.params.id, deletedAt: null });
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  const administrators = await User.find({ schoolId: school._id, role: 'admin' })
    .select('name email phone isActive lastLogin createdAt')
    .sort({ createdAt: -1 });
  res.json({ success: true, data: administrators });
};

exports.deleteSchool = async (req, res) => {
  const school = await School.findOne({ _id: req.params.id, deletedAt: null });
  if (!school) return res.status(404).json({ success: false, message: 'School not found.' });
  const counts = await Promise.all(SCHOOL_MODELS.map((Model) => Model.countDocuments({ schoolId: school._id })));
  const linkedRecords = counts.reduce((sum, count) => sum + count, 0);
  if (linkedRecords > 0) {
    return res.status(409).json({
      success: false,
      message: `This school has ${linkedRecords} associated records and cannot be deleted. Suspend it instead to preserve its data.`,
    });
  }
  const adminId = school.adminId;
  school.deletedAt = new Date();
  school.status = 'inactive';
  await school.save();
  if (adminId) await User.deleteOne({ _id: adminId, schoolId: school._id });
  await audit(req, 'school.deleted', school);
  res.json({ success: true, message: 'Empty school was safely archived.' });
};
