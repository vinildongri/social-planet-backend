import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Post from '../models/Post.js';
import {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
} from '../config/cloudinary.js';
import {
  sendOtpEmail,
  sendPasswordResetOtpEmail,
} from '../utils/sendEmail.js';
import {
  validateName,
  validateUsername,
  validateEmail,
  validatePassword,
} from '../utils/validators.js';

const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const REFRESH_COOKIE_NAME = 'refreshToken';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const getRefreshSecret = () =>
  process.env.JWT_REFRESH_SECRET || `${process.env.JWT_SECRET}_refresh`;

const getRefreshCookieOptions = () => {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    // Cross-site Vercel <-> Render requires SameSite=None with Secure in production
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  };
};

const getClearRefreshCookieOptions = () => {
  const { maxAge: _unused, ...options } = getRefreshCookieOptions();
  return options;
};

/**
 * Generate a short-lived signed access JWT.
 */
const generateAccessToken = (userId) => {
  return jwt.sign({ id: userId, type: 'access' }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
  });
};

/**
 * Generate a signed refresh JWT with a unique jti so every rotation is distinct.
 */
const generateRefreshToken = (userId) => {
  return jwt.sign(
    { id: userId, type: 'refresh', jti: crypto.randomUUID() },
    getRefreshSecret(),
    {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    }
  );
};

/**
 * Generate a cryptographically secure 6-digit numeric OTP.
 */
const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

/**
 * Hash a secret value (OTP or refresh token) with SHA-256 before storing in MongoDB.
 */
const hashValue = (value) =>
  crypto.createHash('sha256').update(String(value)).digest('hex');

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
 * Issue a new access token + rotated HttpOnly refresh cookie and persist its hash.
 */
const issueAuthSession = async (user, res) => {
  const accessToken = generateAccessToken(user._id);
  const refreshToken = generateRefreshToken(user._id);

  user.refreshTokenHash = hashValue(refreshToken);
  await user.save();

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

  return accessToken;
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
    if (
      username !== undefined &&
      username !== null &&
      String(username).trim() !== ''
    ) {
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
      otp: hashValue(otp),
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
 * @desc    Verify signup OTP, activate account, and issue access JWT + refresh cookie
 * @route   POST /api/v1/auth/verify-otp
 * @access  Public
 */
export const verifyOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const normalizedOtp =
      otp !== undefined && otp !== null ? String(otp).trim() : '';
    if (!/^\d{6}$/.test(normalizedOtp)) {
      return res.status(400).json({ message: 'OTP must be a 6-digit number.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+otp +otpExpires +refreshTokenHash'
    );

    if (!user) {
      return res
        .status(404)
        .json({ message: 'No account found with this email.' });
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

    if (!hashesMatch(hashValue(normalizedOtp), user.otp)) {
      return res.status(400).json({ message: 'Invalid OTP.' });
    }

    user.isVerified = true;
    user.otp = null;
    user.otpExpires = null;

    const token = await issueAuthSession(user, res);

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
      return res
        .status(404)
        .json({ message: 'No account found with this email.' });
    }

    if (user.isVerified) {
      return res.status(400).json({
        message: 'Account is already verified. Please log in.',
      });
    }

    const otp = generateOtp();
    user.otp = hashValue(otp);
    user.otpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    await user.save();

    await sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
    });

    return res.status(200).json({
      message:
        'A new 6-digit OTP has been sent to your email. It expires in 10 minutes.',
      email: user.email,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Authenticate user and issue access JWT + rotating HttpOnly refresh cookie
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
      '+password +refreshTokenHash'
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
        message: 'Please verify your email with the OTP before logging in.',
        requiresVerification: true,
        email: user.email,
      });
    }

    const token = await issueAuthSession(user, res);

    return res.status(200).json({
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Rotate HttpOnly refresh token cookie and return a new access JWT
 * @route   POST /api/v1/auth/refresh
 * @access  Public (requires valid refreshToken cookie)
 */
export const refreshSession = async (req, res, next) => {
  try {
    const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];

    if (!incomingToken) {
      return res.status(401).json({
        message: 'Refresh token missing. Please log in again.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(incomingToken, getRefreshSecret());
    } catch {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        message: 'Invalid or expired refresh token. Please log in again.',
      });
    }

    if (decoded.type !== 'refresh' || !decoded.id) {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        message: 'Invalid refresh token.',
      });
    }

    const user = await User.findById(decoded.id).select('+refreshTokenHash');
    if (!user || !user.refreshTokenHash) {
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        message: 'Session expired. Please log in again.',
      });
    }

    // Reuse detection: if cookie doesn't match the latest stored hash, revoke session
    if (!hashesMatch(hashValue(incomingToken), user.refreshTokenHash)) {
      user.refreshTokenHash = null;
      await user.save();
      res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
      return res.status(401).json({
        message: 'Refresh token has been revoked. Please log in again.',
      });
    }

    const token = await issueAuthSession(user, res);

    return res.status(200).json({
      token,
      user: user.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Log out user, revoke stored refresh token hash, and clear cookie
 * @route   POST /api/v1/auth/logout
 * @access  Public
 */
export const logout = async (req, res, next) => {
  try {
    const incomingToken = req.cookies?.[REFRESH_COOKIE_NAME];

    if (incomingToken) {
      try {
        const decoded = jwt.verify(incomingToken, getRefreshSecret());
        if (decoded?.id) {
          await User.findByIdAndUpdate(decoded.id, {
            $set: { refreshTokenHash: null },
          });
        }
      } catch {
        // Ignore invalid/expired token on logout — still clear cookie below
      }
    }

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    return res.status(200).json({
      message: 'Logged out successfully.',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Send a 6-digit password reset OTP to the user's email
 * @route   POST /api/v1/auth/forgot-password
 * @access  Public
 */
export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;

    const emailError = validateEmail(email);
    if (emailError) {
      return res.status(400).json({ message: emailError });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });

    // Always return the same success message to avoid leaking account existence
    const genericResponse = {
      message:
        'If an account with that email exists, a 6-digit password reset OTP has been sent. It expires in 10 minutes.',
    };

    if (!user) {
      return res.status(200).json(genericResponse);
    }

    const otp = generateOtp();
    user.resetOtp = hashValue(otp);
    user.resetOtpExpires = new Date(Date.now() + OTP_EXPIRY_MS);
    await user.save();

    await sendPasswordResetOtpEmail({
      to: user.email,
      name: user.name,
      otp,
    });

    return res.status(200).json(genericResponse);
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Reset password using a valid 6-digit OTP and revoke active sessions
 * @route   POST /api/v1/auth/reset-password
 * @access  Public
 */
export const resetPassword = async (req, res, next) => {
  try {
    const { email, otp, newPassword } = req.body;

    const emailError = validateEmail(email);
    if (emailError) {
      return res.status(400).json({ message: emailError });
    }

    const normalizedOtp =
      otp !== undefined && otp !== null ? String(otp).trim() : '';
    if (!/^\d{6}$/.test(normalizedOtp)) {
      return res.status(400).json({ message: 'OTP must be a 6-digit number.' });
    }

    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+resetOtp +resetOtpExpires +refreshTokenHash'
    );

    if (
      !user ||
      !user.resetOtp ||
      !user.resetOtpExpires ||
      user.resetOtpExpires.getTime() < Date.now()
    ) {
      return res.status(400).json({
        message: 'Invalid or expired password reset OTP.',
      });
    }

    if (!hashesMatch(hashValue(normalizedOtp), user.resetOtp)) {
      return res.status(400).json({
        message: 'Invalid or expired password reset OTP.',
      });
    }

    user.password = newPassword;
    user.resetOtp = null;
    user.resetOtpExpires = null;
    // Revoke existing refresh session after password change
    user.refreshTokenHash = null;
    await user.save();

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    return res.status(200).json({
      message: 'Password reset successfully. Please log in with your new password.',
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Upload or replace the logged-in user's profile picture (syncs to posts)
 * @route   PUT /api/v1/auth/profile-pic
 * @access  Protected
 */
export const updateProfilePic = async (req, res, next) => {
  try {
    const files = req.files || {};
    const file =
      req.file || files.profilePic?.[0] || files.avatar?.[0] || files.image?.[0];

    let profilePicUrl =
      typeof req.body?.profilePicUrl === 'string'
        ? req.body.profilePicUrl.trim()
        : '';
    let profilePicPublicId = '';

    if (file && file.buffer) {
      if (isCloudinaryConfigured()) {
        const uploaded = await uploadBufferToCloudinary(
          file.buffer,
          'socialplanet/avatars',
          'image'
        );
        profilePicUrl = uploaded.url;
        profilePicPublicId = uploaded.publicId;
      } else {
        const base64Data = file.buffer.toString('base64');
        profilePicUrl = `data:${file.mimetype};base64,${base64Data}`;
      }
    }

    if (!profilePicUrl) {
      return res.status(400).json({
        message: 'Please provide a profile picture file or profilePicUrl.',
      });
    }

    const oldPublicId = req.user.profilePicPublicId;

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { profilePicUrl, profilePicPublicId } },
      { new: true }
    ).select('-password');

    // Sync avatar onto existing posts so feeds display it without extra joins
    await Post.updateMany(
      { authorId: req.user._id },
      { $set: { authorProfilePic: profilePicUrl } }
    );

    if (oldPublicId && oldPublicId !== profilePicPublicId) {
      await deleteFromCloudinary(oldPublicId, 'image');
    }

    return res.status(200).json({
      message: 'Profile picture updated successfully.',
      user: updatedUser.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Remove the logged-in user's profile picture (cleans up Cloudinary & posts)
 * @route   DELETE /api/v1/auth/profile-pic
 * @access  Protected
 */
export const deleteProfilePic = async (req, res, next) => {
  try {
    const oldPublicId = req.user.profilePicPublicId;

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { profilePicUrl: '', profilePicPublicId: '' } },
      { new: true }
    ).select('-password');

    await Post.updateMany(
      { authorId: req.user._id },
      { $set: { authorProfilePic: '' } }
    );

    if (oldPublicId) {
      await deleteFromCloudinary(oldPublicId, 'image');
    }

    return res.status(200).json({
      message: 'Profile picture removed successfully.',
      user: updatedUser.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Update logged-in user's profile (name, username, bio) & sync to posts
 * @route   PUT /api/v1/auth/profile
 * @access  Protected
 */
export const updateProfile = async (req, res, next) => {
  try {
    const { name, username, bio } = req.body;
    const updates = {};

    if (name !== undefined) {
      const nameError = validateName(name);
      if (nameError) {
        return res.status(400).json({ message: nameError });
      }
      updates.name = name.trim();
    }

    if (username !== undefined) {
      const usernameError = validateUsername(username);
      if (usernameError) {
        return res.status(400).json({ message: usernameError });
      }
      const normalizedUsername = username.trim().toLowerCase();
      if (normalizedUsername !== req.user.username) {
        const existing = await User.exists({
          username: normalizedUsername,
          _id: { $ne: req.user._id },
        });
        if (existing) {
          return res
            .status(409)
            .json({ message: 'This username is already taken.' });
        }
      }
      updates.username = normalizedUsername;
    }

    if (bio !== undefined) {
      if (typeof bio !== 'string') {
        return res.status(400).json({ message: 'Bio must be a string.' });
      }
      const trimmedBio = bio.trim();
      if (trimmedBio.length > 160) {
        return res
          .status(400)
          .json({ message: 'Bio cannot exceed 160 characters.' });
      }
      updates.bio = trimmedBio;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: 'Provide at least one field to update (name, username, or bio).',
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select('-password');

    // Keep denormalized authorName / authorUsername in sync on existing posts
    const postSync = {};
    if (updates.name) {
      postSync.authorName = updates.name;
    }
    if (updates.username) {
      postSync.authorUsername = updates.username;
    }
    if (Object.keys(postSync).length > 0) {
      await Post.updateMany({ authorId: req.user._id }, { $set: postSync });
    }

    return res.status(200).json({
      message: 'Profile updated successfully.',
      user: updatedUser.toJSON(),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc    Get a user's public profile by username (safe fields only + postsCount)
 * @route   GET /api/v1/auth/users/:username
 * @access  Public
 */
export const getPublicProfile = async (req, res, next) => {
  try {
    const username = (req.params.username || '').trim().toLowerCase();
    if (!username) {
      return res.status(400).json({ message: 'Username is required.' });
    }

    const user = await User.findOne({ username })
      .select('name username profilePicUrl bio createdAt')
      .lean();

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const postsCount = await Post.countDocuments({ authorUsername: username });

    return res.status(200).json({
      user: {
        ...user,
        postsCount,
      },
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
