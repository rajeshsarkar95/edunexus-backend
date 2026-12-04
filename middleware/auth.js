const jwt = require('jsonwebtoken');
const User = require('../models/User');
const School = require('../models/School');
const { runWithTenantContext, tenantEnforcementEnabled } = require('../utils/tenantContext');

exports.protect = async (req, res, next) => {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return res.status(401).json({ success: false, message: 'Not authorized. Please log in.' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Invalid or expired token.' });
  }

  const isSuperAdminToken = decoded.role === 'super_admin';
  if (tenantEnforcementEnabled() && !isSuperAdminToken && !decoded.schoolId) {
    return res.status(401).json({ success: false, message: 'This session is not associated with a school. Please sign in again.' });
  }

  const context = isSuperAdminToken
    ? { role: 'super_admin', bypassTenant: true }
    : { role: 'tenant', schoolId: decoded.schoolId };

  return runWithTenantContext(context, async () => {
    try {
      const filter = { _id: decoded.id };
      if (decoded.schoolId) filter.schoolId = decoded.schoolId;
      const user = await User.findOne(filter).select('-password');
      if (!user || user.role !== decoded.role) {
        return res.status(401).json({ success: false, message: 'User no longer exists or the session is no longer valid.' });
      }
      if (!user.isActive) return res.status(401).json({ success: false, message: 'Account is deactivated.' });

      if (user.role === 'super_admin') {
        if (user.schoolId) return res.status(403).json({ success: false, message: 'Super Admin accounts cannot be assigned to a school.' });
        req.schoolId = null;
      } else {
        if (!user.schoolId) {
          if (tenantEnforcementEnabled()) return res.status(403).json({ success: false, message: 'This account has not been assigned to a school.' });
          req.schoolId = null;
        } else {
          const school = await School.findById(user.schoolId).select('schoolId name status');
          if (!school || school.status !== 'active') {
            return res.status(403).json({ success: false, message: 'This school is inactive or suspended.' });
          }
          req.schoolId = user.schoolId;
          req.school = school;
        }
      }
      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  });
};

exports.authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({
      success: false,
      message: `Role '${req.user?.role ?? 'unknown'}' is not authorized to access this route.`,
    });
  }
  return next();
};

exports.adminOnly = [exports.protect, exports.authorize('admin')];
