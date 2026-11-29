import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluatePasswordStrength,
  mapFirebaseAuthError,
  sanitizeUserFacingError,
  validateEmail,
  validateFullName,
  validateLoginForm,
  validateSignupForm,
} from '../src/services/authValidation.ts';

test('validateFullName enforces trimmed non-empty names between 2 and 120 chars', () => {
  assert.equal(validateFullName('').valid, false);
  assert.equal(validateFullName('A').valid, false);
  const ok = validateFullName('  Alex   Rivera  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'Alex Rivera');
});

test('validateEmail validates email format and normalizes casing', () => {
  assert.equal(validateEmail('').valid, false);
  assert.equal(validateEmail('invalid-email').valid, false);
  assert.equal(validateEmail('user@domain').valid, false);

  const ok = validateEmail('  Student.Name@University.EDU  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'student.name@university.edu');
});

test('evaluatePasswordStrength enforces strong password rules', () => {
  const weak = evaluatePasswordStrength('abc123');
  assert.equal(weak.valid, false);
  assert.equal(weak.minLength, false);

  const missingSpecial = evaluatePasswordStrength('StudyBuddy2026');
  assert.equal(missingSpecial.valid, false);
  assert.equal(missingSpecial.hasSpecial, false);

  const strong = evaluatePasswordStrength('StudyBuddy!2026');
  assert.equal(strong.valid, true);
  assert.equal(strong.score, 5);
  assert.equal(strong.label, 'Strong');
});

test('validateSignupForm catches mismatched passwords and accepts valid registrations', () => {
  const mismatch = validateSignupForm({
    fullName: 'Alex Rivera',
    email: 'alex@university.edu',
    password: 'StudyBuddy!2026',
    confirmPassword: 'Different!2026',
  });
  assert.equal(mismatch.valid, false);
  assert.match(mismatch.error || '', /do not match/i);

  const valid = validateSignupForm({
    fullName: 'Alex Rivera',
    email: 'Alex@University.edu',
    password: 'StudyBuddy!2026',
    confirmPassword: 'StudyBuddy!2026',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedFullName, 'Alex Rivera');
  assert.equal(valid.normalizedEmail, 'alex@university.edu');
});

test('validateLoginForm rejects invalid email or empty password', () => {
  assert.equal(validateLoginForm({ email: 'bad', password: 'secret' }).valid, false);
  assert.equal(validateLoginForm({ email: 'alex@university.edu', password: '' }).valid, false);
  assert.equal(validateLoginForm({ email: 'alex@university.edu', password: 'StudyBuddy!2026' }).valid, true);
});

test('mapFirebaseAuthError returns clear human messages without exposing internal console instructions', () => {
  const dup = mapFirebaseAuthError({ code: 'auth/email-already-in-use' });
  assert.match(dup, /already exists/i);

  const badCreds = mapFirebaseAuthError({ code: 'auth/invalid-credential' });
  assert.match(badCreds, /incorrect email or password/i);

  const wrongPw = mapFirebaseAuthError({ code: 'auth/wrong-password' });
  assert.match(wrongPw, /incorrect email or password/i);

  const disabled = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.match(disabled, /email\/password authentication is not enabled/i);
  assert.doesNotMatch(disabled, /firebase console/i);

  const restDisabled = mapFirebaseAuthError(new Error('PASSWORD_LOGIN_DISABLED'));
  assert.match(restDisabled, /email\/password authentication is not enabled/i);
});

test('sanitizeUserFacingError hides internal JSON error payloads and backend config details', () => {
  const rawFirestoreJson = JSON.stringify({
    error: 'Missing or insufficient permissions.',
    operationType: 'list',
    path: 'users/uid_123/documents',
    authInfo: { userId: 'uid_123', email: 'student@university.edu' },
  });
  const sanitizedJson = sanitizeUserFacingError(rawFirestoreJson);
  assert.doesNotMatch(sanitizedJson, /operationType|uid_123|users\//i);

  const secretError = sanitizeUserFacingError('Check Settings > Secrets for GEMINI_API_KEY.');
  assert.doesNotMatch(secretError, /secrets|gemini_api_key/i);

  const normalMsg = sanitizeUserFacingError('Please enter a valid email address.');
  assert.equal(normalMsg, 'Please enter a valid email address.');
});
