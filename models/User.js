import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { EMAIL_PATTERN, USERNAME_PATTERN } from '../utils/validators.js';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters long'],
      maxlength: [50, 'Name cannot exceed 50 characters'],
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [
        USERNAME_PATTERN,
        'Username must be 3-30 characters (lowercase letters, numbers, dots, underscores)',
      ],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_PATTERN, 'Please provide a valid email address'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters long'],
      select: false,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    profilePicUrl: {
      type: String,
      default: '',
      trim: true,
    },
    // Cloudinary public_id stored for cleanup when replacing/removing avatar
    profilePicPublicId: {
      type: String,
      default: '',
      trim: true,
    },
    bio: {
      type: String,
      default: '',
      trim: true,
      maxlength: [160, 'Bio cannot exceed 160 characters'],
    },
    // Stored hashed (SHA-256) directly inside User to keep strictly 2 collections
    otp: {
      type: String,
      default: null,
      select: false,
    },
    otpExpires: {
      type: Date,
      default: null,
      select: false,
    },
    // Dedicated password-reset OTP (separate from signup OTP)
    resetOtp: {
      type: String,
      default: null,
      select: false,
    },
    resetOtpExpires: {
      type: Date,
      default: null,
      select: false,
    },
    // SHA-256 hash of the active refresh token (rotated on refresh, cleared on logout)
    refreshTokenHash: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    collection: 'users',
    timestamps: true,
  }
);

// Hash password before saving when it is newly created or modified
userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) {
    return next();
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  return next();
});

// Compare candidate plain-text password with stored bcrypt hash
userSchema.methods.comparePassword = async function comparePassword(
  candidatePassword
) {
  return bcrypt.compare(candidatePassword, this.password);
};

// Ensure sensitive fields are never exposed when converting to JSON
userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.otp;
    delete ret.otpExpires;
    delete ret.resetOtp;
    delete ret.resetOtpExpires;
    delete ret.refreshTokenHash;
    return ret;
  },
});

const User = mongoose.model('User', userSchema);

export default User;
