/**
 * Hello 2027 — Modern App Configuration
 */
export const FIREBASE_CONFIG = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.appspot.com',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID',
};

export function isFirebaseConfigured() {
  return (
    Boolean(FIREBASE_CONFIG.apiKey) &&
    !FIREBASE_CONFIG.apiKey.startsWith('YOUR_') &&
    Boolean(FIREBASE_CONFIG.projectId) &&
    !FIREBASE_CONFIG.projectId.startsWith('YOUR_')
  );
}

export const APP_CONFIG = {
  appName: 'Hello 2027',
  year: 2027,
  maxCardsPerEmail: 3,
  maxNoteLength: 250,
  maxNameLength: 30,
  maxStickers: 20,
  wallPageSize: 6,
  celebrationNote:
    'Wishing you a calm, luminous year filled with meaningful work, genuine laughter, good health, and moments worth remembering. Thank you for being here as we welcome 2027 together.',
  signature: 'by Rupam Sadhukhan',
};

// Default Simple White cover + modern editorial palette
export const COVER_COLORS = [
  { id: 'white', label: 'White', color: '#FFFFFF', textColor: '#111118', subColor: '#9F6D24' },
  { id: 'ivory', label: 'Ivory', color: '#FAF6EE', textColor: '#1C1917', subColor: '#B45309' },
  { id: 'obsidian', label: 'Obsidian', color: '#14141F', textColor: '#F8FAFC', subColor: '#F6D28B' },
  { id: 'champagne', label: 'Champagne', color: '#F6E3BC', textColor: '#1C1917', subColor: '#92400E' },
  { id: 'lavender', label: 'Lavender', color: '#EDE9FE', textColor: '#2E1065', subColor: '#7C3AED' },
  { id: 'sky', label: 'Sky Mist', color: '#E0F2FE', textColor: '#0C4A6E', subColor: '#0284C7' },
  { id: 'blush', label: 'Blush', color: '#FCE7F3', textColor: '#500724', subColor: '#BE185D' },
  { id: 'sage', label: 'Sage', color: '#DCFCE7', textColor: '#14532D', subColor: '#15803D' },
  { id: 'cobalt', label: 'Midnight', color: '#1E293B', textColor: '#F8FAFC', subColor: '#7DD3FC' },
];

export function getCoverColorMeta(hex) {
  const match = COVER_COLORS.find((c) => c.color.toLowerCase() === String(hex || '').toLowerCase());
  return match || COVER_COLORS[0];
}

// EXACTLY 4 curated modern font types
export const FONT_STYLES = [
  { id: 'editorial', label: 'Editorial', sample: 'Aa' },
  { id: 'modern', label: 'Modern', sample: 'Aa' },
  { id: 'round', label: 'Rounded', sample: 'Aa' },
  { id: 'hand', label: 'Script', sample: 'Aa' },
];
