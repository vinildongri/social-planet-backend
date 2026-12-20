import express from 'express';
import {
  signup,
  verifyOtp,
  resendOtp,
  login,
  refreshSession,
  logout,
  forgotPassword,
  resetPassword,
  updateProfile,
  getPublicProfile,
  updateProfilePic,
  deleteProfilePic,
  getMe,
} from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';
import { authLimiter, otpEmailLimiter } from '../middleware/rateLimiter.js';
import { uploadProfilePic } from '../middleware/upload.js';

const router = express.Router();

router.post('/signup', authLimiter, signup);
router.post('/verify-otp', authLimiter, verifyOtp);
router.post('/resend-otp', authLimiter, otpEmailLimiter, resendOtp);
router.post('/login', authLimiter, login);
router.post('/refresh', refreshSession);
router.post('/logout', logout);
router.post('/forgot-password', authLimiter, otpEmailLimiter, forgotPassword);
router.post('/reset-password', authLimiter, resetPassword);
router.put('/profile', protect, updateProfile);
router.put('/profile-pic', protect, uploadProfilePic, updateProfilePic);
router.delete('/profile-pic', protect, deleteProfilePic);
router.get('/users/:username', getPublicProfile);
router.get('/me', protect, getMe);

export default router;
