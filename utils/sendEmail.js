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

const getSmtpUser = () => process.env.SMTP_USER || process.env.SMTP_EMAIL || '';
const getSmtpPass = () =>
  process.env.SMTP_PASS || process.env.SMTP_PASSWORD || '';

/**
 * Check whether required SMTP environment variables are configured.
 */
export const isSmtpConfigured = () => {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      getSmtpUser() &&
      getSmtpPass()
  );
};

/**
 * Resolve sender address, avoiding placeholder domains like "yourdomain.com".
 */
const getFromAddress = () => {
  const user = getSmtpUser();
  if (process.env.SMTP_FROM_EMAIL) {
    const name = process.env.SMTP_FROM_NAME || 'SocialPlanet';
    return `"${name}" <${process.env.SMTP_FROM_EMAIL}>`;
  }
  const from = (process.env.SMTP_FROM || '').trim();
  if (from && !from.includes('yourdomain.com')) {
    return from;
  }
  return `"SocialPlanet" <${user}>`;
};

/**
 * Create a configured Nodemailer transporter with IPv4 forcing and timeouts
 * so it never hangs indefinitely if the network drops IPv6 or blocks SMTP.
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
    secure: port === 465, // false for 587 (STARTTLS), true for 465 (SSL)
    requireTLS: port === 587,
    family: 4, // Force IPv4 so Linux/Node 26 doesn't hang on unreachable IPv6
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: getSmtpUser(),
      pass: getSmtpPass(),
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

const sendMailWithHandling = async (mailOptions) => {
  const transporter = createTransporter();
  try {
    await transporter.sendMail(mailOptions);
  } catch (error) {
    console.error('Mail Error:', error.code || error.name, error.message);
    const wrapped = new Error(
      `Failed to send email (${error.code || 'SMTP_ERROR'}): ${error.message}`
    );
    wrapped.statusCode = 502;
    throw wrapped;
  }
};

/**
 * Send a 6-digit email verification OTP for new signups.
 */
export const sendOtpEmail = async ({ to, name, otp }) => {
  await sendMailWithHandling({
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
  await sendMailWithHandling({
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
