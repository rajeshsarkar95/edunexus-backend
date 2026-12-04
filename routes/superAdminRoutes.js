const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/superAdminController');
const schoolLogoUpload = require('../middleware/schoolLogoUpload');

const router = express.Router();
router.use(protect, authorize('super_admin'));
router.get('/dashboard', ctrl.dashboard);
router.get('/schools', ctrl.listSchools);
router.post('/schools', ctrl.createSchool);
router.get('/schools/:id/administrators', ctrl.listAdministrators);
router.get('/schools/:id', ctrl.getSchool);
router.put('/schools/:id', ctrl.updateSchool);
router.post('/schools/:id/logo', schoolLogoUpload, ctrl.uploadSchoolLogo);
router.patch('/schools/:id/status', ctrl.updateStatus);
router.delete('/schools/:id', ctrl.deleteSchool);

module.exports = router;
