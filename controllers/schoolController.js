const School = require('../models/School');
const SchoolSettings = require('../models/SchoolSettings');
const { uploadBuffer } = require('../utils/cloudinary');
const crypto = require('crypto');

const PROFILE_FIELDS = [
  'name', 'email', 'phone', 'logo', 'address', 'city', 'state', 'country',
  'postalCode', 'website', 'principalName', 'schoolType', 'board',
];

exports.getProfile = async (req, res) => {
  if (!req.schoolId) return res.status(409).json({ success: false, message: 'This account has not yet been assigned to a school.' });
  const school = await School.findById(req.schoolId).select('-deletedAt -suspendedAt');
  if (!school) return res.status(404).json({ success: false, message: 'School profile not found.' });
  res.json({ success: true, data: school });
};

exports.updateProfile = async (req, res) => {
  if (!req.schoolId) return res.status(409).json({ success: false, message: 'This account has not yet been assigned to a school.' });
  const school = await School.findById(req.schoolId);
  if (!school) return res.status(404).json({ success: false, message: 'School profile not found.' });
  for (const field of PROFILE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(req.body ?? {}, field)) continue;
    if (typeof req.body[field] !== 'string' || req.body[field].length > (field === 'name' ? 160 : 300)) {
      return res.status(400).json({ success: false, message: `Invalid school ${field}.` });
    }
    school[field] = req.body[field].trim();
  }
  await school.save();
  res.json({ success: true, data: school });
};

exports.uploadLogo = async (req, res) => {
  if (!req.schoolId) return res.status(409).json({ success: false, message: 'This account has not yet been assigned to a school.' });
  if (!req.file) return res.status(400).json({ success: false, message: 'Select a JPEG, PNG, or WebP logo up to 2 MB.' });
  const school = await School.findById(req.schoolId);
  if (!school) return res.status(404).json({ success: false, message: 'School profile not found.' });
  const result = await uploadBuffer(req.file.buffer, {
    folder: `schools/${school.schoolId}`,
    public_id: `logo-${crypto.randomBytes(8).toString('hex')}`,
    resource_type: 'image',
    allowed_formats: ['jpg', 'png', 'webp'],
  });
  school.logo = result.secure_url;
  await school.save();
  res.json({ success: true, data: { logo: school.logo } });
};

exports.getSettings = async (req, res) => {
  if (!req.schoolId) return res.status(409).json({ success: false, message: 'This account has not yet been assigned to a school.' });
  const settings = await SchoolSettings.findOne({ schoolId: req.schoolId });
  if (!settings) return res.status(404).json({ success: false, message: 'School settings were not initialized.' });
  res.json({ success: true, data: settings });
};

exports.updateSettings = async (req, res) => {
  if (!req.schoolId) return res.status(409).json({ success: false, message: 'This account has not yet been assigned to a school.' });
  const body = req.body ?? {};
  const update = {};
  if (Object.prototype.hasOwnProperty.call(body, 'academicYear')) {
    if (typeof body.academicYear !== 'string' || body.academicYear.length > 30) return res.status(400).json({ success: false, message: 'Invalid academic year.' });
    update.academicYear = body.academicYear.trim();
  }
  if (Object.prototype.hasOwnProperty.call(body, 'timezone')) {
    if (typeof body.timezone !== 'string' || body.timezone.length > 80) return res.status(400).json({ success: false, message: 'Invalid timezone.' });
    update.timezone = body.timezone.trim();
  }
  if (Object.prototype.hasOwnProperty.call(body, 'currency')) {
    if (typeof body.currency !== 'string' || !/^[A-Za-z]{3}$/.test(body.currency)) return res.status(400).json({ success: false, message: 'Currency must be a three-letter code.' });
    update.currency = body.currency.toUpperCase();
  }
  if (Object.prototype.hasOwnProperty.call(body, 'schoolTiming')) {
    const timing = body.schoolTiming;
    if (!timing || typeof timing.start !== 'string' || typeof timing.end !== 'string') {
      return res.status(400).json({ success: false, message: 'Provide school timing start and end values.' });
    }
    update.schoolTiming = { start: timing.start, end: timing.end };
  }
  if (Object.prototype.hasOwnProperty.call(body, 'theme')) {
    if (!body.theme || typeof body.theme !== 'object' || Array.isArray(body.theme)) return res.status(400).json({ success: false, message: 'Theme settings must be an object.' });
    update.theme = body.theme;
  }
  const settings = await SchoolSettings.findOneAndUpdate(
    { schoolId: req.schoolId },
    { $set: update, $setOnInsert: { schoolId: req.schoolId } },
    { new: true, upsert: true, runValidators: true },
  );
  res.json({ success: true, data: settings });
};
