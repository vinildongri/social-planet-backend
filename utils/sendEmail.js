import nodemailer from 'nodemailer';

/**
 * Escape basic HTML characters to keep email templates safe.
 */
const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * Check whether required SMTP environment variables are configured.
 */
export const isSmtpConfigured = () => {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
};

/**
 * Create a configured Nodemailer transporter or throw a clear 500 error.
 */
const createTransporter = () => {
  if (!isSmtpConfigured()) {
    const error = new Error(
      'SMTP is not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in your environment variables.'
    );
    error.statusCode = 500;
    throw error;
  }

  const port = Number(process.env.SMTP_PORT);
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

const buildOtpHtml = ({ heading, name, intro, otp, footer }) => `
  <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;">
    <h2 style="margin: 0 0 12px; color: #111827;">${escapeHtml(heading)}</h2>
    <p style="color: #374151; font-size: 14px;">Hi ${escapeHtml(name)},</p>
    <p style="color: #374151; font-size: 14px;">${escapeHtml(intro)}</p>
    <div style="margin: 20px 0; padding: 14px; background: #f3f4f6; border-radius: 6px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #111827;">
      ${escapeHtml(otp)}
    </div>
    <p style="color: #6b7280; font-size: 12px;">${footer}</p>
  </div>
`;

const getFromAddress = () =>
  process.env.SMTP_FROM || `SocialPlanet <${process.env.SMTP_USER}>`;

/**
 * Send a 6-digit email verification OTP for new signups.
 */
export const sendOtpEmail = async ({ to, name, otp }) => {
  const transporter = createTransporter();

  await transporter.sendMail({
    from: getFromAddress(),
    to,
    subject: 'Verify your SocialPlanet account',
    text: `Hi ${name},\n\nYour SocialPlanet verification OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not create an account, please ignore this email.`,
    html: buildOtpHtml({
      heading: 'Verify your SocialPlanet account',
      name,
      intro: 'Use the verification code below to activate your account:',
      otp,
      footer:
        'This code expires in <strong>10 minutes</strong>. If you did not request this, you can safely ignore this email.',
    }),
  });
};

/**
 * Send a 6-digit password reset OTP for forgot-password requests.
 */
export const sendPasswordResetOtpEmail = async ({ to, name, otp }) => {
  const transporter = createTransporter();

  await transporter.sendMail({
    from: getFromAddress(),
    to,
    subject: 'Reset your SocialPlanet password',
    text: `Hi ${name},\n\nYour SocialPlanet password reset OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.`,
    html: buildOtpHtml({
      heading: 'Reset your SocialPlanet password',
      name,
      intro: 'Use the code below to reset your password:',
      otp,
      footer:
        'This code expires in <strong>10 minutes</strong>. If you did not request a password reset, your account is still safe and you can ignore this email.',
    }),
  });
};
