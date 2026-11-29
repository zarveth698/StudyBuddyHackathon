export interface PasswordStrengthResult {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  score: number;
  label: 'Weak' | 'Fair' | 'Good' | 'Strong';
  valid: boolean;
  error?: string;
}

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export function validateFullName(fullName: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = fullName.trim().replace(/\s+/g, ' ');
  if (!normalized) {
    return { valid: false, normalized, error: 'Full name is required.' };
  }
  if (normalized.length < 2) {
    return { valid: false, normalized, error: 'Full name must be at least 2 characters.' };
  }
  if (normalized.length > 120) {
    return { valid: false, normalized, error: 'Full name must be 120 characters or fewer.' };
  }
  return { valid: true, normalized };
}

export function validateEmail(email: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized, error: 'Email address is required.' };
  }
  if (normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return { valid: false, normalized, error: 'Please enter a valid email address.' };
  }
  return { valid: true, normalized };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);

  const checks = [minLength, hasUpper, hasLower, hasNumber, hasSpecial];
  const score = checks.filter(Boolean).length;
  const valid = minLength && hasUpper && hasLower && hasNumber && hasSpecial && password.length <= 128;

  let label: PasswordStrengthResult['label'] = 'Weak';
  if (score >= 5) label = 'Strong';
  else if (score >= 4) label = 'Good';
  else if (score >= 3) label = 'Fair';

  let error: string | undefined;
  if (!password) {
    error = 'Password is required.';
  } else if (password.length > 128) {
    error = 'Password must be 128 characters or fewer.';
  } else if (!valid) {
    error =
      'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.';
  }

  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    score,
    label,
    valid,
    error,
  };
}

export function validateSignupForm(input: {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}): {
  valid: boolean;
  error?: string;
  normalizedFullName: string;
  normalizedEmail: string;
} {
  const nameCheck = validateFullName(input.fullName);
  if (!nameCheck.valid) {
    return {
      valid: false,
      error: nameCheck.error,
      normalizedFullName: nameCheck.normalized,
      normalizedEmail: input.email.trim().toLowerCase(),
    };
  }

  const emailCheck = validateEmail(input.email);
  if (!emailCheck.valid) {
    return {
      valid: false,
      error: emailCheck.error,
      normalizedFullName: nameCheck.normalized,
      normalizedEmail: emailCheck.normalized,
    };
  }

  const passwordCheck = evaluatePasswordStrength(input.password);
  if (!passwordCheck.valid) {
    return {
      valid: false,
      error: passwordCheck.error,
      normalizedFullName: nameCheck.normalized,
      normalizedEmail: emailCheck.normalized,
    };
  }

  if (!input.confirmPassword) {
    return {
      valid: false,
      error: 'Please confirm your password.',
      normalizedFullName: nameCheck.normalized,
      normalizedEmail: emailCheck.normalized,
    };
  }

  if (input.password !== input.confirmPassword) {
    return {
      valid: false,
      error: 'Passwords do not match.',
      normalizedFullName: nameCheck.normalized,
      normalizedEmail: emailCheck.normalized,
    };
  }

  return {
    valid: true,
    normalizedFullName: nameCheck.normalized,
    normalizedEmail: emailCheck.normalized,
  };
}

export function validateLoginForm(input: { email: string; password: string }): {
  valid: boolean;
  error?: string;
  normalizedEmail: string;
} {
  const emailCheck = validateEmail(input.email);
  if (!emailCheck.valid) {
    return {
      valid: false,
      error: emailCheck.error,
      normalizedEmail: emailCheck.normalized,
    };
  }

  if (!input.password) {
    return {
      valid: false,
      error: 'Password is required.',
      normalizedEmail: emailCheck.normalized,
    };
  }

  return {
    valid: true,
    normalizedEmail: emailCheck.normalized,
  };
}

export function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const message = error instanceof Error ? error.message : String(error ?? '');
  const combined = `${code} ${message}`.toLowerCase();

  if (combined.includes('email-already-in-use') || combined.includes('email_exists')) {
    return 'An account with this email address already exists. Please log in or reset your password.';
  }
  if (
    combined.includes('invalid-credential') ||
    combined.includes('wrong-password') ||
    combined.includes('user-not-found') ||
    combined.includes('invalid_login_credentials')
  ) {
    return 'Incorrect email or password. Please verify your credentials and try again.';
  }
  if (combined.includes('invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (combined.includes('weak-password')) {
    return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, a number, and a special character.';
  }
  if (combined.includes('too-many-requests')) {
    return 'Too many attempts. Please wait a few minutes before trying again or reset your password.';
  }
  if (combined.includes('operation-not-allowed') || combined.includes('password_login_disabled')) {
    return 'Email/Password authentication is not enabled right now. Please try again later or contact support.';
  }
  if (combined.includes('user-disabled')) {
    return 'This account has been disabled. Please contact support.';
  }
  if (combined.includes('network-request-failed')) {
    return 'Network error while signing in. Please check your internet connection and try again.';
  }
  if (combined.includes('missing-password')) {
    return 'Please enter your password.';
  }
  return 'Unable to complete authentication right now. Please try again.';
}

export function sanitizeUserFacingError(
  rawMessage?: string | null,
  fallback = 'Something went wrong while loading your study workspace. Please refresh and try again.'
): string {
  const msg = (rawMessage ?? '').trim();
  if (!msg) return fallback;

  if (
    msg.startsWith('{') &&
    (msg.includes('"operationType"') || msg.includes('"authInfo"') || msg.includes('"providerInfo"'))
  ) {
    return 'Unable to sync your study data right now. Please refresh or try again in a moment.';
  }

  const lower = msg.toLowerCase();
  if (
    lower.includes('firebase') ||
    lower.includes('firestore') ||
    lower.includes('gemini_api_key') ||
    lower.includes('api_key') ||
    lower.includes('settings > secrets') ||
    lower.includes('permission_denied') ||
    lower.includes('missing or insufficient permissions')
  ) {
    return fallback;
  }

  return msg;
}
