const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const REQUEST_TIMEOUT_MS = 10000;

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
 * Check whether required Brevo HTTP API environment variables are configured.
 */
export const isBrevoConfigured = () => {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
};

// Keep legacy export name so any existing imports continue working unchanged
export const isSmtpConfigured = isBrevoConfigured;

/**
 * Parse a plain email address from EMAIL_FROM (supports either "a@b.com" or "Name <a@b.com>").
 */
const parseSenderEmail = () => {
  const raw = (process.env.EMAIL_FROM || '').trim();
  const angleMatch = raw.match(/<([^>]+)>/);
  return (angleMatch ? angleMatch[1] : raw).trim();
};

/**
 * Send a transactional email via Brevo's HTTP API using native fetch.
 * Works on Render's free tier where outbound SMTP ports are blocked.
 */
const sendViaBrevo = async ({ to, name, subject, textContent, htmlContent }) => {
  if (!isBrevoConfigured()) {
    const error = new Error(
      'Email service is not configured. Please set BREVO_API_KEY and EMAIL_FROM in your environment variables.'
    );
    error.statusCode = 500;
    throw error;
  }

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: 'SocialPlanet',
          email: parseSenderEmail(),
        },
        to: [{ email: to, name: name || to }],
        subject,
        textContent,
        htmlContent,
      }),
    });
  } catch (networkError) {
    console.error('Brevo Request Error:', networkError.name, networkError.message);
    const error = new Error(
      networkError.name === 'TimeoutError'
        ? 'Email service timed out. Please try again.'
        : `Failed to reach Brevo API: ${networkError.message}`
    );
    error.statusCode = 502;
    throw error;
  }

  if (!response.ok) {
    let detail = '';
    try {
      const data = await response.json();
      detail = data?.message || JSON.stringify(data);
    } catch {
      detail = await response.text().catch(() => '');
    }
    console.error('Brevo API Error:', response.status, detail);
    const error = new Error(
      `Failed to send email via Brevo (HTTP ${response.status})${detail ? `: ${detail}` : '.'}`
    );
    error.statusCode = 502;
    throw error;
  }

  return response.json().catch(() => ({}));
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

/**
 * Send a 6-digit email verification OTP for new signups.
 */
export const sendOtpEmail = async ({ to, name, otp }) => {
  await sendViaBrevo({
    to,
    name,
    subject: 'Verify your SocialPlanet account',
    textContent: `Hi ${name},\n\nYour SocialPlanet verification OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not create an account, please ignore this email.`,
    htmlContent: buildOtpHtml({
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
  await sendViaBrevo({
    to,
    name,
    subject: 'Reset your SocialPlanet password',
    textContent: `Hi ${name},\n\nYour SocialPlanet password reset OTP is: ${otp}\n\nThis code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.`,
    htmlContent: buildOtpHtml({
      heading: 'Reset your SocialPlanet password',
      name,
      intro: 'Use the code below to reset your password:',
      otp,
      footer:
        'This code expires in <strong>10 minutes</strong>. If you did not request a password reset, your account is still safe and you can ignore this email.',
    }),
  });
};
