const express = require('express');
const router  = express.Router();

const {register,login,superAdminLogin,getMe,changePassword,getAllUsers,toggleUserStatus} = require('../controllers/authController');

const {protect,authorize} = require('../middleware/auth');
router.post('/register',protect,authorize('admin'),register);
router.post('/login',login);
router.post('/super-admin/login',superAdminLogin);
router.get('/me',protect,getMe);
router.put('/change-password',protect,changePassword);
router.get('/users',protect,authorize('admin'),getAllUsers);
router.put('/users/:id/toggle',protect,authorize('admin'),toggleUserStatus);

module.exports = router;
