import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { sendOtpEmail } from '../utils/sendEmail.js';
import {
  validateName,
  validateUsername,
  validateEmail,
  validatePassword,
} from '../utils/validators.js';

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Generate a signed JWT for the given user ID.
 */
const generateToken = (userId) => {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
};

/**
 * Generate a cryptographically secure 6-digit numeric OTP.
 */
const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

/**
 * Hash an OTP using SHA-256 before storing it in MongoDB.
 */
const hashOtp = (otp) =>
  crypto.createHash('sha256').update(String(otp)).digest('hex');

/**
 * Timing-safe comparison of two hex hash strings.
 */
const hashesMatch = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
};

/**
 * Sanitize and generate a unique lowercase username from an email address
 * that always satisfies the strict username format (3–30 chars).
 */
const generateUniqueUsername = async (email) => {
  const emailPrefix = email.split('@')[0] || 'user';
  let baseUsername = emailPrefix
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .replace(/[._]{2,}/g, '.')
    .replace(/^[._]+|[._]+$/g, '');

  if (baseUsername.length < 3) {
    baseUsername = `${baseUsername || 'user'}user`.slice(0, 24);
  }
  baseUsername = baseUsername.slice(0, 24).replace(/[._]+$/, '') || 'user';

  let candidate = baseUsername;
  let counter = 1;

  while (await User.exists({ username: candidate })) {
    const suffix = String(counter);
    candidate = `${baseUsername.slice(0, 30 - suffix.length)}${suffix}`;
    counter += 1;
  }

  return candidate;
};

/**
 * @desc    Register a new user and send a 6-digit verification OTP to their email
 * @route   POST /api/v1/auth/signup
 * @access  Public
 */
export const signup = async (req, res, next) => {
  let createdUserId = null;

  try {
    const { name, username, email, password } = req.body;

    // Strict production validation
    const nameError = validateName(name);
    if (nameError) {
      return res.status(400).json({ message: nameError });
    }

    const emailError = validateEmail(email);
    if (emailError) {
      return res.status(400).json({ message: emailError });
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const existingEmail = await User.findOne({ email: normalizedEmail });
    if (existingEmail) {
      const msg = existingEmail.isVerified
        ? 'An account with this email already exists.'
        : 'An account with this email already exists but is not verified. Please verify using the OTP or request a new one.';
      return res.status(409).json({ message: msg });
    }

    // Use provided username (strictly validated) or auto-generate a unique one from email
    let finalUsername;
    if (username !== undefined && username !== null && String(username).trim() !== '') {
      const usernameError = validateUsername(username);
      if (usernameError) {
        return res.status(400).json({ message: usernameError });
      }
      finalUsername = String(username).trim().toLowerCase();

      const existingUsername = await User.findOne({ username: finalUsername });
      if (existingUsername) {
        return res.status(409).json({
          message: 'This username is already taken.',
        });
      }
    } else {
      finalUsername = await generateUniqueUsername(normalizedEmail);
    }

    const otp = generateOtp();
    const otpExpires = new Date(Date.now() + OTP_EXPIRY_MS);

    const user = await User.create({
      name: name.trim(),
      username: finalUsername,
      email: normalizedEmail,
      password,
      isVerified: false,
      otp: hashOtp(otp),
      otpExpires,
    });
    createdUserId = user._id;

    await sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
    });

    return res.status(201).json({
      message:
        'Account created. A 6-digit verification OTP has been sent to your email. It expires in 10 minutes.',
      email: user.email,
      user: user.toJSON(),
    });
  } catch (error) {
    // Roll back the unverified user if sending the OTP email failed
    if (createdUserId) {
      await User.findByIdAndDelete(createdUserId).catch(() => {});
    }
    return next(error);
  }
};

/**
 * @desc    Verify signup OTP, activate account, and return JWT + user
 * @route   POST /api/v1/auth/verify-otp
 * @access  Public
 */
export const verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const normalizedOtp = otp !== undefined && otp !== null ? String(otp).trim() : '';
    if (!/^\d{6}$/.test(normalizedOtp)) {
      return res.status(400).json({ message: 'OTP must be a 6-digit number.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+otp +otpExpires'
    );

    if (!user) {
      return res.status(404).json({ message: 'No account found with this email.' });
    }

    if (user.isVerified) {
      return res.status(400).json({
        message: 'Account is already verified. Please log in.',
      });
    }

    if (!user.otp || !user.otpExpires || user.otpExpires.getTime() < Date.now()) {
      return res.status(400).json({
        message: 'OTP has expired. Please request a new OTP.',
      });
    }

    if (!hashesMatch(hashOtp(normalizedOtp), user.otp)) {
      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    user.isVerified = true;
    user.otp = null;
    user.otpExpires = null;
    await user.save();

    const token = generateToken(user._id);

    return res.status(200).json({
      message: 'Email verified successfully.',
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Resend a fresh 6-digit verification OTP to an unverified user's email
 * @route   POST /api/v1/auth/resend-otp
 * @access  Public
 */
export const resendOtp = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(404).json({ message: 'No account found with this email.' });
    }

    if (user.isVerified) {
      return res.status(400).json({
        message: 'Account is already verified. Please log in.',
      });
    }

    const otp = generateOtp();
    user.otp = hashOtp(otp);
    user.otpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    await user.save();

    await sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
    });

    return res.status(200).json({
      message: 'A new 6-digit OTP has been sent to your email. It expires in 10 minutes.',
      email: user.email,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Authenticate user and return JWT (requires verified email)
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || typeof email !== 'string' || !email.trim() || !password) {
      return res.status(400).json({
        message: 'Email and password are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+password'
    );

    if (!user) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        message: 'Invalid email or password.',
      });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        message:
          'Please verify your email with the OTP before logging in.',
        requiresVerification: true,
        email: user.email,
      });
    }

    const token = generateToken(user._id);

    return res.status(200).json({
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Get the currently logged-in user's profile
 * @route   GET /api/v1/auth/me
 * @access  Protected
 */
export const getMe = async (req, res) => {
  return res.status(200).json({
    user: req.user,
  });
};
