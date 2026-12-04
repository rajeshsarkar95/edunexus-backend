const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const ctrl = require('../controllers/schoolController');
const schoolManagement = require('../controllers/superAdminController');
const schoolLogoUpload = require('../middleware/schoolLogoUpload');

const router = express.Router();
router.use(protect);
router.get('/profile', authorize('admin', 'teacher'), ctrl.getProfile);
router.put('/profile', authorize('admin'), ctrl.updateProfile);
router.post('/logo', authorize('admin'), schoolLogoUpload, ctrl.uploadLogo);
router.get('/settings', authorize('admin', 'teacher'), ctrl.getSettings);
router.put('/settings', authorize('admin'), ctrl.updateSettings);

router.get('/schools', authorize('super_admin'), schoolManagement.listSchools);
router.post('/schools', authorize('super_admin'), schoolManagement.createSchool);
router.get('/schools/:id', authorize('super_admin'), schoolManagement.getSchool);
router.put('/schools/:id', authorize('super_admin'), schoolManagement.updateSchool);
router.delete('/schools/:id', authorize('super_admin'), schoolManagement.deleteSchool);

module.exports = router;
