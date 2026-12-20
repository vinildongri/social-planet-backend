import nodemailer from 'nodemailer';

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
 * Send a 6-digit email verification OTP using Nodemailer.
 *
 * @param {Object} params
 * @param {string} params.to - Recipient email address.
 * @param {string} params.name - Recipient display name.
 * @param {string} params.otp - Plain 6-digit OTP code.
 */
export const sendOtpEmail = async ({ to, name, otp }) => {
  if (!isSmtpConfigured()) {
    const error = new Error(
      'SMTP is not configured. Please set SMTP_HOST, SMTP_PORT, SMTP_USER, and SMTP_PASS in your environment variables.'
    );
    error.statusCode = 500;
    throw error;
  }

  const port = Number(process.env.SMTP_PORT);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const fromAddress =
    process.env.SMTP_FROM || `SocialPlanet <${process.env.SMTP_USER}>`;

  await transporter.sendMail({
    from: fromAddress,
    to,
    subject: 'Verify your SocialPlanet account',
    text: `Hi ${name},\n\nYour SocialPlanet verification OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not create an account, please ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 8px;">
        <h2 style="margin: 0 0 12px; color: #111827;">Verify your SocialPlanet account</h2>
        <p style="color: #374151; font-size: 14px;">Hi ${name},</p>
        <p style="color: #374151; font-size: 14px;">Use the verification code below to activate your account:</p>
        <div style="margin: 20px 0; padding: 14px; background: #f3f4f6; border-radius: 6px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #111827;">
          ${otp}
        </div>
        <p style="color: #6b7280; font-size: 12px;">This code expires in <strong>10 minutes</strong>. If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });
};
