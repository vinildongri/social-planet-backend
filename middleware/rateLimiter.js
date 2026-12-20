import { rateLimit } from 'express-rate-limit';

/**
 * General API rate limiter to prevent abuse across all /api routes.
 */
export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message: 'Too many requests from this IP. Please try again after 15 minutes.',
  },
});

/**
 * Stricter rate limiter for authentication endpoints (brute-force protection).
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message:
      'Too many authentication attempts from this IP. Please try again after 15 minutes.',
  },
});

/**
 * Tight rate limiter for endpoints that dispatch OTP emails (prevents inbox spam).
 */
export const otpEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    message:
      'Too many OTP email requests. Please wait 15 minutes before trying again.',
  },
});
