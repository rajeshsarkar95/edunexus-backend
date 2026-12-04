const { tenantEnforcementEnabled } = require('../utils/tenantContext');

module.exports = function tenantUploadGuard(req, res, next) {
  if (!tenantEnforcementEnabled()) return next();
  return res.status(403).json({
    success: false,
    message: 'Public file access is disabled when tenant isolation is enabled.',
  });
};
