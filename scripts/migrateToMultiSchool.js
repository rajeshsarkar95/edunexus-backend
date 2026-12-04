const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const localMode = process.argv.includes('--local');
const remoteMode = process.argv.includes('--remote');
if (localMode === remoteMode) {
  throw new Error('Choose exactly one migration target: --local or --remote.');
}
const envPath = localMode
  ? path.resolve(__dirname, '..', '.env.local')
  : process.env.EDUMANAGE_ENV_FILE || '.env';

if (localMode && !fs.existsSync(envPath)) {
  throw new Error('Create backend .env.local before running a local migration.');
}
const envConfig = dotenv.config({ path: envPath, override: localMode });
if (envConfig.error) throw new Error(`Could not load the requested environment file: ${envPath}`);

const mongoose = require('mongoose');
mongoose.set('autoIndex', false);
const { runWithTenantContext } = require('../utils/tenantContext');
const School = require('../models/School');
const SchoolSettings = require('../models/SchoolSettings');
const User = require('../models/User');
require('../models/Admission');
const AdmissionCounter = mongoose.models.AdmissionCounter;
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const Class = require('../models/Class');
const Subject = require('../models/Subject');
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
const ReportCounter = require('../models/ReportCounter');
const FeeCategory = require('../models/FeeCategory');
const FeeStructure = require('../models/FeeStructure');
const FinanceTransaction = require('../models/FinanceTransaction');
const AuditLog = require('../models/AuditLog');

const SCHOOL_MODELS = [
  User, Student, Teacher, Class, Subject, Attendance, Exam, Result, Fee,
  Admission, Notice, Timetable, Book, Transport, Staff, Department,
  EmployeeRecord, SmsLog, StudentRecord, Report, ReportActivity, ReportView,
  ReportCounter, FeeCategory, FeeStructure, FinanceTransaction, SchoolSettings, AuditLog,
  AdmissionCounter,
];

const LEGACY_UNIQUE_INDEXES = {
  User: ['email_1'],
  Student: ['studentNumber_1', 'rollNumber_1', 'admissionNumber_1'],
  Teacher: ['aadharNumber_1', 'email_1'],
  Class: ['name_1_section_1_session_1'],
  Subject: ['code_1'],
  Department: ['name_1'],
  Staff: ['employeeNumber_1'],
  Book: ['isbn_1'],
  Transport: ['routeNumber_1'],
  Attendance: ['class_1_date_1'],
  Result: ['student_1_exam_1'],
  Admission: ['applicationId_1'],
  Report: ['reportId_1'],
  ReportView: ['userKey_1_reportId_1'],
  EmployeeRecord: [
    'employeeType_1_employeeId_1_recordType_1_date_1',
    'employeeType_1_employeeId_1_recordType_1',
    'employeeType_1_employeeId_1_recordType_1_month_1',
  ],
  Timetable: ['class_1_session_1'],
  FeeStructure: ['class_1_session_1_feeType_1'],
  FeeCategory: ['key_1'],
};

const INDEX_MODELS = [School, ...SCHOOL_MODELS];

const initialSchool = {
  schoolId: (process.env.MIGRATION_SCHOOL_ID || 'SCHOOL_001').trim().toUpperCase(),
  name: (process.env.MIGRATION_SCHOOL_NAME || 'AR Public school').trim(),
  email: process.env.MIGRATION_SCHOOL_EMAIL?.trim().toLowerCase() || undefined,
  city: process.env.MIGRATION_SCHOOL_CITY?.trim() || 'Pilibhit',
  state: process.env.MIGRATION_SCHOOL_STATE?.trim() || undefined,
  country: process.env.MIGRATION_SCHOOL_COUNTRY?.trim() || undefined,
  status: 'active',
};
const adminEmail = (process.env.MIGRATION_ADMIN_EMAIL || 'arpublicschool1088@gmail.com').trim().toLowerCase();
const apply = process.argv.includes('--apply');
const confirmRemoteWrite = process.argv.includes('--confirm-remote-write');
const verifyOnly = process.argv.includes('--verify');

function missingSchoolFilter(Model) {
  const missing = { $or: [{ schoolId: { $exists: false } }, { schoolId: null }] };
  return Model === User
    ? { $and: [{ role: { $ne: 'super_admin' } }, missing] }
    : missing;
}

async function missingCount(Model) {
  return Model.countDocuments(missingSchoolFilter(Model));
}

async function verify(school) {
  const missing = [];
  for (const Model of SCHOOL_MODELS) {
    const count = await missingCount(Model);
    if (count) missing.push({ model: Model.modelName, missingSchoolId: count });
  }
  const admin = await User.findOne({ email: adminEmail, role: 'admin', schoolId: school._id }).select('_id email role');
  if (!admin) missing.push({ model: 'User', missingSchoolAdministrator: adminEmail });
  const assignedSuperAdmins = await User.countDocuments({
    role: 'super_admin',
    schoolId: { $exists: true, $ne: null },
  });
  if (assignedSuperAdmins) missing.push({ model: 'User', schoolAdministratorsWithSchoolId: assignedSuperAdmins });
  const settings = await SchoolSettings.findOne({ schoolId: school._id }).select('_id');
  if (!settings) missing.push({ model: 'SchoolSettings', missingInitialSettings: true });
  return missing;
}

async function ensureTenantIndexes() {
  for (const Model of INDEX_MODELS) {
    await Model.createIndexes();
    console.log(`Verified indexes for ${Model.modelName}`);
  }
}

async function dropLegacyUniqueIndexes() {
  for (const Model of SCHOOL_MODELS) {
    const names = LEGACY_UNIQUE_INDEXES[Model.modelName] ?? [];
    if (!names.length) continue;
    const indexes = await Model.collection.indexes();
    for (const name of names) {
      if (indexes.some((index) => index.name === name && index.unique)) {
        await Model.collection.dropIndex(name);
        console.log(`Dropped legacy global unique index ${Model.modelName}.${name}`);
      }
    }
  }
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required.');
  if (apply && !localMode && !confirmRemoteWrite) {
    throw new Error('Remote writes require --confirm-remote-write in addition to the backup confirmation.');
  }
  if (apply && process.env.MIGRATION_BACKUP_CONFIRMED !== 'true') {
    throw new Error('Set MIGRATION_BACKUP_CONFIRMED=true only after verifying a current Atlas backup.');
  }
  await mongoose.connect(process.env.MONGO_URI);

  await runWithTenantContext({ role: 'super_admin', bypassTenant: true }, async () => {
    let school = await School.findOne({ schoolId: initialSchool.schoolId });
    const administrator = await User.findOne({ email: adminEmail, role: 'admin' }).select('_id email schoolId');
    if (!administrator) throw new Error(`Existing school administrator ${adminEmail} was not found.`);
    if (administrator.schoolId && school && String(administrator.schoolId) !== String(school._id)) {
      throw new Error('The configured administrator already belongs to a different school.');
    }

    if (verifyOnly) {
      if (!school) throw new Error(`School ${initialSchool.schoolId} does not exist.`);
      const failures = await verify(school);
      if (failures.length) {
        console.error(JSON.stringify({ verification: 'failed', failures }, null, 2));
        process.exitCode = 2;
        return;
      }
      console.log(JSON.stringify({ verification: 'passed', schoolId: school.schoolId, schoolName: school.name }, null, 2));
      return;
    }

    const counts = [];
    for (const Model of SCHOOL_MODELS) {
      counts.push({ model: Model.modelName, missingSchoolId: await missingCount(Model) });
    }
    if (!apply) {
      console.log(JSON.stringify({
        mode: 'dry-run',
        school: initialSchool,
        administrator: { email: administrator.email, alreadyAssigned: Boolean(administrator.schoolId) },
        collections: counts,
        note: 'No records were changed. Re-run with --apply and MIGRATION_BACKUP_CONFIRMED=true after verifying the backup.',
      }, null, 2));
      return;
    }

    if (school?.status !== 'active') throw new Error('The initial school exists but is not active; resolve its status before migration.');
    if (!school) school = await School.create(initialSchool);
    if (administrator.schoolId && String(administrator.schoolId) !== String(school._id)) {
      throw new Error('The configured administrator belongs to another school; no migration was applied.');
    }

    for (const Model of SCHOOL_MODELS) {
      const filter = missingSchoolFilter(Model);
      const result = await Model.updateMany(
        filter,
        { $set: { schoolId: school._id } },
      );
      if (result.modifiedCount) console.log(`${Model.modelName}: assigned ${result.modifiedCount} records`);
    }
    await User.updateOne({ _id: administrator._id }, { $set: { schoolId: school._id } });
    await School.updateOne({ _id: school._id }, { $set: { adminId: administrator._id } });
    await SchoolSettings.updateOne(
      { schoolId: school._id },
      { $setOnInsert: { schoolId: school._id } },
      { upsert: true },
    );
    const admissionIds = await Admission.find({
      schoolId: school._id,
      applicationId: /^APP-\d{4}-\d+$/,
    }).select('applicationId').lean();
    const admissionSequenceByYear = new Map();
    for (const { applicationId } of admissionIds) {
      const match = /^APP-(\d{4})-(\d+)$/.exec(applicationId || '');
      if (!match) continue;
      const year = match[1];
      const sequence = Math.max(0, Number(match[2]) - 1000);
      admissionSequenceByYear.set(year, Math.max(admissionSequenceByYear.get(year) || 0, sequence));
    }
    for (const [year, latestSequence] of admissionSequenceByYear) {
      const legacyCounter = await AdmissionCounter.findById(`admission-${year}`).select('seq').lean();
      await AdmissionCounter.updateOne(
        { _id: `admission-${school._id}-${year}` },
        {
          $max: { seq: Math.max(latestSequence, legacyCounter?.seq || 0) },
          $setOnInsert: { schoolId: school._id },
        },
        { upsert: true },
      );
    }
    const reportCounterId = `report-${school._id}`;
    if (!(await ReportCounter.exists({ _id: reportCounterId, schoolId: school._id }))) {
      const latestReport = await Report.findOne({ schoolId: school._id }).sort({ seq: -1 }).select('seq').lean();
      await ReportCounter.create({
        _id: reportCounterId,
        seq: latestReport ? Math.max(0, latestReport.seq - 1000) : 0,
        schoolId: school._id,
      });
    }

    const failures = await verify(school);
    if (failures.length) {
      console.error(JSON.stringify({ verification: 'failed', failures }, null, 2));
      process.exitCode = 2;
      return;
    }
    await ensureTenantIndexes();
    await dropLegacyUniqueIndexes();
    console.log(JSON.stringify({
      migration: 'applied',
      verification: 'passed',
      schoolId: school.schoolId,
      schoolName: school.name,
      note: 'Tenant enforcement remains disabled. Enable it only after confirming application smoke tests.',
    }, null, 2));
  });
}

main()
  .catch((error) => {
    console.error(`Multi-school migration failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => mongoose.disconnect());
