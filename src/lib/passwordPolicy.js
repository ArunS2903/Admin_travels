/**
 * Mirror of backend/src/utils/adminPasswordPolicy.js.
 *
 * The backend is the authority; this copy exists only so the checklist can
 * update as the operator types, without a round trip per keystroke. The two
 * files must agree - change both, or the UI will tick a box the API rejects.
 *
 * `required` rules block sign-up: 8+ characters and one special character.
 * `strength` rules only move the meter.
 */

const SPECIAL_CHARACTERS = /[!@#$%^&*()\-_=+[\]{};:'",.<>/?\|`~]/;

export const REQUIRED_RULES = [
  {
    id: 'length',
    label: 'At least 8 characters',
    test: (value) => typeof value === 'string' && value.length >= 8,
  },
  {
    id: 'special',
    label: 'At least one special character (! @ # $ % & *)',
    test: (value) => SPECIAL_CHARACTERS.test(String(value || '')),
  },
];

export const STRENGTH_RULES = [
  { id: 'uppercase', label: 'An uppercase letter', test: (v) => /[A-Z]/.test(String(v || '')) },
  { id: 'lowercase', label: 'A lowercase letter', test: (v) => /[a-z]/.test(String(v || '')) },
  { id: 'number', label: 'A number', test: (v) => /\d/.test(String(v || '')) },
  {
    id: 'long',
    label: '10 characters or more',
    test: (v) => typeof v === 'string' && v.length >= 10,
  },
];

export const MAX_LENGTH = 128;

const SCORE_LABELS = ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'];

/** `{ valid, failed, passed, score, label }` - same shape as the backend. */
export function checkPassword(password) {
  const value = typeof password === 'string' ? password : '';

  const failed = REQUIRED_RULES.filter((rule) => !rule.test(value)).map((rule) => rule.id);
  const bonus = STRENGTH_RULES.filter((rule) => rule.test(value)).map((rule) => rule.id);

  const required = REQUIRED_RULES.length - failed.length;
  const score = value.length === 0 ? 0 : Math.min(4, required + Math.ceil(bonus.length / 2));

  return {
    valid: failed.length === 0 && value.length <= MAX_LENGTH,
    failed,
    passed: [
      ...REQUIRED_RULES.map((r) => r.id).filter((id) => !failed.includes(id)),
      ...bonus,
    ],
    score,
    label: SCORE_LABELS[score],
  };
}

/** Every rule with its current pass/fail, for rendering the checklist. */
export function ruleStatus(password) {
  const value = typeof password === 'string' ? password : '';
  return {
    required: REQUIRED_RULES.map(({ id, label, test }) => ({
      id,
      label,
      met: test(value),
      required: true,
    })),
    strength: STRENGTH_RULES.map(({ id, label, test }) => ({
      id,
      label,
      met: test(value),
      required: false,
    })),
  };
}
