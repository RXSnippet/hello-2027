/**
 * Hello 2027 — Modern App Configuration
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDw5FZy8xRThqMRYXs64OITirtC-aRSyaA',
  authDomain: 'hello2027-wall-rx.firebaseapp.com',
  projectId: 'hello2027-wall-rx',
  storageBucket: 'hello2027-wall-rx.firebasestorage.app',
  messagingSenderId: '1016583649246',
  appId: '1:1016583649246:web:df14a7cacba4c79382cf4f',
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
  maxCardsPerEmail: 20,
  maxNoteLength: 250,
  maxNameLength: 30,
  maxRecipientLabelLength: 50,
  maxStickers: 20,
  wallPageSize: 6,
  celebrationNote:
    'Wishing you a calm, luminous year filled with meaningful work, genuine laughter, good health, and moments worth remembering. Thank you for being here as we welcome 2027 together.',
  signature: 'by Rupam Sadhukhan',
};

// Default Simple White cover + curated soft & vibrant poster palette
export const COVER_COLORS = [
  { id: 'white', label: 'White', color: '#FFFFFF', textColor: '#1B1B24', subColor: '#9F6D24' },
  { id: 'cream', label: 'Cream', color: '#FDF0D2', textColor: '#1B1B24', subColor: '#1F1FC4' },
  { id: 'cobalt', label: 'Cobalt', color: '#1F1FC4', textColor: '#FDF0D2', subColor: '#FFD23F' },
  { id: 'orange', label: 'Orange', color: '#FF5A2C', textColor: '#1B1B24', subColor: '#FDF0D2' },
  { id: 'hotpink', label: 'Hot Pink', color: '#FF3D9A', textColor: '#1B1B24', subColor: '#FDF0D2' },
  { id: 'yellow', label: 'Sunburst', color: '#FFD23F', textColor: '#1B1B24', subColor: '#1F1FC4' },
  { id: 'violet', label: 'Violet', color: '#8F2BF5', textColor: '#FDF0D2', subColor: '#FFD23F' },
  { id: 'teal', label: 'Teal', color: '#2FD0B5', textColor: '#1B1B24', subColor: '#1F1FC4' },
  { id: 'coral', label: 'Coral', color: '#FF758F', textColor: '#1B1B24', subColor: '#590D22' },
  { id: 'lime', label: 'Lime Pop', color: '#A3E635', textColor: '#1B1B24', subColor: '#365314' },
  { id: 'electric', label: 'Sky Blue', color: '#38BDF8', textColor: '#1B1B24', subColor: '#0C4A6E' },
  { id: 'obsidian', label: 'Obsidian', color: '#14141F', textColor: '#FDF0D2', subColor: '#FFD23F' },
  { id: 'lavender', label: 'Lavender', color: '#EDE9FE', textColor: '#2E1065', subColor: '#7C3AED' },
  { id: 'blush', label: 'Blush', color: '#FCE7F3', textColor: '#500724', subColor: '#BE185D' },
  { id: 'sage', label: 'Sage', color: '#DCFCE7', textColor: '#14532D', subColor: '#15803D' },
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
