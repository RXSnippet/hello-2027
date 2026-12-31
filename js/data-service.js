/**
 * Hello 2027 — Firebase Data Service (Real System Only)
 * Features: Fixed permanent Firebase UID & shareable NY27-XXXXX ID per email,
 * Public Wall ranked by Likes, Heart Likes toggle, and Private Friend Mail Inbox.
 */
import { APP_CONFIG, FIREBASE_CONFIG } from './config.js';
import { cleanPlainText } from './safety.js';

const SEEN_MAIL_KEY_PREFIX = 'hello2027_seen_mail_v1_';
const LAST_EMAIL_KEY = 'hello2027_email_for_signin';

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
    this.fb = null;
    this.auth = null;
    this.db = null;
    this.currentUser = null;
    this.isAdmin = false;
    this.lastWallCursor = null;
    this._initPromise = null;
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      await this._initFirebase();
      return { user: this.currentUser };
    })();
    return this._initPromise;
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

    await new Promise((resolve) => {
      const unsub = authMod.onAuthStateChanged(this.auth, async (user) => {
        unsub();
        if (user) {
          const [publicId, isAdmin] = await Promise.all([
            this._ensureFirebasePublicId(user.uid),
            this._checkFirebaseAdmin(user),
          ]);
          this.currentUser = { uid: user.uid, publicId, displayLabel: 'Signed in' };
          this.isAdmin = isAdmin;
        } else {
          this.currentUser = null;
          this.isAdmin = false;
        }
        resolve();
      });
    });
  }

  async _ensureReady() {
    if (!this.fb) await this.init();
  }

  async _ensureFirebasePublicId(uid) {
    const { fsMod } = this.fb;
    const userRef = fsMod.doc(this.db, 'users', uid);
    const snap = await fsMod.getDoc(userRef);
    if (snap.exists() && snap.data().publicId) {
      return snap.data().publicId;
    }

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
     AUTH (Fixed Permanent Firebase UID & NY27 ID per Email)
     -------------------------------------------------------------------------- */
  async sendEmailLogin(email) {
    await this._ensureReady();
    const cleanEmail = email.trim().toLowerCase();
    const { authMod } = this.fb;
    const secret = await deriveEmailCredential(cleanEmail);
    let fbUser = null;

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
        const cred = await authMod.createUserWithEmailAndPassword(this.auth, cleanEmail, secret);
        fbUser = cred.user;
      } else {
        throw err;
      }
    }

    const [publicId, isAdmin] = await Promise.all([
      this._ensureFirebasePublicId(fbUser.uid),
      this._checkFirebaseAdmin(fbUser),
    ]);
    try {
      localStorage.setItem(LAST_EMAIL_KEY, cleanEmail);
    } catch {
      // ignore
    }
    this.currentUser = {
      uid: fbUser.uid,
      publicId,
      displayLabel: 'Signed in',
    };
    this.isAdmin = isAdmin;
    return { status: 'signed_in', user: this.currentUser };
  }

  async signOut() {
    await this._ensureReady();
    await this.fb.authMod.signOut(this.auth);
    this.currentUser = null;
    this.isAdmin = false;
  }

  /* --------------------------------------------------------------------------
     CARDS: QUOTA / PUBLIC WALL (RANKED BY LIKES) / INBOX
     -------------------------------------------------------------------------- */
  async getUserCardCount() {
    if (!this.currentUser) return 0;
    await this._ensureReady();
    const { fsMod } = this.fb;
    const snap = await fsMod.getDoc(fsMod.doc(this.db, 'users', this.currentUser.uid));
    return snap.exists() ? Number(snap.data().cardCount || 0) : 0;
  }

  async getLikedCardIds() {
    if (!this.currentUser) return new Set();
    await this._ensureReady();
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

    await this._ensureReady();
    const { fsMod } = this.fb;
    const likeKey = `${card.id}_${this.currentUser.uid}`;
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
    await this._ensureReady();
    if (reset) this.lastWallCursor = null;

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
    await this._ensureReady();
    const defaultMail = buildDefaultRupamMail(this.currentUser.publicId);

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
    await this._ensureReady();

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

    const { fsMod } = this.fb;
    if (visibility === 'private') {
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
     ADMIN: HIDE / RESTORE CARD
     -------------------------------------------------------------------------- */
  async setCardHidden(cardId, hidden = true) {
    if (!this.isAdmin) throw new Error('Admin access required.');
    await this._ensureReady();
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
    await this._ensureReady();
    const isOwner = card.authorId === this.currentUser.uid;
    if (!isOwner && !this.isAdmin) throw new Error('Not allowed.');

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
