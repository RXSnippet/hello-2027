/**
 * Hello 2027 — Dual-Mode Data Service
 * Features: Unique shareable user IDs (NY27-XXXXX), Public Wall sorted by Likes,
 * Heart Likes toggle, Private Friend Mail Inbox (Received + Sent), and
 * custom "To" dedication lines.
 * - DEMO MODE: 100% localStorage (`hello2027_demo_*`). Never writes to Firestore.
 * - REAL MODE: Firebase Auth (Email Link, no password) + Cloud Firestore with
 *   batched writes matching `firestore.rules`.
 */
import { APP_CONFIG, FIREBASE_CONFIG, isFirebaseConfigured } from './config.js';
import { buildSeedCards } from './seed-cards.js';
import { cleanPlainText } from './safety.js';

const DEMO_CARDS_KEY = 'hello2027_demo_cards_v6';
const DEMO_USER_KEY = 'hello2027_demo_user_v2';
const DEMO_REPORTS_KEY = 'hello2027_demo_reports_v1';
const DEMO_LIKES_KEY = 'hello2027_demo_likes_v1';
const DEMO_ADMIN_KEY = 'hello2027_demo_admin_v1';
const SEEN_MAIL_KEY_PREFIX = 'hello2027_seen_mail_v1_';
const EMAIL_LINK_KEY = 'hello2027_email_for_signin';

export function buildDefaultRupamMail(recipientPublicId) {
  return {
    id: `default-rupam-${recipientPublicId || 'viewer'}`,
    authorId: 'rupam-official',
    authorPublicId: 'NY27-RUPAM',
    authorName: 'Rupam Bhai',
    visibility: 'private',
    recipientPublicId: recipientPublicId || '',
    recipientLabel: 'to my viewers',
    likeCount: 0,
    note: 'Thanks for visiting the website! Wishing you an amazing 2027. Follow him on Instagram @rupambhai.ai',
    shape: 'rectangle',
    design: {
      headerStyle: 'cover',
      headerText: 'HAPPY NEW YEAR',
      bgColor: '#FF5A2C',
      borderStyle: 'solid',
      fontFamily: 'editorial',
    },
    stickers: [
      { id: 'rm1', emoji: 'sparkle-gold', x: 80, y: 18, scale: 0.9, rotate: 0 },
      { id: 'rm2', emoji: 'heart-soft', x: 20, y: 80, scale: 0.85, rotate: -6 },
    ],
    createdAt: new Date(2026, 11, 31, 0, 0, 0).getTime(),
    hidden: false,
    reportCount: 0,
    isDefaultMail: true,
  };
}

const ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizePublicId(raw) {
  const cleaned = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const body = cleaned.startsWith('NY27') ? cleaned.slice(4) : cleaned;
  if (body.length < 4 || body.length > 8) return '';
  return `NY27-${body}`;
}

export function isValidPublicIdFormat(raw) {
  return Boolean(normalizePublicId(raw));
}

function generatePublicIdFromSeed(seedStr) {
  // Deterministic 5-char unambiguous code (e.g., NY27-R8K2P)
  let h1 = 5381;
  let h2 = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    const ch = seedStr.charCodeAt(i);
    h1 = ((h1 * 33) ^ ch) >>> 0;
    h2 = Math.imul(h2 ^ ch, 16777619) >>> 0;
  }
  let code = '';
  let state = (h1 ^ (h2 << 1)) >>> 0;
  for (let i = 0; i < 5; i++) {
    code += ID_ALPHABET[state % ID_ALPHABET.length];
    state = Math.imul(state ^ (h2 >>> (i * 3)), 2654435761) >>> 0;
  }
  return `NY27-${code}`;
}

function generateRandomPublicId() {
  let code = '';
  const buf = new Uint32Array(5);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < 5; i++) buf[i] = Math.floor(Math.random() * 0xffffffff);
  }
  for (let i = 0; i < 5; i++) code += ID_ALPHABET[buf[i] % ID_ALPHABET.length];
  return `NY27-${code}`;
}

async function deriveEmailCredential(cleanEmail) {
  const input = `hello2027-wall-rx::v1::${cleanEmail}`;
  if (window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const hashBuf = await window.crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `H27#${hex.slice(0, 32)}!`;
  }
  // Safe deterministic fallback if subtle crypto is unavailable
  let h1 = 5381;
  let h2 = 2166136261;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = ((h1 * 33) ^ c) >>> 0;
    h2 = Math.imul(h2 ^ c, 16777619) >>> 0;
  }
  return `H27#${h1.toString(16)}${h2.toString(16)}!`;
}

class DataService {
  constructor() {
    this.mode = 'demo'; // 'demo' | 'firebase'
    this.fb = null;
    this.auth = null;
    this.db = null;
    this.currentUser = null;
    this.isAdmin = false;
    this.lastWallCursor = null;
    this.demoAdmin = false;
    try {
      this.demoAdmin = localStorage.getItem(DEMO_ADMIN_KEY) === '1';
    } catch {
      this.demoAdmin = false;
    }
  }

  async init({ forceDemo = false } = {}) {
    if (!forceDemo && isFirebaseConfigured()) {
      try {
        await this._initFirebase();
        this.mode = 'firebase';
        return { mode: 'firebase', user: this.currentUser };
      } catch (err) {
        console.warn('Firebase init failed; falling back to Demo Mode:', err);
      }
    }
    this.mode = 'demo';
    this._ensureDemoSeeded();
    this.currentUser = this._loadDemoUser();
    if (this.currentUser) this._ensureDemoWelcomeMail(this.currentUser);
    this.isAdmin = this.demoAdmin;
    return { mode: 'demo', user: this.currentUser };
  }

  enableDemoMode() {
    this.mode = 'demo';
    this._ensureDemoSeeded();
    this.currentUser = this._loadDemoUser();
    if (this.currentUser) this._ensureDemoWelcomeMail(this.currentUser);
    this.isAdmin = this.demoAdmin;
  }

  isDemo() {
    return this.mode === 'demo';
  }

  toggleDemoAdmin() {
    this.demoAdmin = !this.demoAdmin;
    try {
      localStorage.setItem(DEMO_ADMIN_KEY, this.demoAdmin ? '1' : '0');
    } catch {
      // ignore
    }
    if (this.isDemo()) this.isAdmin = this.demoAdmin;
    return this.demoAdmin;
  }

  /* --------------------------------------------------------------------------
     DEMO MODE (localStorage only — never touches Firebase)
     -------------------------------------------------------------------------- */
  _ensureDemoSeeded() {
    try {
      const raw = localStorage.getItem(DEMO_CARDS_KEY);
      if (!raw) {
        localStorage.setItem(DEMO_CARDS_KEY, JSON.stringify(buildSeedCards()));
      }
    } catch {
      // ignore
    }
  }

  _ensureDemoWelcomeMail(user) {
    if (!user?.publicId) return;
    // Default Rupam Bhai mail is injected cleanly inside fetchInbox() so it
    // works identically in both Demo Mode and Firebase Mode with zero dupes.
  }

  getSeenMailIds() {
    if (!this.currentUser?.publicId) return new Set();
    try {
      const raw = localStorage.getItem(SEEN_MAIL_KEY_PREFIX + this.currentUser.publicId);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  markMailSeen(cardId) {
    if (!this.currentUser?.publicId || !cardId) return;
    const set = this.getSeenMailIds();
    set.add(cardId);
    try {
      localStorage.setItem(
        SEEN_MAIL_KEY_PREFIX + this.currentUser.publicId,
        JSON.stringify([...set])
      );
    } catch {
      // ignore
    }
  }

  _loadDemoCards() {
    try {
      const raw = localStorage.getItem(DEMO_CARDS_KEY);
      if (!raw) {
        const seed = buildSeedCards();
        localStorage.setItem(DEMO_CARDS_KEY, JSON.stringify(seed));
        return seed;
      }
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return buildSeedCards();
      return arr.map((c) => ({
        visibility: 'public',
        recipientPublicId: '',
        recipientLabel: '',
        authorPublicId: 'NY27-GUEST',
        likeCount: 0,
        ...c,
      }));
    } catch {
      return buildSeedCards();
    }
  }

  _saveDemoCards(cards) {
    try {
      localStorage.setItem(DEMO_CARDS_KEY, JSON.stringify(cards));
    } catch {
      // ignore
    }
  }

  _loadDemoLikes() {
    try {
      const raw = localStorage.getItem(DEMO_LIKES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _saveDemoLikes(map) {
    try {
      localStorage.setItem(DEMO_LIKES_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  }

  _loadDemoUser() {
    try {
      const raw = localStorage.getItem(DEMO_USER_KEY);
      if (!raw) return null;
      const u = JSON.parse(raw);
      if (!u.publicId) u.publicId = generatePublicIdFromSeed(u.uid || 'guest');
      return u;
    } catch {
      return null;
    }
  }

  _saveDemoUser(email = 'demo@hello2027.local') {
    const cleanEmail = email.trim().toLowerCase();
    const uid = `demo-${this._simpleHash(cleanEmail)}`;
    const publicId = generatePublicIdFromSeed(cleanEmail);
    const user = { uid, publicId, isDemo: true, displayLabel: 'Signed in' };
    try {
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
    } catch {
      // ignore
    }
    this.currentUser = user;
    this._ensureDemoWelcomeMail(user);
    return user;
  }

  _simpleHash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = (h * 33) ^ str.charCodeAt(i);
    return Math.abs(h >>> 0).toString(36);
  }

  loadSample12Cards() {
    const sample = buildSeedCards();
    const existing = this._loadDemoCards();
    const userCards = existing.filter((c) => !String(c.id).startsWith('sample-'));
    this._saveDemoCards([...userCards, ...sample]);
    return [...userCards, ...sample];
  }

  resetDemoData() {
    try {
      if (this.currentUser?.publicId) {
        localStorage.removeItem(SEEN_MAIL_KEY_PREFIX + this.currentUser.publicId);
      }
      localStorage.removeItem(DEMO_REPORTS_KEY);
      localStorage.removeItem(DEMO_LIKES_KEY);
      localStorage.removeItem(DEMO_USER_KEY);
      localStorage.setItem(DEMO_CARDS_KEY, JSON.stringify(buildSeedCards()));
    } catch {
      // ignore
    }
    this.currentUser = null;
    this.lastWallCursor = null;
  }

  /* --------------------------------------------------------------------------
     FIREBASE MODE (CDN modular SDK v10.14.1)
     -------------------------------------------------------------------------- */
  async _initFirebase() {
    const [appMod, authMod, fsMod] = await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
    ]);

    const app = appMod.getApps().length
      ? appMod.getApp()
      : appMod.initializeApp(FIREBASE_CONFIG);

    this.fb = { appMod, authMod, fsMod };
    this.auth = authMod.getAuth(app);
    this.db = fsMod.getFirestore(app);

    if (authMod.isSignInWithEmailLink(this.auth, window.location.href)) {
      let email = '';
      try {
        email = localStorage.getItem(EMAIL_LINK_KEY) || '';
      } catch {
        email = '';
      }
      if (!email) {
        email = window.prompt('Please confirm your email address to finish signing in:') || '';
      }
      if (email) {
        await authMod.signInWithEmailLink(this.auth, email, window.location.href);
        try {
          localStorage.removeItem(EMAIL_LINK_KEY);
        } catch {
          // ignore
        }
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }

    await new Promise((resolve) => {
      const unsub = authMod.onAuthStateChanged(this.auth, async (user) => {
        unsub();
        if (user) {
          const publicId = await this._ensureFirebasePublicId(user.uid);
          this.currentUser = { uid: user.uid, publicId, isDemo: false, displayLabel: 'Signed in' };
          this.isAdmin = await this._checkFirebaseAdmin(user);
        } else {
          this.currentUser = null;
          this.isAdmin = false;
        }
        resolve();
      });
    });
  }

  async _ensureFirebasePublicId(uid) {
    const { fsMod } = this.fb;
    const userRef = fsMod.doc(this.db, 'users', uid);
    const snap = await fsMod.getDoc(userRef);
    if (snap.exists() && snap.data().publicId) {
      return snap.data().publicId;
    }

    // Reserve a unique NY27-XXXXX publicId in userDirectory + save on users/{uid}
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate =
        attempt === 0 ? generatePublicIdFromSeed(uid) : generateRandomPublicId();
      const dirRef = fsMod.doc(this.db, 'userDirectory', candidate);
      try {
        const dirSnap = await fsMod.getDoc(dirRef);
        if (dirSnap.exists() && dirSnap.data().ownerUid !== uid) continue;
        const batch = fsMod.writeBatch(this.db);
        if (!dirSnap.exists()) {
          batch.set(dirRef, {
            publicId: candidate,
            ownerUid: uid,
            createdAt: fsMod.serverTimestamp(),
          });
        }
        if (!snap.exists()) {
          batch.set(userRef, {
            cardCount: 0,
            publicId: candidate,
            updatedAt: fsMod.serverTimestamp(),
          });
        } else {
          batch.update(userRef, {
            publicId: candidate,
            updatedAt: fsMod.serverTimestamp(),
          });
        }
        await batch.commit();
        return candidate;
      } catch {
        // retry on collision
      }
    }
    return generatePublicIdFromSeed(uid);
  }

  async _checkFirebaseAdmin(user) {
    try {
      const token = await user.getIdTokenResult();
      if (token.claims?.admin === true) return true;
      const snap = await this.fb.fsMod.getDoc(this.fb.fsMod.doc(this.db, 'admins', user.uid));
      return snap.exists();
    } catch {
      return false;
    }
  }

  /* --------------------------------------------------------------------------
     AUTH (Instant Login with Fixed Permanent Firebase UID per Email)
     -------------------------------------------------------------------------- */
  async sendEmailLogin(email) {
    const cleanEmail = email.trim().toLowerCase();
    if (this.isDemo()) {
      const user = this._saveDemoUser(cleanEmail);
      return { status: 'signed_in', user };
    }

    const { authMod } = this.fb;
    const secret = await deriveEmailCredential(cleanEmail);
    let fbUser = null;

    // Try signing into the existing account for this email first so the UID never changes
    try {
      const cred = await authMod.signInWithEmailAndPassword(this.auth, cleanEmail, secret);
      fbUser = cred.user;
    } catch (err) {
      const code = err?.code || '';
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/invalid-login-credentials'
      ) {
        // First time this email signs in — create permanent account with fixed UID
        const cred = await authMod.createUserWithEmailAndPassword(this.auth, cleanEmail, secret);
        fbUser = cred.user;
      } else {
        throw err;
      }
    }

    const publicId = await this._ensureFirebasePublicId(fbUser.uid);
    try {
      localStorage.setItem(EMAIL_LINK_KEY, cleanEmail);
    } catch {
      // ignore
    }
    this.currentUser = {
      uid: fbUser.uid,
      publicId,
      isDemo: false,
      displayLabel: 'Signed in',
    };
    this.isAdmin = await this._checkFirebaseAdmin(fbUser);
    return { status: 'signed_in', user: this.currentUser };
  }

  skipDemoLogin() {
    this.enableDemoMode();
    return this._saveDemoUser('guest-demo@hello2027.local');
  }

  async signOut() {
    if (this.isDemo()) {
      try {
        localStorage.removeItem(DEMO_USER_KEY);
      } catch {
        // ignore
      }
      this.currentUser = null;
      return;
    }
    await this.fb.authMod.signOut(this.auth);
    this.currentUser = null;
    this.isAdmin = false;
  }

  /* --------------------------------------------------------------------------
     CARDS: QUOTA / PUBLIC WALL (SORTED BY LIKES) / INBOX
     -------------------------------------------------------------------------- */
  async getUserCardCount() {
    if (!this.currentUser) return 0;
    if (this.isDemo()) {
      return this._loadDemoCards().filter((c) => c.authorId === this.currentUser.uid).length;
    }
    const { fsMod } = this.fb;
    const snap = await fsMod.getDoc(fsMod.doc(this.db, 'users', this.currentUser.uid));
    return snap.exists() ? Number(snap.data().cardCount || 0) : 0;
  }

  async getLikedCardIds() {
    if (!this.currentUser) return new Set();
    if (this.isDemo()) {
      const likes = this._loadDemoLikes();
      const set = new Set();
      const suffix = `_${this.currentUser.uid}`;
      for (const k of Object.keys(likes)) {
        if (likes[k] && k.endsWith(suffix)) {
          set.add(k.slice(0, -suffix.length));
        }
      }
      return set;
    }
    const { fsMod } = this.fb;
    const q = fsMod.query(
      fsMod.collection(this.db, 'cardLikes'),
      fsMod.where('userId', '==', this.currentUser.uid)
    );
    const snap = await fsMod.getDocs(q);
    return new Set(snap.docs.map((d) => d.data().cardId));
  }

  async toggleLike(card) {
    if (!this.currentUser) {
      throw new Error('Sign in with your email to like a note.');
    }
    if ((card.visibility || 'public') !== 'public') {
      throw new Error('Only public notes can be liked.');
    }

    const likeKey = `${card.id}_${this.currentUser.uid}`;

    if (this.isDemo()) {
      const likes = this._loadDemoLikes();
      const currentlyLiked = Boolean(likes[likeKey]);
      const nextLiked = !currentlyLiked;
      if (nextLiked) likes[likeKey] = true;
      else delete likes[likeKey];
      this._saveDemoLikes(likes);

      let nextCount = Number(card.likeCount || 0);
      const cards = this._loadDemoCards().map((c) => {
        if (c.id !== card.id) return c;
        nextCount = Math.max(0, Number(c.likeCount || 0) + (nextLiked ? 1 : -1));
        return { ...c, likeCount: nextCount };
      });
      this._saveDemoCards(cards);
      return { liked: nextLiked, likeCount: nextCount };
    }

    const { fsMod } = this.fb;
    const likeRef = fsMod.doc(this.db, 'cardLikes', likeKey);
    const cardRef = fsMod.doc(this.db, 'cards', card.id);
    const likeSnap = await fsMod.getDoc(likeRef);
    const nextLiked = !likeSnap.exists();

    const batch = fsMod.writeBatch(this.db);
    if (nextLiked) {
      batch.set(likeRef, {
        cardId: card.id,
        userId: this.currentUser.uid,
        createdAt: fsMod.serverTimestamp(),
      });
      batch.update(cardRef, {
        likeCount: fsMod.increment(1),
      });
    } else {
      batch.delete(likeRef);
      batch.update(cardRef, {
        likeCount: fsMod.increment(-1),
      });
    }
    await batch.commit();
    const nextCount = Math.max(0, Number(card.likeCount || 0) + (nextLiked ? 1 : -1));
    return { liked: nextLiked, likeCount: nextCount };
  }

  async fetchWallPage({ reset = false } = {}) {
    if (reset) this.lastWallCursor = null;

    if (this.isDemo()) {
      let list = this._loadDemoCards().filter((c) => (c.visibility || 'public') === 'public');
      if (!this.isAdmin) list = list.filter((c) => !c.hidden);

      // Sort Public Wall by LIKES descending, then newest first
      list.sort((a, b) => {
        const diff = Number(b.likeCount || 0) - Number(a.likeCount || 0);
        if (diff !== 0) return diff;
        return Number(b.createdAt || 0) - Number(a.createdAt || 0);
      });

      const start = reset ? 0 : this.lastWallCursor || 0;
      const slice = list.slice(start, start + APP_CONFIG.wallPageSize);
      this.lastWallCursor = start + slice.length;
      return {
        cards: slice,
        total: list.length,
        hasMore: this.lastWallCursor < list.length,
      };
    }

    const { fsMod } = this.fb;
    const constraints = [];
    if (!this.isAdmin) {
      constraints.push(fsMod.where('hidden', '==', false));
    }
    constraints.push(fsMod.where('visibility', '==', 'public'));
    constraints.push(fsMod.orderBy('likeCount', 'desc'));
    constraints.push(fsMod.orderBy('createdAt', 'desc'));
    if (!reset && this.lastWallCursor) {
      constraints.push(fsMod.startAfter(this.lastWallCursor));
    }
    constraints.push(fsMod.limit(APP_CONFIG.wallPageSize));

    const q = fsMod.query(fsMod.collection(this.db, 'cards'), ...constraints);
    const snap = await fsMod.getDocs(q);
    const cards = snap.docs.map((d) => ({ id: d.id, likeCount: 0, ...d.data() }));
    this.lastWallCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : this.lastWallCursor;
    return {
      cards,
      total: cards.length,
      hasMore: snap.docs.length === APP_CONFIG.wallPageSize,
    };
  }

  async fetchInbox() {
    if (!this.currentUser) return { received: [], sent: [] };
    const defaultMail = buildDefaultRupamMail(this.currentUser.publicId);

    if (this.isDemo()) {
      const all = this._loadDemoCards();
      const myPubId = String(this.currentUser.publicId || '').toUpperCase();
      const friendReceived = all
        .filter(
          (c) =>
            !c.hidden &&
            c.visibility === 'private' &&
            String(c.recipientPublicId || '').toUpperCase() === myPubId
        )
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

      const received = [
        ...friendReceived,
        defaultMail,
      ];

      const sent = all
        .filter((c) => c.authorId === this.currentUser.uid)
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));

      return { received, sent };
    }

    const { fsMod } = this.fb;
    const [recSnap, sentSnap] = await Promise.all([
      fsMod.getDocs(
        fsMod.query(
          fsMod.collection(this.db, 'cards'),
          fsMod.where('hidden', '==', false),
          fsMod.where('recipientPublicId', '==', this.currentUser.publicId),
          fsMod.orderBy('createdAt', 'desc'),
          fsMod.limit(50)
        )
      ),
      fsMod.getDocs(
        fsMod.query(
          fsMod.collection(this.db, 'cards'),
          fsMod.where('hidden', '==', false),
          fsMod.where('authorId', '==', this.currentUser.uid),
          fsMod.orderBy('createdAt', 'desc'),
          fsMod.limit(50)
        )
      ),
    ]);
    return {
      received: [
        ...recSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
        defaultMail,
      ],
      sent: sentSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    };
  }

  /* --------------------------------------------------------------------------
     CREATE CARD (public upload OR send directly to friend's unique ID)
     -------------------------------------------------------------------------- */
  async createCard(draft) {
    if (!this.currentUser) {
      throw new Error('Please sign in with your email first.');
    }

    const count = await this.getUserCardCount();
    if (count >= APP_CONFIG.maxCardsPerEmail) {
      throw new Error(`Limit reached: max ${APP_CONFIG.maxCardsPerEmail} cards per account.`);
    }

    const visibility = draft.visibility === 'private' ? 'private' : 'public';
    const recipientPublicId =
      visibility === 'private' ? normalizePublicId(draft.recipientPublicId) : '';
    const recipientLabel =
      visibility === 'private'
        ? cleanPlainText(draft.recipientLabel || '', APP_CONFIG.maxRecipientLabelLength)
        : '';

    if (visibility === 'private' && !recipientPublicId) {
      throw new Error("Please enter your friend's valid ID (e.g. NY27-AB3CD).");
    }

    // In Firebase mode, confirm friend ID exists before delivering private mail
    if (visibility === 'private' && !this.isDemo()) {
      const { fsMod } = this.fb;
      const dirSnap = await fsMod.getDoc(fsMod.doc(this.db, 'userDirectory', recipientPublicId));
      if (!dirSnap.exists()) {
        throw new Error(`No user found with ID ${recipientPublicId}. Double-check with your friend!`);
      }
    }

    const sanitizedPayload = {
      authorId: this.currentUser.uid,
      authorPublicId: this.currentUser.publicId || 'NY27-GUEST',
      authorName: cleanPlainText(draft.authorName, APP_CONFIG.maxNameLength),
      visibility,
      recipientPublicId,
      recipientLabel,
      likeCount: 0,
      note: cleanPlainText(draft.note, APP_CONFIG.maxNoteLength),
      shape: 'rectangle',
      design: {
        headerStyle: String(draft.design.headerStyle || 'cover').slice(0, 40),
        headerText: cleanPlainText(draft.design.headerText || 'HAPPY NEW YEAR', 60),
        bgColor: String(draft.design.bgColor || '#FFFFFF').slice(0, 40),
        borderStyle: String(draft.design.borderStyle || 'solid').slice(0, 40),
        fontFamily: String(draft.design.fontFamily || 'editorial').slice(0, 60),
      },
      stickers: (Array.isArray(draft.stickers) ? draft.stickers : []).slice(0, APP_CONFIG.maxStickers).map((s) => ({
        id: String(s.id || '').slice(0, 40),
        emoji: String(s.emoji || 'sparkle-gold').slice(0, 32),
        x: Math.min(92, Math.max(8, Number(s.x) || 50)),
        y: Math.min(92, Math.max(8, Number(s.y) || 50)),
        scale: Math.min(2.2, Math.max(0.55, Number(s.scale) || 1)),
        rotate: Math.min(180, Math.max(-180, Number(s.rotate) || 0)),
      })),
      hidden: false,
      reportCount: 0,
    };

    if (this.isDemo()) {
      const card = {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...sanitizedPayload,
        createdAt: Date.now(),
      };
      const all = this._loadDemoCards();
      this._saveDemoCards([card, ...all]);
      return card;
    }

    const { fsMod } = this.fb;
    const cardRef = fsMod.doc(fsMod.collection(this.db, 'cards'));
    const userRef = fsMod.doc(this.db, 'users', this.currentUser.uid);
    const userSnap = await fsMod.getDoc(userRef);

    const batch = fsMod.writeBatch(this.db);
    batch.set(cardRef, {
      ...sanitizedPayload,
      createdAt: fsMod.serverTimestamp(),
    });

    if (!userSnap.exists()) {
      batch.set(userRef, {
        cardCount: 1,
        publicId: this.currentUser.publicId,
        updatedAt: fsMod.serverTimestamp(),
      });
    } else {
      batch.update(userRef, {
        cardCount: fsMod.increment(1),
        updatedAt: fsMod.serverTimestamp(),
      });
    }

    await batch.commit();
    return {
      id: cardRef.id,
      ...sanitizedPayload,
      createdAt: Date.now(),
    };
  }

  /* --------------------------------------------------------------------------
     REPORT CARD
     -------------------------------------------------------------------------- */
  async reportCard(cardId, reason = 'Inappropriate language') {
    if (!this.currentUser) {
      throw new Error('Sign in with your email to report a card.');
    }

    const safeReason = cleanPlainText(reason, 120);

    if (this.isDemo()) {
      let reported = {};
      try {
        reported = JSON.parse(localStorage.getItem(DEMO_REPORTS_KEY) || '{}');
      } catch {
        reported = {};
      }
      const key = `${cardId}_${this.currentUser.uid}`;
      if (reported[key]) {
        throw new Error('You already reported this card.');
      }
      reported[key] = safeReason;
      try {
        localStorage.setItem(DEMO_REPORTS_KEY, JSON.stringify(reported));
      } catch {
        // ignore
      }
      const cards = this._loadDemoCards().map((c) =>
        c.id === cardId ? { ...c, reportCount: (c.reportCount || 0) + 1 } : c
      );
      this._saveDemoCards(cards);
      return true;
    }

    const { fsMod } = this.fb;
    const reportId = `${cardId}_${this.currentUser.uid}`;
    const reportRef = fsMod.doc(this.db, 'reports', reportId);
    const cardRef = fsMod.doc(this.db, 'cards', cardId);

    const batch = fsMod.writeBatch(this.db);
    batch.set(reportRef, {
      cardId,
      reporterId: this.currentUser.uid,
      reason: safeReason,
      createdAt: fsMod.serverTimestamp(),
    });
    batch.update(cardRef, {
      reportCount: fsMod.increment(1),
    });
    await batch.commit();
    return true;
  }

  /* --------------------------------------------------------------------------
     ADMIN: HIDE / RESTORE CARD
     -------------------------------------------------------------------------- */
  async setCardHidden(cardId, hidden = true) {
    if (!this.isAdmin) throw new Error('Admin access required.');

    if (this.isDemo()) {
      const cards = this._loadDemoCards().map((c) =>
        c.id === cardId ? { ...c, hidden: Boolean(hidden) } : c
      );
      this._saveDemoCards(cards);
      return true;
    }

    const { fsMod } = this.fb;
    await fsMod.updateDoc(fsMod.doc(this.db, 'cards', cardId), {
      hidden: Boolean(hidden),
      ...(hidden ? {} : { reportCount: 0 }),
    });
    return true;
  }

  /* --------------------------------------------------------------------------
     DELETE OWN CARD
     -------------------------------------------------------------------------- */
  async deleteCard(card) {
    if (!this.currentUser) throw new Error('Sign in required.');
    const isOwner = card.authorId === this.currentUser.uid;
    if (!isOwner && !this.isAdmin) throw new Error('Not allowed.');

    if (this.isDemo()) {
      const cards = this._loadDemoCards().filter((c) => c.id !== card.id);
      this._saveDemoCards(cards);
      return true;
    }

    const { fsMod } = this.fb;
    if (isOwner) {
      const batch = fsMod.writeBatch(this.db);
      batch.delete(fsMod.doc(this.db, 'cards', card.id));
      batch.update(fsMod.doc(this.db, 'users', this.currentUser.uid), {
        cardCount: fsMod.increment(-1),
        updatedAt: fsMod.serverTimestamp(),
      });
      await batch.commit();
    } else {
      await fsMod.deleteDoc(fsMod.doc(this.db, 'cards', card.id));
    }
    return true;
  }
}

export const dataService = new DataService();
