/**
 * Hello 2027 — Safety Utilities
 * - Email validation
 * - Basic bad word filter
 * - Safe text sanitization (all user content rendered strictly via textContent)
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const BAD_WORDS = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy',
  'slut', 'whore', 'cunt', 'nigger', 'faggot', 'retard', 'kys',
  'mc', 'bc', 'chutiya', 'madarchod', 'bhenchod', 'harami', 'gandu',
];

export function isValidEmail(email) {
  return EMAIL_RE.test(String(email || '').trim().toLowerCase());
}

export function cleanPlainText(input, maxLen = 250) {
  return String(input || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function containsBadWord(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return tokens.some((word) => BAD_WORDS.includes(word));
}

export function relativeTime(ts) {
  const ms = typeof ts === 'number' ? ts : ts?.toMillis?.() ?? Date.now();
  const sec = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (sec < 60) return 'now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}
