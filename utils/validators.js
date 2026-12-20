// Common test and disposable email domains blocked in production
const BLOCKED_EMAIL_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'localhost',
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'fakeinbox.com',
  'throwawaymail.com',
  'sharklasers.com',
  'getnada.com',
  'dispostable.com',
]);

// 2–50 chars, starts with letter; allows letters, spaces, apostrophes, hyphens, and dots
const NAME_REGEX = /^[A-Za-z][A-Za-z\s'.-]{1,49}$/;

// 3–30 chars, lowercase letters/digits/dots/underscores; no leading/trailing or consecutive dots/underscores
const USERNAME_REGEX = /^(?![._])(?!.*[._]{2})[a-z0-9._]{3,30}(?<![._])$/;

// Strict email format requiring a valid domain and 2+ char TLD
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

// At least 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special character
const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s]).{8,}$/;

export const validateName = (name) => {
  if (typeof name !== 'string' || !name.trim()) {
    return 'Name is required.';
  }
  const trimmed = name.trim();
  if (!NAME_REGEX.test(trimmed)) {
    return 'Name must be 2-50 characters and contain only letters, spaces, apostrophes, hyphens, or dots.';
  }
  return null;
};

export const validateUsername = (username) => {
  if (typeof username !== 'string' || !username.trim()) {
    return 'Username cannot be empty.';
  }
  const normalized = username.trim().toLowerCase();
  if (!USERNAME_REGEX.test(normalized)) {
    return 'Username must be 3-30 characters (lowercase letters, numbers, dots, underscores) without leading, trailing, or consecutive dots/underscores.';
  }
  return null;
};

export const validateEmail = (email) => {
  if (typeof email !== 'string' || !email.trim()) {
    return 'Email is required.';
  }
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalized)) {
    return 'Please provide a valid email address.';
  }
  const domain = normalized.split('@')[1];
  if (BLOCKED_EMAIL_DOMAINS.has(domain)) {
    return `Disposable or test email domain (${domain}) is not allowed. Please use a real email address.`;
  }
  return null;
};

export const validatePassword = (password) => {
  if (typeof password !== 'string' || !password) {
    return 'Password is required.';
  }
  if (!STRONG_PASSWORD_REGEX.test(password)) {
    return 'Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a special character.';
  }
  return null;
};

export const USERNAME_PATTERN = USERNAME_REGEX;
export const EMAIL_PATTERN = EMAIL_REGEX;
