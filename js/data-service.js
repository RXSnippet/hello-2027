/**
 * Hello 2027 — Dual-Mode Data Service
 * - DEMO MODE: 100% localStorage (`hello2027_demo_*`). Never writes to Firestore.
 * - REAL MODE: Firebase Auth (Email Link, no password) + Cloud Firestore with
 *   batched writes matching `firestore.rules`.
 */
import { APP_CONFIG, FIREBASE_CONFIG, isFirebaseConfigured } from './config.js';
import { buildSeedCards } from './seed-cards.js';
import { cleanPlainText } from './safety.js';

const DEMO_CARDS_KEY = 'hello2027_demo_cards_v4';
const DEMO_USER_KEY = 'hello2027_demo_user_v1';
const DEMO_REPORTS_KEY = 'hello2027_demo_reports_v1';
const DEMO_ADMIN_KEY = 'hello2027_demo_admin_v1';
const EMAIL_LINK_KEY = 'hello2027_email_for_signin';

class DataService {
  constructor() {
    this.mode = 'demo'; // 'demo' | 'firebase'
    this.fb = null; // modular SDK handles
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
    this.isAdmin = this.demoAdmin;
    return { mode: 'demo', user: this.currentUser };
  }

  enableDemoMode() {
    this.mode = 'demo';
    this._ensureDemoSeeded();
    this.currentUser = this._loadDemoUser();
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

  _loadDemoCards() {
    try {
      const raw = localStorage.getItem(DEMO_CARDS_KEY);
      if (!raw) {
        const seed = buildSeedCards();
        localStorage.setItem(DEMO_CARDS_KEY, JSON.stringify(seed));
        return seed;
      }
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : buildSeedCards();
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

  _loadDemoUser() {
    try {
      const raw = localStorage.getItem(DEMO_USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  _saveDemoUser(email = 'demo@hello2027.local') {
    // Internal uid only — email is never placed on public card documents
    const uid = `demo-${this._simpleHash(email.trim().toLowerCase())}`;
    const user = { uid, isDemo: true, displayLabel: 'Signed in' };
    try {
      localStorage.setItem(DEMO_USER_KEY, JSON.stringify(user));
    } catch {
      // ignore
    }
    this.currentUser = user;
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
      localStorage.removeItem(DEMO_REPORTS_KEY);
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

    // Complete email-link sign-in if returning from email link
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
        this.currentUser = user ? { uid: user.uid, isDemo: false, displayLabel: 'Signed in' } : null;
        if (user) {
          this.isAdmin = await this._checkFirebaseAdmin(user);
        } else {
          this.isAdmin = false;
        }
        resolve();
      });
    });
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
     AUTH (Email-Only, No Password)
     -------------------------------------------------------------------------- */
  async sendEmailLogin(email) {
    if (this.isDemo()) {
      const user = this._saveDemoUser(email);
      return { status: 'signed_in', user };
    }

    const { authMod } = this.fb;
    const actionCodeSettings = {
      url: window.location.origin + window.location.pathname,
      handleCodeInApp: true,
    };
    await authMod.sendSignInLinkToEmail(this.auth, email, actionCodeSettings);
    try {
      localStorage.setItem(EMAIL_LINK_KEY, email);
    } catch {
      // ignore
    }
    return { status: 'link_sent' };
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
     CARDS: FETCH / PAGINATE / MY CARDS / QUOTA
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

  async fetchWallPage({ reset = false, onlyMine = false } = {}) {
    if (reset) this.lastWallCursor = null;

    if (this.isDemo()) {
      let list = this._loadDemoCards().slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (onlyMine) {
        list = this.currentUser ? list.filter((c) => c.authorId === this.currentUser.uid) : [];
      } else if (!this.isAdmin) {
        list = list.filter((c) => !c.hidden);
      }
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
    if (onlyMine) {
      if (!this.currentUser) return { cards: [], total: 0, hasMore: false };
      constraints.push(fsMod.where('authorId', '==', this.currentUser.uid));
    } else if (!this.isAdmin) {
      constraints.push(fsMod.where('hidden', '==', false));
    }
    constraints.push(fsMod.orderBy('createdAt', 'desc'));
    if (!reset && this.lastWallCursor) {
      constraints.push(fsMod.startAfter(this.lastWallCursor));
    }
    constraints.push(fsMod.limit(APP_CONFIG.wallPageSize));

    const q = fsMod.query(fsMod.collection(this.db, 'cards'), ...constraints);
    const snap = await fsMod.getDocs(q);
    const cards = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    this.lastWallCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : this.lastWallCursor;
    return {
      cards,
      total: cards.length,
      hasMore: snap.docs.length === APP_CONFIG.wallPageSize,
    };
  }

  /* --------------------------------------------------------------------------
     CREATE CARD (atomic max-3 enforcement matching firestore.rules!)
     -------------------------------------------------------------------------- */
  async createCard(draft) {
    if (!this.currentUser) {
      throw new Error('Please sign in with your email first.');
    }

    const count = await this.getUserCardCount();
    if (count >= APP_CONFIG.maxCardsPerEmail) {
      throw new Error(`Limit reached: max ${APP_CONFIG.maxCardsPerEmail} cards per email.`);
    }

    const sanitizedPayload = {
      authorId: this.currentUser.uid,
      authorName: cleanPlainText(draft.authorName, APP_CONFIG.maxNameLength),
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
     REPORT CARD (atomic batch matching firestore.rules!)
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
     DELETE OWN CARD (atomic decrement matching firestore.rules!)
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
