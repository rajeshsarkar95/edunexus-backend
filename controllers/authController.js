const User    = require('../models/User');
const Teacher = require('../models/Teacher');
const School = require('../models/School');
const { runWithTenantContext, tenantEnforcementEnabled } = require('../utils/tenantContext');

const sendToken = async (user,statusCode,res) =>{
  const token = user.generateToken();
  const school = user.schoolId ? await School.findById(user.schoolId).select('schoolId name') : null;
  res.status(statusCode).json({
    success: true,
    token,
    user: {
      id:user._id,
      name:user.name,
      email:user.email,
      role:user.role,
      avatar:user.avatar,
      schoolId:school?._id,
      schoolCode:school?.schoolId,
      schoolName:school?.name,
    },
  });
};

exports.register = async (req,res)=>{
  const { name,email,password,role,phone } = req.body;
  if (!name || !email || !password || !['admin','teacher'].includes(role || 'teacher')) {
    return res.status(400).json({ success:false,message:'Provide a name, valid email, password, and school role.' });
  }
  const user = await User.create({
    name,
    email,
    password,
    role:role || 'teacher',
    phone,
    ...(req.user?.schoolId ? { schoolId:req.user.schoolId } : {}),
  });
  return sendToken(user,201,res);
};
exports.superAdminLogin = async (req,res)=>{
  const { email,password } = req.body ?? {};
  if (!email || !password) return res.status(400).json({ success:false,message:'Please provide your Super Admin email and password.' });
  return runWithTenantContext({ role:'super_admin', bypassTenant:true }, async () => {
    const user = await User.findOne({ email:email.trim().toLowerCase(), role:'super_admin' }).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success:false,message:'Invalid Super Admin email or password.' });
    }
    if (!user.isActive) return res.status(401).json({ success:false,message:'Your account has been deactivated.' });
    user.lastLogin = new Date();
    await user.save({ validateBeforeSave:false });
    return sendToken(user,200,res);
  });
};

exports.login = async (req,res)=>{
  const {email,password} = req.body ?? {};
  const requestedRole = req.body?.role === 'super_admin' ? 'super_admin' : ['admin','teacher'].includes(req.body?.role) ? req.body.role : null;
  if (!email || !password){
    return res.status(400).json({success:false,message:'Please provide email and password.'});
  }
  if (!requestedRole) return res.status(400).json({ success:false,message:'Select an account type.' });

  if (requestedRole === 'super_admin') return res.status(400).json({ success:false,message:'Use the separate Super Admin sign-in endpoint.' });

  const schoolCode = typeof req.body?.schoolId === 'string' ? req.body.schoolId.trim().toUpperCase() : '';
  if (tenantEnforcementEnabled() && !schoolCode) {
    return res.status(400).json({ success:false,message:'Enter your School ID to sign in.' });
  }
  const school = schoolCode ? await School.findOne({ schoolId:schoolCode,status:'active' }) : null;
  if (schoolCode && !school) return res.status(401).json({ success:false,message:'School ID is invalid, inactive, or suspended.' });

  const tenantContext = school ? { role:'tenant', schoolId:school._id } : { role:'legacy' };
  return runWithTenantContext(tenantContext, async () => {
    const filter = { email:email.trim().toLowerCase(), role:requestedRole };
    if (school) filter.schoolId = school._id;
    const user = await User.findOne(filter).select('+password');
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ success:false,message:'Invalid email, password, or School ID.' });
    }
    if (!user.isActive) return res.status(401).json({ success:false,message:'Your account has been deactivated.' });
    user.lastLogin = new Date();
    await user.save({ validateBeforeSave:false });
    return sendToken(user,200,res);
  });
};
exports.getMe = async (req,res)=>{
  const user = await User.findById(req.user.id).populate('teacherProfile');
  res.json({success:true,data:user,school:req.school ?? null});
};

exports.changePassword = async (req,res)=>{
  const {currentPassword,newPassword} = req.body;
  const user = await User.findById(req.user.id).select('+password');
  if (!(await user.comparePassword(currentPassword))){
    return res.status(400).json({success:false,message:'Current password is incorrect.'});
  }
  user.password = newPassword;
  user.passwordChangedAt = new Date();
  await user.save();
  return sendToken(user,200,res);
};

exports.getAllUsers = async (req,res) =>{
  const users = await User.find().select('-password').sort('-createdAt');
  res.json({ success:true,count:users.length,data:users});
};

exports.toggleUserStatus = async (req,res)=>{
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json({success:false,message:'User not found.'});
  user.isActive = !user.isActive;
  await user.save({validateBeforeSave:false});
  res.json({ success: true, message: `User ${user.isActive ? 'activated':'deactivated'}.`,data:user});
};
