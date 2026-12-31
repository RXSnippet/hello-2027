/**
 * Hello 2027 — Main Application Controller (Redesigned Cover + Stickers Only Edition)
 */
import { APP_CONFIG, COVER_COLORS, FONT_STYLES, getCoverColorMeta } from './config.js';
import { dataService, isValidPublicIdFormat, normalizePublicId } from './data-service.js';
import { renderGreetingCard } from './card-renderer.js';
import { FxEngine } from './fx.js';
import { cleanPlainText, containsBadWord, isValidEmail, relativeTime } from './safety.js';
import { sfx } from './sfx.js';
import { getStickerLabel, STICKER_PACK } from './stickers.js';

const $ = (id) => document.getElementById(id);

const STEP_LABELS = [
  'Step 1 of 4 · Write your note',
  'Step 2 of 4 · Cover colour & font',
  'Step 3 of 4 · Place stickers',
  'Step 4 of 4 · Preview & post',
];

const NEW_YEAR_TARGET_MS = Date.UTC(2026, 11, 31, 18, 30, 0, 0); // 2027-01-01 00:00:00 IST (+05:30)
const NEXT_YEAR_TARGET_MS = Date.UTC(2027, 11, 31, 18, 30, 0, 0); // 2028-01-01 00:00:00 IST (+05:30)
const LOCK_MESSAGE = 'Locked until 12:00 AM IST, 1st January 2027.';
const INTRO_SEEN_KEY = 'hello2027_intro_seen_v1';

const LOCK_ICON_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
const ARROW_DOWN_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>';

const state = {
  screen: 'postbox',
  wizardStep: 1,
  previewSide: 'cover', // 'cover' | 'inside'
  clockOffsetMs: 0,
  clockSynced: false,
  clockSyncPending: window.location.protocol.startsWith('http'),
  syncedBaseServerMs: 0,
  syncedBasePerfMs: 0,
  hasCelebrated: false,
  introActive: false,
  introNoteShown: false,
  introTimer: null,
  lastTickSec: null,
  lastClockValues: { days: '', hours: '', minutes: '', seconds: '' },
  pendingRouteAfterLogin: null,
  wallCards: [],
  wallHasMore: false,
  loadingMore: false,
  highlightCardId: null,
  openedCard: null,
  cardModalOpenSide: true, // true = inside, false = cover
  selectedReportReason: 'Inappropriate language',
  isPosting: false,
  userCardCount: 0,
  likedCardIds: new Set(),
  inboxData: { received: [], sent: [] },
  envQueue: [], // unseen mails snapshot for current reviewing session
  envIndex: 0,
  envState: 'sealed', // 'sealed' | 'opening' | 'sliding' | 'revealed'
  selectedStickerId: null,
  draft: defaultDraft(),
};

function defaultDraft() {
  return {
    note: '',
    authorName: '',
    visibility: 'public', // 'public' | 'private'
    recipientPublicId: '',
    recipientLabel: '',
    shape: 'rectangle',
    design: {
      headerStyle: 'cover',
      headerText: 'HAPPY NEW YEAR',
      bgColor: '#FFFFFF', // Simple WHITE default cover!
      borderStyle: 'solid',
      fontFamily: 'editorial',
    },
    stickers: [
      { id: 'init-1', emoji: 'sparkle-gold', x: 80, y: 16, scale: 0.9, rotate: 0 },
      { id: 'init-2', emoji: 'champagne', x: 20, y: 82, scale: 0.9, rotate: -6 },
    ],
  };
}

const PLAYLIST = [
  'As It Was (Instrumental).mp3',
  'The Weeknd - Blinding Lights (Official Instrumental).mp3',
  'Justice - Flower In A Hurricane (Instrumental).mp3',
];

const SPEAKER_ON_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const SPEAKER_OFF_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';

const music = {
  audio: null,
  trackIndex: 0,
  hasStartedOnce: false,
  muted: false,
  playing: false,
  waitingForGesture: false,
  controlsOpen: false,
  startTimer: null,
  popupTimer: null,
  gestureListener: null,
};

function songNameFromFile(fileName) {
  return String(fileName || '').replace(/\.mp3$/i, '');
}

let fx = null;
let toastTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  fx = new FxEngine();

  const unlockOnce = () => {
    sfx.unlock();
    document.removeEventListener('pointerdown', unlockOnce);
  };
  document.addEventListener('pointerdown', unlockOnce, { passive: true });

  $('celeb-note-text').textContent = APP_CONFIG.celebrationNote;
  // Start 10s intro IMMEDIATELY at 0ms while clock sync & Firebase load in background
  startFirstVisitIntro();
  initMusicPlayer();
  buildCoverAndFontPickers();
  buildStickerPicker();
  bindEvents();
  setupScrollObserver();

  // Paint countdown immediately without blocking on network/Firebase
  updateLockUI();
  setInterval(tickClock, 200);

  // Re-sync clock every 60s and immediately when tab returns from background
  setInterval(() => {
    syncServerClock().then(() => {
      updateLockUI();
      tickClock();
    });
  }, 60_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      syncServerClock().then(() => {
        updateLockUI();
        tickClock();
      });
    }
  });

  // Run NTP-style server clock sync and Firebase initialization in parallel
  const [, initOutcome] = await Promise.allSettled([
    syncServerClock(),
    dataService.init(),
  ]);

  if (getSyncedNow() >= NEW_YEAR_TARGET_MS) {
    state.hasCelebrated = true;
    $('midnight-banner')?.classList.remove('hidden');
    updateLockUI();
    tickClock();
    if (initOutcome.status === 'fulfilled' && initOutcome.value?.user) {
      refreshUserQuota();
    }
  } else {
    // Safety fallback if server clock is still before midnight
    if (state.introActive) {
      clearInterval(state.introTimer);
      state.introTimer = null;
      state.introActive = false;
      $('final-ten-overlay')?.classList.add('hidden');
      $('intro-skip-btn')?.classList.add('hidden');
    }
    updateLockUI();
    tickClock();
    await goToScreen('home');
    if (initOutcome.status === 'fulfilled' && initOutcome.value?.user) {
      refreshUserQuota();
    }
  }
});

/* ============================================================================
   UI HELPERS
   ============================================================================ */
function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
}

function initMusicPlayer() {
  const audio = $('bg-music-audio');
  if (!audio || !PLAYLIST.length) return;
  music.audio = audio;
  music.muted = false;
  music.trackIndex = 0;
  music.hasStartedOnce = false;
  music.playing = false;
  music.waitingForGesture = false;
  music.controlsOpen = false;
  sfx.setMuted(false);

  audio.volume = 0.72;
  audio.loop = false;

  audio.addEventListener('play', () => {
    music.hasStartedOnce = true;
    music.playing = true;
    music.waitingForGesture = false;
    updateCdPlayerUI();
  });

  audio.addEventListener('pause', () => {
    music.playing = false;
    updateCdPlayerUI();
  });

  audio.addEventListener('ended', () => {
    if (music.muted) return;
    music.trackIndex = (music.trackIndex + 1) % PLAYLIST.length;
    audio.src = `./audio/${encodeURIComponent(PLAYLIST[music.trackIndex])}`;
    audio.play().catch(() => {
      music.playing = false;
      music.waitingForGesture = true;
      updateCdPlayerUI();
    });
    if (music.controlsOpen) {
      showCdControls('Now playing', songNameFromFile(PLAYLIST[music.trackIndex]), false, 7000);
    }
  });

  audio.addEventListener('error', () => {
    music.playing = false;
    updateCdPlayerUI();
  });

  updateCdPlayerUI();
  clearTimeout(music.startTimer);
  music.startTimer = setTimeout(() => {
    if (!music.muted && !music.playing) startMusicPlayback({ showPopup: false });
  }, 3000);
}

function attachMusicGestureFallback() {
  if (music.gestureListener) return;
  const onFirstGesture = (ev) => {
    if (ev.target?.closest?.('.cd-player-wrap')) return;
    removeMusicGestureFallback();
    if (!music.muted && !music.playing) {
      startMusicPlayback({ showPopup: false });
    }
  };
  music.gestureListener = onFirstGesture;
  document.addEventListener('pointerdown', onFirstGesture, { passive: true });
}

function removeMusicGestureFallback() {
  if (!music.gestureListener) return;
  document.removeEventListener('pointerdown', music.gestureListener);
  music.gestureListener = null;
}

function startMusicPlayback({ showPopup = false } = {}) {
  if (!music.audio || !PLAYLIST.length || music.muted) return;
  const targetSrc = `./audio/${encodeURIComponent(PLAYLIST[music.trackIndex])}`;
  if (!music.audio.src || !music.audio.src.endsWith(encodeURIComponent(PLAYLIST[music.trackIndex]))) {
    music.audio.src = targetSrc;
  }
  const p = music.audio.play();
  if (p && typeof p.then === 'function') {
    p.then(() => {
      music.hasStartedOnce = true;
      music.playing = true;
      music.waitingForGesture = false;
      removeMusicGestureFallback();
      updateCdPlayerUI();
      if (showPopup) {
        showCdControls('Now playing', songNameFromFile(PLAYLIST[music.trackIndex]), false, 7000);
      }
    }).catch(() => {
      music.playing = false;
      music.waitingForGesture = true;
      attachMusicGestureFallback();
      updateCdPlayerUI();
    });
  }
}

function showCdControls(tagText, mainText, isMutedNote = false, hideAfterMs = 7000) {
  const popup = $('cd-song-popup');
  const tag = $('cd-song-tag');
  const name = $('cd-song-name');
  const muteBtn = $('cd-mute-btn');
  music.controlsOpen = true;

  if (muteBtn) muteBtn.classList.remove('hidden');
  if (popup && tag && name) {
    tag.textContent = tagText;
    name.textContent = mainText;
    popup.classList.toggle('is-muted-note', isMutedNote);
    popup.classList.remove('hidden');
  }

  updateCdPlayerUI();
  clearTimeout(music.popupTimer);
  music.popupTimer = setTimeout(() => {
    hideCdControls();
  }, hideAfterMs);
}

function hideCdControls() {
  const popup = $('cd-song-popup');
  const muteBtn = $('cd-mute-btn');
  if (popup) popup.classList.add('hidden');
  if (muteBtn) muteBtn.classList.add('hidden');
  music.controlsOpen = false;
  clearTimeout(music.popupTimer);
  updateCdPlayerUI();
}

function updateCdPlayerUI() {
  const btn = $('cd-player-btn');
  const muteBtn = $('cd-mute-btn');
  const muteIcon = $('cd-mute-icon');
  if (btn) {
    const activeSpin = music.playing && !music.muted;
    btn.classList.toggle('is-playing', activeSpin);
    btn.classList.toggle('is-muted', music.muted);
    btn.setAttribute('aria-label', 'Change song');
  }
  if (muteBtn) {
    muteBtn.classList.toggle('is-muted', music.muted);
    muteBtn.setAttribute('aria-pressed', String(music.muted));
    muteBtn.setAttribute('aria-label', music.muted ? 'Unmute music' : 'Mute music');
  }
  if (muteIcon) {
    muteIcon.innerHTML = music.muted ? SPEAKER_OFF_SVG : SPEAKER_ON_SVG;
  }
}

function handleCdPlayerClick() {
  if (!music.audio || !PLAYLIST.length) return;
  clearTimeout(music.startTimer);
  sfx.unlock();

  // Clicking the disc switches to the next song (starts track 0 first if never played yet)
  if (music.hasStartedOnce) {
    music.trackIndex = (music.trackIndex + 1) % PLAYLIST.length;
    music.audio.src = `./audio/${encodeURIComponent(PLAYLIST[music.trackIndex])}`;
  }

  music.muted = false;
  sfx.setMuted(false);
  sfx.tap(1.18);
  const title = songNameFromFile(PLAYLIST[music.trackIndex]);
  showCdControls('Now playing', title, false, 7000);
  startMusicPlayback({ showPopup: false });
}

function handleCdMuteClick() {
  if (!music.audio || !PLAYLIST.length) return;
  clearTimeout(music.startTimer);
  sfx.unlock();

  if (!music.muted) {
    music.muted = true;
    sfx.setMuted(true);
    removeMusicGestureFallback();
    music.audio.pause();
    music.playing = false;
    showCdControls('Muted', 'Tap button or disc to resume', true, 7000);
  } else {
    music.muted = false;
    sfx.setMuted(false);
    sfx.tap(1.12);
    const title = songNameFromFile(PLAYLIST[music.trackIndex]);
    showCdControls('Now playing', title, false, 7000);
    startMusicPlayback({ showPopup: false });
  }
}

async function refreshUserQuota() {
  if (!dataService.currentUser) {
    state.userCardCount = 0;
    state.likedCardIds = new Set();
    $('user-quota-pill').classList.add('hidden');
    $('logout-btn').classList.add('hidden');
    return;
  }
  try {
    const [cnt, liked] = await Promise.all([
      dataService.getUserCardCount(),
      dataService.getLikedCardIds(),
    ]);
    state.userCardCount = cnt;
    state.likedCardIds = liked;
  } catch {
    state.userCardCount = 0;
    state.likedCardIds = new Set();
  }
  $('user-quota-pill').textContent = `${state.userCardCount} sent`;
  $('user-quota-pill').classList.remove('hidden');
  $('wizard-quota-badge').textContent = `${state.userCardCount} sent`;
  if ($('inbox-quota-pill')) {
    $('inbox-quota-pill').textContent = `${state.userCardCount} sent`;
  }
  if ($('inbox-my-id')) {
    $('inbox-my-id').textContent = dataService.currentUser.publicId || 'NY27-----';
  }
  $('logout-btn').classList.remove('hidden');
}

/* ============================================================================
   NAVIGATION
   ============================================================================ */
function getSyncedNow() {
  if (state.clockSynced && typeof performance !== 'undefined') {
    return state.syncedBaseServerMs + (performance.now() - state.syncedBasePerfMs);
  }
  return Date.now() + state.clockOffsetMs;
}

async function fetchEdgeTimeSample(sampleIdx) {
  const sep = window.location.pathname.includes('?') ? '&' : '?';
  const url = `${window.location.origin}${window.location.pathname}${sep}_sync=${Date.now()}-${sampleIdx}`;
  const t0 = performance.now();
  const wall0 = Date.now();
  const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
  const t1 = performance.now();
  const dateHdr = res.headers.get('Date');
  if (!dateHdr) return null;
  const parsedMs = new Date(dateHdr).getTime();
  if (!Number.isFinite(parsedMs)) return null;
  const rtt = Math.max(0, t1 - t0);
  // HTTP Date headers have 1-second integer precision; +500ms centers the error within ±0.5s
  const estServerMsAtT1 = parsedMs + 500 + rtt / 2;
  return {
    rtt,
    serverMs: estServerMsAtT1,
    perfMs: t1,
    offsetMs: estServerMsAtT1 - (wall0 + rtt),
  };
}

async function syncServerClock() {
  if (!window.location.protocol.startsWith('http')) {
    state.clockSyncPending = false;
    return;
  }
  let best = null;
  try {
    for (let i = 0; i < 3; i++) {
      try {
        const sample = await fetchEdgeTimeSample(i);
        if (sample && (!best || sample.rtt < best.rtt)) {
          best = sample;
        }
      } catch {
        // Ignore individual transient sample failure
      }
    }
    if (best) {
      state.syncedBaseServerMs = best.serverMs;
      state.syncedBasePerfMs = best.perfMs;
      state.clockOffsetMs = best.offsetMs;
      state.clockSynced = true;
    }
  } finally {
    if (!state.didInitialSync) {
      state.didInitialSync = true;
      if (getSyncedNow() >= NEW_YEAR_TARGET_MS) {
        state.hasCelebrated = true;
      }
    }
    state.clockSyncPending = false;
  }

  // If server clock confirms it is still before midnight, force-lock even if phone clock was ahead
  if (getSyncedNow() < NEW_YEAR_TARGET_MS && state.hasCelebrated) {
    state.hasCelebrated = false;
    $('celebration-modal')?.classList.add('hidden');
    $('midnight-banner')?.classList.add('hidden');
    if (state.screen !== 'home') goToScreen('home');
  }
}

function isWallUnlocked() {
  if (state.clockSyncPending) return false;
  return state.hasCelebrated || getSyncedNow() >= NEW_YEAR_TARGET_MS;
}

function updateLockUI() {
  const unlocked = isWallUnlocked();
  const badgeText = $('countdown-badge-text');
  if (badgeText) {
    badgeText.textContent = unlocked ? 'Welcome to 2027' : 'Coming Soon';
  }

  const scrollBtn = $('scroll-down-cta');
  const scrollLabel = $('scroll-cta-label');
  const scrollIcon = $('scroll-cta-icon');
  if (scrollBtn && scrollLabel && scrollIcon) {
    scrollBtn.classList.toggle('is-locked', !unlocked);
    scrollBtn.setAttribute(
      'aria-label',
      unlocked ? 'Scroll down to send a greeting card' : 'Send greeting card (locked until 12:00 AM IST, 1st January 2027)'
    );
    scrollLabel.textContent = unlocked ? 'Scroll to send a card' : 'Send greeting card';
    scrollIcon.innerHTML = unlocked ? ARROW_DOWN_SVG : LOCK_ICON_SVG;
  }

  const sendBtn = $('send-card-btn');
  if (sendBtn) {
    sendBtn.classList.toggle('is-locked', !unlocked);
    sendBtn.textContent = unlocked
      ? 'Send your greeting card'
      : 'Locked · Unlocks 12:00 AM IST';
  }

  const browseBtn = $('browse-wall-btn');
  if (browseBtn) {
    browseBtn.classList.toggle('is-locked', !unlocked);
  }

  const lockNote = $('lock-status-note');
  if (lockNote) {
    lockNote.classList.toggle('hidden', unlocked);
  }
}

async function goToScreen(target) {
  if (target === 'mycards') target = 'inbox';

  if ((target === 'postbox' || target === 'create' || target === 'inbox' || target === 'drafts' || target === 'sent') && !isWallUnlocked()) {
    sfx.error();
    showToast(LOCK_MESSAGE);
    return;
  }

  if ((target === 'create' || target === 'inbox' || target === 'drafts' || target === 'sent') && !dataService.currentUser) {
    state.pendingRouteAfterLogin = target;
    openLoginModal();
    return;
  }

  state.screen = target;
  $('screen-home').classList.toggle('active', target === 'home');
  $('screen-postbox').classList.toggle('active', target === 'postbox');
  $('screen-inbox').classList.toggle('active', target === 'inbox');
  $('screen-drafts').classList.toggle('active', target === 'drafts');
  $('screen-sent')?.classList.toggle('active', target === 'sent');
  $('screen-create').classList.toggle('active', target === 'create');
  $('bottom-nav').classList.toggle('hidden', target === 'home');
  $('top-home-btn')?.classList.toggle('hidden', target === 'home');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const navTarget = target === 'drafts' || target === 'sent' ? 'inbox' : target;
    btn.classList.toggle('active', btn.dataset.nav === navTarget);
  });

  window.scrollTo({ top: 0, behavior: 'instant' });

  if (target === 'postbox') {
    $('wall-heading').textContent = 'Post Box';
    $('wall-sub').textContent = 'Ranked by likes · tap any cover to open';
    await refreshUserQuota();
    await loadWall({ reset: true });
  }

  if (target === 'inbox') {
    await refreshUserQuota();
    await loadInbox();
  }

  if (target === 'drafts') {
    await refreshUserQuota();
    await loadInbox();
    renderDraftsWall();
  }

  if (target === 'sent') {
    await refreshUserQuota();
    await loadInbox();
    renderSentWall();
  }

  if (target === 'create') {
    await refreshUserQuota();
    syncDestinationUI();
    setWizardStep(state.wizardStep);
  }
}

/* ============================================================================
   COUNTDOWN & CELEBRATION
   ============================================================================ */
function pad2(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function updateFlipUnit(unit, val) {
  if (state.lastClockValues[unit] === val) return;
  state.lastClockValues[unit] = val;
  const card = document.querySelector(`.flip-card[data-unit="${unit}"]`);
  if (!card) return;
  card.querySelectorAll('span').forEach((sp) => {
    sp.textContent = val;
  });
  card.classList.remove('is-flipping');
  void card.offsetWidth;
  card.classList.add('is-flipping');
}

function hasSeenFirstVisitIntro() {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markFirstVisitIntroSeen() {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    // ignore
  }
}

function finishFirstVisitIntro() {
  if (!state.introActive) return;
  clearInterval(state.introTimer);
  state.introTimer = null;
  state.introActive = false;
  state.introNoteShown = true;
  markFirstVisitIntroSeen();
  $('intro-skip-btn')?.classList.add('hidden');
  $('final-ten-overlay')?.classList.add('hidden');
  showCelebrationPopup(true);
}

function startFirstVisitIntro() {
  if (state.introActive) return;
  state.introActive = true;
  let remaining = 10;

  const overlay = $('final-ten-overlay');
  const badge = $('final-ten-badge');
  const kicker = $('final-ten-kicker');
  const numEl = $('final-ten-number');
  const skipBtn = $('intro-skip-btn');

  if (badge) badge.textContent = 'WELCOME TO 2027';
  if (kicker) kicker.textContent = 'Starting celebration in';
  if (numEl) {
    numEl.textContent = String(remaining);
    numEl.classList.remove('pulse');
    void numEl.offsetWidth;
    numEl.classList.add('pulse');
  }
  if (skipBtn) skipBtn.classList.remove('hidden');
  if (overlay) overlay.classList.remove('hidden');
  sfx.tick(remaining);

  clearInterval(state.introTimer);
  state.introTimer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      finishFirstVisitIntro();
      return;
    }
    if (numEl) {
      numEl.textContent = String(remaining);
      numEl.classList.remove('pulse');
      void numEl.offsetWidth;
      numEl.classList.add('pulse');
    }
    sfx.tick(remaining);
  }, 1000);
}

function tickClock() {
  if (state.introActive) return;
  const nowMs = getSyncedNow();
  const isPost2027 = nowMs >= NEW_YEAR_TARGET_MS || state.hasCelebrated;
  const kicker = $('clock-kicker');
  const flipClock = $('flip-clock');

  // After midnight 2027, switch the clock to count down live to 2028!
  if (isPost2027 && !state.clockSyncPending) {
    if (!state.hasCelebrated) {
      state.hasCelebrated = true;
      $('midnight-banner')?.classList.remove('hidden');
      updateLockUI();
      showCelebrationPopup(true);
    }
    const diff2028 = Math.max(0, NEXT_YEAR_TARGET_MS - nowMs);
    const totalSec28 = Math.ceil(diff2028 / 1000);
    const d28 = Math.floor(totalSec28 / 86400);
    const h28 = Math.floor((totalSec28 % 86400) / 3600);
    const m28 = Math.floor((totalSec28 % 3600) / 60);
    const s28 = totalSec28 % 60;

    if (kicker) {
      kicker.textContent = 'Countdown to 2028';
      kicker.classList.remove('hidden');
    }
    if (flipClock) {
      flipClock.classList.remove('hidden');
      flipClock.classList.add('is-2028');
      flipClock.setAttribute('aria-label', 'Countdown to January 1, 2028');
    }
    $('final-ten-overlay')?.classList.add('hidden');
    updateFlipUnit('days', pad2(d28));
    updateFlipUnit('hours', pad2(h28));
    updateFlipUnit('minutes', pad2(m28));
    updateFlipUnit('seconds', pad2(s28));
    return;
  }

  const diff = NEW_YEAR_TARGET_MS - nowMs;
  if (diff <= 0) return;

  if (kicker) kicker.textContent = 'Countdown to 2027';
  if (flipClock) {
    flipClock.classList.remove('is-2028');
    flipClock.setAttribute('aria-label', 'Countdown to January 1, 2027');
  }

  const totalSec = Math.ceil(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (totalSec <= 10) {
    $('flip-clock').classList.add('hidden');
    $('final-ten-overlay').classList.remove('hidden');
    if (state.lastTickSec !== totalSec) {
      state.lastTickSec = totalSec;
      const numEl = $('final-ten-number');
      numEl.textContent = String(totalSec);
      numEl.classList.remove('pulse');
      void numEl.offsetWidth;
      numEl.classList.add('pulse');
      sfx.tick(totalSec);
    }
  } else {
    $('flip-clock').classList.remove('hidden');
    $('final-ten-overlay').classList.add('hidden');
    updateFlipUnit('days', pad2(days));
    updateFlipUnit('hours', pad2(hours));
    updateFlipUnit('minutes', pad2(minutes));
    updateFlipUnit('seconds', pad2(seconds));
  }
}

function showCelebrationPopup(playAudio = true) {
  $('final-ten-overlay').classList.add('hidden');
  updateLockUI();
  $('celebration-modal').classList.remove('hidden');
  fx.fireworksShow();
  if (playAudio) sfx.fireworks();
}

/* ============================================================================
   EMAIL-ONLY LOGIN
   ============================================================================ */
function openLoginModal() {
  $('login-error').textContent = '';
  $('login-status-msg').classList.add('hidden');
  $('login-modal').classList.remove('hidden');
  setTimeout(() => $('login-email-input').focus(), 120);
}

function closeLoginModal() {
  $('login-modal').classList.add('hidden');
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  const email = $('login-email-input').value.trim().toLowerCase();
  if (!isValidEmail(email)) {
    sfx.error();
    $('login-error').textContent = 'Please enter a valid email address.';
    return;
  }
  $('login-error').textContent = '';
  $('login-submit-btn').disabled = true;

  try {
    const res = await dataService.sendEmailLogin(email);
    if (res.status === 'signed_in') {
      sfx.success();
      closeLoginModal();
      await refreshUserQuota();
      const next = state.pendingRouteAfterLogin || 'postbox';
      state.pendingRouteAfterLogin = null;
      await goToScreen(next);
      const uid = res.user?.uid || '';
      const welcomeKey = `hello2027_welcomed_${uid}`;
      let alreadyWelcomed = false;
      try {
        alreadyWelcomed = Boolean(uid) && localStorage.getItem(welcomeKey) === '1';
      } catch {
        alreadyWelcomed = false;
      }
      if (!alreadyWelcomed && !state.introNoteShown) {
        try {
          if (uid) localStorage.setItem(welcomeKey, '1');
        } catch {
          // ignore
        }
        state.hasCelebrated = true;
        showCelebrationPopup(true);
      } else {
        if (!alreadyWelcomed && uid) {
          try {
            localStorage.setItem(welcomeKey, '1');
          } catch {
            // ignore
          }
        }
        showToast(`Signed in! Your ID: ${res.user?.publicId || 'ready'}`);
      }
    } else {
      sfx.success();
      const s = $('login-status-msg');
      s.textContent = 'Sign-in link sent! Open your email inbox to enter.';
      s.classList.remove('hidden');
    }
  } catch (err) {
    sfx.error();
    $('login-error').textContent = err.message || 'Could not sign in.';
  } finally {
    $('login-submit-btn').disabled = false;
  }
}

/* ============================================================================
   POST BOX WALL (RANKED BY LIKES) & INBOX (BIG RED POST BOX)
   ============================================================================ */
async function loadWall({ reset = false } = {}) {
  if (state.loadingMore) return;
  state.loadingMore = true;

  try {
    const res = await dataService.fetchWallPage({ reset });
    state.wallHasMore = res.hasMore;

    const wall = $('card-wall');
    if (reset) {
      state.wallCards = res.cards;
      wall.textContent = '';
    } else {
      state.wallCards = [...state.wallCards, ...res.cards];
    }

    const count = state.wallCards.length;
    $('wall-count-pill').textContent = `${count}${state.wallHasMore ? '+' : ''} ${count === 1 ? 'card' : 'cards'}`;
    $('wall-empty').classList.toggle('hidden', count > 0);
    $('wall-empty-text').textContent = 'No public cards yet. Be the first to post!';

    res.cards.forEach((card) => wall.appendChild(createWallCardSlot(card)));
    $('load-more-btn').classList.toggle('hidden', !state.wallHasMore);
  } catch (err) {
    showToast(err.message || 'Could not load cards');
  } finally {
    state.loadingMore = false;
  }
}

async function handleToggleLike(card, btnEl) {
  if (!dataService.currentUser) {
    showToast('Sign in with your email to like a note.');
    return;
  }
  if ((card.visibility || 'public') !== 'public') return;

  try {
    const res = await dataService.toggleLike(card);
    card.likeCount = res.likeCount;
    if (res.liked) state.likedCardIds.add(card.id);
    else state.likedCardIds.delete(card.id);
    sfx.tap(res.liked ? 1.3 : 0.9);

    if (btnEl) {
      btnEl.classList.toggle('liked', res.liked);
      const heart = btnEl.querySelector('.like-heart');
      const count = btnEl.querySelector('.like-count');
      if (heart) heart.textContent = res.liked ? '♥' : '♡';
      if (count) count.textContent = String(res.likeCount);
    }

    if (state.openedCard && state.openedCard.id === card.id) {
      syncModalLikeUI(card);
    }

    // Re-rank wall immediately by likes descending
    if (state.screen === 'postbox') {
      state.wallCards.sort((a, b) => {
        const diff = Number(b.likeCount || 0) - Number(a.likeCount || 0);
        if (diff !== 0) return diff;
        return Number(b.createdAt || 0) - Number(a.createdAt || 0);
      });
      const wall = $('card-wall');
      wall.textContent = '';
      state.wallCards.forEach((c) => wall.appendChild(createWallCardSlot(c)));
    }
  } catch (err) {
    sfx.error();
    showToast(err.message || 'Could not update like.');
  }
}

function createWallCardSlot(card) {
  const slot = document.createElement('div');
  slot.className = 'wall-card-slot';
  slot.setAttribute('role', 'button');
  slot.setAttribute('tabindex', '0');

  if (card.id === state.highlightCardId) {
    slot.classList.add('pop-new');
    const nb = document.createElement('span');
    nb.className = 'wall-new-badge';
    nb.textContent = '✦ NEW';
    slot.appendChild(nb);
    setTimeout(() => { state.highlightCardId = null; }, 1200);
  } else if (card.hidden) {
    const hb = document.createElement('span');
    hb.className = 'wall-hidden-badge';
    hb.textContent = 'HIDDEN';
    slot.appendChild(hb);
  }

  slot.appendChild(renderGreetingCard(card, { mode: 'cover', compact: true }));

  const footer = document.createElement('div');
  footer.className = 'wall-card-footer';

  const topRow = document.createElement('div');
  topRow.className = 'wall-footer-top';
  const author = document.createElement('span');
  author.className = 'wall-author-tag';
  author.textContent = card.authorName || 'Friend';
  const time = document.createElement('span');
  time.className = 'wall-time-tag';
  time.textContent = relativeTime(card.createdAt);
  topRow.append(author, time);

  const bottomRow = document.createElement('div');
  bottomRow.className = 'wall-footer-bottom';
  const idChip = document.createElement('span');
  idChip.className = 'wall-id-chip';
  idChip.textContent = card.authorPublicId || 'NY27-GUEST';

  const isLiked = state.likedCardIds.has(card.id);
  const likeBtn = document.createElement('button');
  likeBtn.type = 'button';
  likeBtn.className = `wall-like-btn${isLiked ? ' liked' : ''}`;
  likeBtn.setAttribute('aria-label', isLiked ? 'Unlike note' : 'Like note');
  const heart = document.createElement('span');
  heart.className = 'like-heart';
  heart.textContent = isLiked ? '♥' : '♡';
  const count = document.createElement('span');
  count.className = 'like-count';
  count.textContent = String(Number(card.likeCount || 0));
  likeBtn.append(heart, count);
  likeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleToggleLike(card, likeBtn);
  });

  bottomRow.append(idChip, likeBtn);
  footer.append(topRow, bottomRow);
  slot.appendChild(footer);

  slot.addEventListener('click', () => openCardModal(card));
  slot.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openCardModal(card);
    }
  });
  return slot;
}

async function loadInbox() {
  try {
    state.inboxData = await dataService.fetchInbox();
    updatePostBoxState();
  } catch (err) {
    showToast(err.message || 'Could not load Inbox.');
  }
}

function getActiveMails() {
  const seen = dataService.getSeenMailIds();
  return state.inboxData.received.filter((c) => !seen.has(c.id));
}

function getDraftMails() {
  const seen = dataService.getSeenMailIds();
  return state.inboxData.received.filter((c) => seen.has(c.id));
}

function updatePostBoxState() {
  const unseenCount = getActiveMails().length;
  const draftCount = getDraftMails().length;
  const btn = $('inbox-postbox-btn');
  const badge = $('inbox-mail-badge');
  const hint = $('inbox-mail-hint');
  if (!btn || !badge || !hint) return;

  const level = unseenCount >= 2 ? '2' : unseenCount === 1 ? '1' : '0';
  btn.dataset.mailLevel = level;
  btn.setAttribute(
    'aria-label',
    unseenCount > 0
      ? `Open ${unseenCount} new greeting card${unseenCount === 1 ? '' : 's'} in your red post box`
      : 'No mail in your red post box'
  );

  badge.textContent = String(unseenCount);
  badge.classList.toggle('hidden', unseenCount === 0);

  if (unseenCount === 0) {
    hint.textContent = 'No mail';
  } else if (unseenCount === 1) {
    hint.textContent = '1 new mail · tap the post box!';
  } else {
    hint.textContent = `${unseenCount} new mails · tap the post box!`;
  }

  if ($('inbox-drafts-count')) {
    $('inbox-drafts-count').textContent = String(draftCount);
  }
  if ($('env-drafts-count')) {
    $('env-drafts-count').textContent = String(draftCount);
  }
  if ($('inbox-sent-count')) {
    $('inbox-sent-count').textContent = String(state.inboxData.sent.length);
  }
}

function renderSentWall() {
  const sent = state.inboxData.sent || [];
  const wall = $('sent-wall');
  if (!wall) return;
  wall.textContent = '';

  if ($('sent-count-pill')) {
    $('sent-count-pill').textContent = `${sent.length} sent`;
  }
  if ($('sent-empty')) {
    $('sent-empty').classList.toggle('hidden', sent.length > 0);
  }

  sent.forEach((card) => {
    const slot = document.createElement('div');
    slot.className = 'wall-card-slot';
    slot.setAttribute('role', 'button');
    slot.setAttribute('tabindex', '0');

    slot.appendChild(renderGreetingCard(card, { mode: 'cover', compact: true }));

    const footer = document.createElement('div');
    footer.className = 'wall-card-footer';

    const topRow = document.createElement('div');
    topRow.className = 'wall-footer-top';
    const dest = document.createElement('span');
    dest.className = 'wall-author-tag';
    if (card.visibility === 'private') {
      dest.textContent = card.recipientLabel || card.recipientPublicId || 'Friend';
    } else {
      dest.textContent = 'Public Wall';
    }
    const time = document.createElement('span');
    time.className = 'wall-time-tag';
    time.textContent = relativeTime(card.createdAt);
    topRow.append(dest, time);

    const bottomRow = document.createElement('div');
    bottomRow.className = 'wall-footer-bottom';
    const idChip = document.createElement('span');
    idChip.className = 'wall-id-chip';
    if (card.visibility === 'private') {
      idChip.textContent = card.recipientPublicId || 'Private';
    } else {
      idChip.textContent = `♥ ${Number(card.likeCount || 0)}`;
    }
    const kindBadge = document.createElement('span');
    kindBadge.className = 'mail-kind-badge';
    kindBadge.textContent = card.visibility === 'private' ? 'Private' : 'Public';
    bottomRow.append(idChip, kindBadge);

    footer.append(topRow, bottomRow);
    slot.appendChild(footer);

    slot.addEventListener('click', () => openCardModal(card));
    slot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCardModal(card);
      }
    });
    wall.appendChild(slot);
  });
}

function renderDraftsWall() {
  const drafts = getDraftMails();
  const wall = $('drafts-wall');
  if (!wall) return;
  wall.textContent = '';

  $('drafts-count-pill').textContent = `${drafts.length} ${drafts.length === 1 ? 'card' : 'cards'}`;
  $('drafts-empty').classList.toggle('hidden', drafts.length > 0);

  drafts.forEach((card) => {
    const slot = document.createElement('div');
    slot.className = 'wall-card-slot';
    slot.setAttribute('role', 'button');
    slot.setAttribute('tabindex', '0');

    slot.appendChild(renderGreetingCard(card, { mode: 'cover', compact: true }));

    const footer = document.createElement('div');
    footer.className = 'wall-card-footer';

    const topRow = document.createElement('div');
    topRow.className = 'wall-footer-top';
    const author = document.createElement('span');
    author.className = 'wall-author-tag';
    author.textContent = card.authorName || 'Friend';
    const time = document.createElement('span');
    time.className = 'wall-time-tag';
    time.textContent = relativeTime(card.createdAt);
    topRow.append(author, time);

    const bottomRow = document.createElement('div');
    bottomRow.className = 'wall-footer-bottom';
    const idChip = document.createElement('span');
    idChip.className = 'wall-id-chip';
    idChip.textContent = card.authorPublicId || 'NY27-GUEST';
    const draftTag = document.createElement('span');
    draftTag.className = 'mail-kind-badge';
    draftTag.textContent = 'Draft';
    bottomRow.append(idChip, draftTag);

    footer.append(topRow, bottomRow);
    slot.appendChild(footer);

    slot.addEventListener('click', () => openCardModal(card));
    slot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCardModal(card);
      }
    });
    wall.appendChild(slot);
  });
}

let envSlideTimer = null;
let envRevealTimer = null;

function clearEnvTimers() {
  clearTimeout(envSlideTimer);
  clearTimeout(envRevealTimer);
}

function openEnvelopeModal() {
  const unseen = getActiveMails();
  state.envQueue = [...unseen];
  state.envIndex = 0;
  renderCurrentEnvelope();
  $('envelope-modal').classList.remove('hidden');
  sfx.tap(unseen.length ? 1.1 : 0.95);
}

function renderCurrentEnvelope() {
  clearEnvTimers();
  const draftCount = getDraftMails().length;
  const draftsBtn = $('env-drafts-btn');
  if (draftsBtn) {
    draftsBtn.innerHTML = `Drafts (<span id="env-drafts-count">${draftCount}</span>)`;
  }

  const card = state.envQueue[state.envIndex];
  const emptyState = $('env-empty-state');
  const actor = $('env-actor');
  const stageCard = $('env-stage-card');
  const footer = document.querySelector('.env-footer');
  const actionBtn = $('env-action-btn');

  // Empty state INSIDE the box when there is no unseen mail
  if (!card) {
    if (emptyState) emptyState.classList.remove('hidden');
    if (actor) actor.classList.add('hidden');
    if (stageCard) {
      stageCard.classList.add('hidden');
      stageCard.classList.remove('is-shown');
    }
    if (footer) footer.classList.add('hidden');
    if (actionBtn) {
      actionBtn.textContent = '×';
      actionBtn.classList.add('is-close');
      actionBtn.setAttribute('aria-label', 'Close mail box');
    }
    return;
  }

  if (emptyState) emptyState.classList.add('hidden');
  if (actor) actor.classList.remove('hidden');
  if (footer) footer.classList.remove('hidden');

  // Top-right button: "Next →" while more unseen mails remain, "×" on the last one!
  const hasMoreAfter = state.envIndex < state.envQueue.length - 1;
  if (actionBtn) {
    if (hasMoreAfter) {
      actionBtn.textContent = 'Next →';
      actionBtn.classList.remove('is-close');
      actionBtn.setAttribute('aria-label', 'Mark seen and view next mail');
    } else {
      actionBtn.textContent = '×';
      actionBtn.classList.add('is-close');
      actionBtn.setAttribute('aria-label', 'Close mail box');
    }
  }

  state.envState = 'sealed';
  actor.classList.remove('is-opening', 'is-sliding', 'is-leaving');
  stageCard.classList.add('hidden');
  stageCard.classList.remove('is-shown');

  const coverHost = $('env-card-cover-host');
  const stageHost = $('env-stage-card-host');
  coverHost.textContent = '';
  stageHost.textContent = '';
  coverHost.appendChild(renderGreetingCard(card, { mode: 'cover', compact: false }));
  stageHost.appendChild(renderGreetingCard(card, { mode: 'cover', compact: false }));

  $('env-from-folder-label').textContent = 'From';
  $('env-from-name').textContent = card.authorName || 'Friend';
  $('env-from-id').textContent = card.authorPublicId || 'NY27-GUEST';

  const dedEl = $('env-from-dedication');
  if (card.recipientLabel) {
    dedEl.textContent = card.recipientLabel;
    dedEl.classList.remove('hidden');
  } else {
    dedEl.textContent = '';
    dedEl.classList.add('hidden');
  }

  $('env-action-hint').textContent = 'Tap the envelope to open it';
}

function handleEnvActionBtn() {
  const current = state.envQueue[state.envIndex];
  if (current) {
    dataService.markMailSeen(current.id);
    updatePostBoxState();
  }

  const hasMoreAfter = state.envIndex < state.envQueue.length - 1;
  if (hasMoreAfter) {
    sfx.tap(1.1);
    state.envIndex += 1;
    renderCurrentEnvelope();
  } else {
    sfx.tap(0.95);
    closeEnvelopeModal();
    updatePostBoxState();
  }
}

function triggerEnvelopeOpen() {
  if (state.envState !== 'sealed') return;
  state.envState = 'opening';
  sfx.cardOpen();

  const actor = $('env-actor');
  const stageCard = $('env-stage-card');
  $('env-action-hint').textContent = 'Opening envelope...';

  // Stage 2: Pop wax seal & swing top flap open cleanly
  actor.classList.add('is-opening');

  // Stage 3: Smoothly glide card cover straight UP out of the clipped pocket
  envSlideTimer = setTimeout(() => {
    state.envState = 'sliding';
    actor.classList.add('is-sliding');
  }, 320);

  // Stage 4: Drop envelope away & settle standalone Card Cover dead center!
  envRevealTimer = setTimeout(() => {
    actor.classList.add('is-leaving');
    stageCard.classList.remove('hidden');
    requestAnimationFrame(() => {
      stageCard.classList.add('is-shown');
    });
    state.envState = 'revealed';
    $('env-action-hint').textContent = 'Tap the card to open & read the note';
    fx.confettiBurst(0.5, 0.36, 22);
  }, 980);
}

function openRevealedCardNote() {
  const card = state.envQueue[state.envIndex];
  if (!card || state.envState !== 'revealed') return;
  // Automatically move mail to Drafts right after opening it!
  dataService.markMailSeen(card.id);
  updatePostBoxState();
  closeEnvelopeModal();
  openCardModal(card);
}

function closeEnvelopeModal() {
  clearEnvTimers();
  $('envelope-modal').classList.add('hidden');
  const actor = $('env-actor');
  const stageCard = $('env-stage-card');
  if (actor) actor.classList.remove('is-opening', 'is-sliding', 'is-leaving');
  if (stageCard) {
    stageCard.classList.add('hidden');
    stageCard.classList.remove('is-shown');
  }
  state.envState = 'sealed';
}

function setupScrollObserver() {
  if (!('IntersectionObserver' in window)) return;
  const obs = new IntersectionObserver(
    (entries) => {
      if (
        entries[0].isIntersecting &&
        state.wallHasMore &&
        !state.loadingMore &&
        state.screen === 'postbox'
      ) {
        loadWall({ reset: false });
      }
    },
    { rootMargin: '140px' }
  );
  obs.observe($('wall-sentinel'));
}

function syncModalLikeUI(card) {
  const btn = $('card-like-btn');
  const isPublic = (card.visibility || 'public') === 'public';
  btn.classList.toggle('hidden', !isPublic);
  if (!isPublic) return;
  const liked = state.likedCardIds.has(card.id);
  btn.classList.toggle('liked', liked);
  $('card-like-heart').textContent = liked ? '♥' : '♡';
  $('card-like-count').textContent = String(Number(card.likeCount || 0));
}

function openCardModal(card) {
  state.openedCard = card;
  state.cardModalOpenSide = true;
  sfx.cardOpen();

  const coverHost = $('card-open-cover');
  const insideHost = $('card-open-inside');
  coverHost.textContent = '';
  insideHost.textContent = '';
  coverHost.appendChild(renderGreetingCard(card, { mode: 'cover', compact: false }));
  insideHost.appendChild(renderGreetingCard(card, { mode: 'inside', compact: false }));

  $('card-open-author').textContent = `by ${card.authorName || 'Friend'}`;
  $('card-open-id').textContent = card.authorPublicId || 'NY27-GUEST';
  $('card-open-shape').textContent =
    card.visibility === 'private'
      ? `To ${card.recipientPublicId || 'Friend'}`
      : `${relativeTime(card.createdAt)} ago`;
  syncModalLikeUI(card);

  const isAdmin = dataService.isAdmin;
  $('card-admin-hide-btn').classList.toggle('hidden', !isAdmin || card.visibility === 'private');
  $('card-admin-hide-btn').textContent = card.hidden ? 'Unhide card' : 'Hide card';

  const inner = $('card-flip-inner');
  inner.classList.remove('is-open', 'is-closing', 'is-entering');
  $('card-open-modal').classList.remove('hidden');

  // Stage 1: Bring closed card smoothly forward
  requestAnimationFrame(() => {
    inner.classList.add('is-entering');
    // Stage 2: Hinge front cover OPEN along left spine like a real book!
    setTimeout(() => {
      inner.classList.add('is-open');
      // Fire subtle celebratory confetti around top edges so note text stays crystal clear!
      fx.confettiBurst(0.18, 0.22, 18);
      fx.confettiBurst(0.82, 0.22, 18);
    }, 340);
  });
}

function closeCardModal() {
  const inner = $('card-flip-inner');
  sfx.tap(0.85);
  // Reverse book flip: fold front cover shut first!
  inner.classList.remove('is-open');
  setTimeout(() => inner.classList.add('is-closing'), 360);
  setTimeout(() => {
    $('card-open-modal').classList.add('hidden');
    inner.classList.remove('is-entering', 'is-closing');
    state.openedCard = null;
  }, 640);
}

/* ============================================================================
   5-STEP WIZARD: WRITE -> SHAPE -> COVER COLOUR & 4 FONTS -> STICKERS ONLY -> PREVIEW
   ============================================================================ */
function buildCoverAndFontPickers() {
  const colorGrid = $('cover-color-grid');
  COVER_COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch-btn';
    b.dataset.bg = c.color;
    const dot = document.createElement('span');
    dot.className = 'swatch-dot';
    dot.style.backgroundColor = c.color;
    const label = document.createElement('span');
    label.textContent = c.label;
    b.append(dot, label);
    b.addEventListener('click', () => {
      sfx.tap(1.1);
      state.draft.design.bgColor = c.color;
      state.previewSide = 'cover';
      syncPickerActive();
      renderCreatorPreview();
    });
    colorGrid.appendChild(b);
  });

  const fontGrid = $('font-style-grid');
  FONT_STYLES.forEach((fs) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'font-btn';
    b.dataset.font = fs.id;
    const samp = document.createElement('span');
    samp.className = `font-sample font-sample-${fs.id}`;
    samp.textContent = fs.sample;
    const name = document.createElement('span');
    name.className = 'font-name';
    name.textContent = fs.label;
    b.append(samp, name);
    b.addEventListener('click', () => {
      sfx.tap(1.15);
      state.draft.design.fontFamily = fs.id;
      syncPickerActive();
      renderCreatorPreview();
    });
    fontGrid.appendChild(b);
  });

  syncPickerActive();
}

function syncPickerActive() {
  const d = state.draft.design;
  document.querySelectorAll('[data-bg]').forEach((b) =>
    b.classList.toggle('active', b.dataset.bg === d.bgColor)
  );
  document.querySelectorAll('[data-font]').forEach((b) =>
    b.classList.toggle('active', b.dataset.font === d.fontFamily)
  );
}

function buildStickerPicker() {
  const grid = $('sticker-picker-grid');
  STICKER_PACK.forEach((stk) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sticker-pick-btn';
    btn.setAttribute('aria-label', stk.label);
    btn.innerHTML = stk.svg;
    btn.addEventListener('click', () => addStickerToDraft(stk.id));
    grid.appendChild(btn);
  });
}

function addStickerToDraft(stickerId) {
  if (state.draft.stickers.length >= APP_CONFIG.maxStickers) {
    sfx.error();
    showToast(`Maximum ${APP_CONFIG.maxStickers} stickers per card!`);
    return;
  }
  sfx.tap(1.3);
  state.previewSide = 'cover';
  const id = `stk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  const spots = [
    { x: 78, y: 24 },
    { x: 24, y: 78 },
    { x: 26, y: 24 },
    { x: 76, y: 78 },
    { x: 18, y: 52 },
    { x: 82, y: 52 },
  ];
  const sp = spots[state.draft.stickers.length % spots.length];
  state.draft.stickers.push({
    id,
    emoji: stickerId,
    x: sp.x,
    y: sp.y,
    scale: 1.0,
    rotate: Math.round((Math.random() - 0.5) * 20),
  });
  state.selectedStickerId = id;
  renderCreatorPreview();
  syncSelectedStickerControls();
}

function syncSelectedStickerControls() {
  $('sticker-count-pill').textContent = `${state.draft.stickers.length} / ${APP_CONFIG.maxStickers}`;
  const sel = state.draft.stickers.find((s) => s.id === state.selectedStickerId);
  const panel = $('sticker-controls');
  if (!sel || state.wizardStep !== 3) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  $('selected-sticker-label').textContent = getStickerLabel(sel.emoji);
  $('sticker-size-slider').value = String(sel.scale);
  $('sticker-size-val').textContent = `${sel.scale.toFixed(1)}×`;
  $('sticker-rotate-slider').value = String(sel.rotate);
  $('sticker-rotate-val').textContent = `${sel.rotate}°`;
}

let activeDrag = null;
let pinchStartDist = null;
let pinchStartScale = 1;

function handleStickerPointerDown(e, stickerId, containerEl) {
  e.stopPropagation();
  e.currentTarget.setPointerCapture?.(e.pointerId);
  state.selectedStickerId = stickerId;
  activeDrag = { id: stickerId, rect: containerEl.getBoundingClientRect() };
  syncSelectedStickerControls();
  sfx.tap(1.2);
  document.querySelectorAll('#creator-live-card .gc-sticker').forEach((el) => {
    el.classList.toggle('selected', el.dataset.stickerId === stickerId);
  });
}

function setupStickerGestureListeners() {
  const host = $('creator-live-card');
  host.addEventListener('pointermove', (e) => {
    if (!activeDrag) return;
    const s = state.draft.stickers.find((item) => item.id === activeDrag.id);
    if (!s) return;
    const r = activeDrag.rect;
    s.x = Math.min(92, Math.max(8, ((e.clientX - r.left) / r.width) * 100));
    s.y = Math.min(92, Math.max(8, ((e.clientY - r.top) / r.height) * 100));
    const el = host.querySelector(`[data-sticker-id="${s.id}"]`);
    if (el) {
      el.style.left = `${s.x}%`;
      el.style.top = `${s.y}%`;
    }
  });
  const stop = () => { activeDrag = null; };
  host.addEventListener('pointerup', stop);
  host.addEventListener('pointercancel', stop);

  host.addEventListener(
    'touchstart',
    (e) => {
      if (state.wizardStep === 3 && e.touches.length === 2 && state.selectedStickerId) {
        const s = state.draft.stickers.find((item) => item.id === state.selectedStickerId);
        if (!s) return;
        pinchStartDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        pinchStartScale = s.scale;
      }
    },
    { passive: true }
  );

  host.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length === 2 && pinchStartDist && state.selectedStickerId) {
        e.preventDefault();
        const s = state.draft.stickers.find((item) => item.id === state.selectedStickerId);
        if (!s) return;
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        s.scale = Math.min(2.1, Math.max(0.55, +(pinchStartScale * (dist / pinchStartDist)).toFixed(2)));
        const el = host.querySelector(`[data-sticker-id="${s.id}"]`);
        if (el) {
          el.style.width = `${54 * s.scale}px`;
          el.style.height = `${54 * s.scale}px`;
        }
        syncSelectedStickerControls();
      }
    },
    { passive: false }
  );

  host.addEventListener('touchend', () => { pinchStartDist = null; });
}

function renderCreatorPreview() {
  $('preview-mode-label').textContent = state.previewSide === 'cover' ? 'Cover' : 'Inside';
  const host = $('creator-live-card');
  host.textContent = '';
  const allowDrag = state.wizardStep === 3 && state.previewSide === 'cover';
  host.appendChild(
    renderGreetingCard(state.draft, {
      mode: state.previewSide,
      compact: false,
      draggableStickers: allowDrag,
      selectedStickerId: allowDrag ? state.selectedStickerId : null,
      onStickerDown: handleStickerPointerDown,
    })
  );
  syncSelectedStickerControls();
}

function setWizardStep(step) {
  state.wizardStep = Math.max(1, Math.min(4, step));
  if (state.wizardStep === 3) state.previewSide = 'cover';

  document.querySelectorAll('.step-seg').forEach((seg) => {
    const n = Number(seg.dataset.step);
    seg.classList.toggle('active', n === state.wizardStep);
    seg.classList.toggle('done', n < state.wizardStep);
  });

  $('wizard-step-label').textContent = STEP_LABELS[state.wizardStep - 1];
  for (let i = 1; i <= 4; i++) {
    $(`wizard-step-${i}`).classList.toggle('active', i === state.wizardStep);
  }

  $('creator-preview-wrap').classList.toggle('hidden', state.wizardStep === 1);
  $('sticker-drag-hint').classList.toggle('hidden', state.wizardStep !== 3);
  $('wizard-next-btn').classList.toggle('hidden', state.wizardStep === 4);
  $('wizard-post-btn').classList.toggle('hidden', state.wizardStep !== 4);
  $('wizard-back-btn').textContent =
    state.wizardStep === 4 ? 'Edit' : state.wizardStep === 1 ? 'Wall' : 'Back';

  if (state.wizardStep > 1) renderCreatorPreview();
  syncSelectedStickerControls();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function syncDestinationUI() {
  const isFriend = state.draft.visibility === 'private';
  $('dest-public-btn').classList.toggle('active', !isFriend);
  $('dest-public-btn').setAttribute('aria-pressed', String(!isFriend));
  $('dest-friend-btn').classList.toggle('active', isFriend);
  $('dest-friend-btn').setAttribute('aria-pressed', String(isFriend));
  $('friend-fields').classList.toggle('hidden', !isFriend);
}

function validateStep1() {
  const note = cleanPlainText($('note-input').value, APP_CONFIG.maxNoteLength);
  const author = cleanPlainText($('author-input').value, APP_CONFIG.maxNameLength);
  let ok = true;
  $('note-error').textContent = '';
  $('author-error').textContent = '';
  $('recipient-error').textContent = '';

  if (state.draft.visibility === 'private') {
    const rawId = $('recipient-id-input').value.trim();
    const normId = normalizePublicId(rawId);
    const label = cleanPlainText($('recipient-label-input').value, APP_CONFIG.maxRecipientLabelLength);
    if (!normId || !isValidPublicIdFormat(rawId)) {
      $('recipient-error').textContent = "Enter your friend's valid ID (e.g. NY27-AB3CD).";
      ok = false;
    } else if (label && containsBadWord(label)) {
      $('recipient-error').textContent = 'Please keep the greeting line friendly.';
      ok = false;
    } else {
      state.draft.recipientPublicId = normId;
      state.draft.recipientLabel = label;
    }
  } else {
    state.draft.recipientPublicId = '';
    state.draft.recipientLabel = '';
  }

  if (!note) {
    $('note-error').textContent = 'Please write your inside note.';
    ok = false;
  } else if (containsBadWord(note)) {
    $('note-error').textContent = 'Please keep your note kind & friendly.';
    ok = false;
  }
  if (!author) {
    $('author-error').textContent = 'Please enter your name.';
    ok = false;
  } else if (containsBadWord(author)) {
    $('author-error').textContent = 'Please choose a friendly name.';
    ok = false;
  }
  if (!ok) {
    sfx.error();
    return false;
  }
  state.draft.note = note;
  state.draft.authorName = author;
  return true;
}

/* ============================================================================
   POSTING ANIMATION
   ============================================================================ */
async function handleConfirmPost() {
  if (state.isPosting) return;
  if (!validateStep1()) {
    setWizardStep(1);
    return;
  }

  state.isPosting = true;
  $('wizard-post-btn').disabled = true;

  const overlay = $('post-anim-overlay');
  const envelope = $('flying-envelope');
  const postbox = $('anim-postbox');
  const flap = $('anim-flap');
  const slotGlow = $('rpb-slot-glow');
  const shockwave = $('post-shockwave');
  const postedBanner = $('posted-banner');

  try {
    const saved = await dataService.createCard(state.draft);
    state.highlightCardId = saved.id;

    // Reset all realistic animation states
    postedBanner.classList.add('hidden');
    envelope.classList.remove('go');
    postbox.classList.remove('thud');
    flap.classList.remove('open');
    slotGlow.classList.remove('on');
    shockwave.classList.remove('ring');
    overlay.classList.remove('hidden');

    // Stage 1: Swing hinged brass mail flap open + warm interior glow spills out
    setTimeout(() => {
      flap.classList.add('open');
      slotGlow.classList.add('on');
      sfx.tap(1.1);
    }, 120);

    // Stage 2: Envelope arcs down and genuinely slides/clips inside the recessed slot!
    setTimeout(() => {
      void envelope.offsetWidth;
      sfx.whoosh();
      envelope.classList.add('go');
    }, 280);

    // Stage 3: Flap clinks shut + post box weighted thud + shockwave ring!
    setTimeout(() => {
      flap.classList.remove('open');
      slotGlow.classList.remove('on');
      void postbox.offsetWidth;
      postbox.classList.add('thud');
      shockwave.classList.add('ring');
      sfx.thud();
    }, 1360);

    // Stage 4: Fireworks burst + Posted! message
    setTimeout(() => {
      fx.fireworksShow();
      sfx.success();
      postedBanner.classList.remove('hidden');
    }, 1520);

    // Stage 5: Reveal newly posted card (Inbox Sent for friend mail, Post Box for public!)
    const wasPrivate = saved.visibility === 'private';
    setTimeout(async () => {
      overlay.classList.add('hidden');
      state.draft = defaultDraft();
      state.selectedStickerId = null;
      state.previewSide = 'cover';
      $('note-input').value = '';
      $('author-input').value = '';
      $('recipient-id-input').value = '';
      $('recipient-label-input').value = '';
      $('recipient-error').textContent = '';
      $('note-counter').textContent = `0 / ${APP_CONFIG.maxNoteLength}`;
      $('author-counter').textContent = `0 / ${APP_CONFIG.maxNameLength}`;
      state.wizardStep = 1;
      syncDestinationUI();
      syncPickerActive();

      if (wasPrivate) {
        await goToScreen('inbox');
        showToast(`Delivered to ${saved.recipientPublicId}!`);
      } else {
        await goToScreen('postbox');
        const heroBox = $('hero-postbox-svg');
        heroBox.classList.remove('shake');
        void heroBox.offsetWidth;
        heroBox.classList.add('shake');
      }
    }, 2750);
  } catch (err) {
    sfx.error();
    showToast(err.message || 'Could not post card.');
    overlay.classList.add('hidden');
  } finally {
    setTimeout(() => {
      state.isPosting = false;
      $('wizard-post-btn').disabled = false;
    }, 2850);
  }
}

/* ============================================================================
   EVENTS
   ============================================================================ */
function bindEvents() {
  setupStickerGestureListeners();

  $('intro-skip-btn')?.addEventListener('click', () => {
    sfx.tap(1.1);
    finishFirstVisitIntro();
  });

  $('top-home-btn')?.addEventListener('click', () => {
    sfx.tap(0.98);
    goToScreen('home');
  });

  $('cd-player-btn')?.addEventListener('click', handleCdPlayerClick);
  $('cd-mute-btn')?.addEventListener('click', handleCdMuteClick);
  $('cd-song-popup')?.addEventListener('click', hideCdControls);

  $('scroll-down-cta').addEventListener('click', () => {
    if (!isWallUnlocked()) {
      sfx.error();
      showToast(LOCK_MESSAGE);
      $('send-card-section').scrollIntoView({ behavior: 'smooth' });
      return;
    }
    sfx.tap(1.05);
    $('send-card-section').scrollIntoView({ behavior: 'smooth' });
  });
  $('reopen-popup-btn').addEventListener('click', () => showCelebrationPopup(true));
  $('celeb-fireworks-btn').addEventListener('click', () => {
    sfx.fireworks();
    fx.fireworksShow();
  });
  const closeCeleb = () => {
    sfx.tap(0.95);
    $('celebration-modal').classList.add('hidden');
    if (state.screen === 'home') {
      $('midnight-banner').classList.remove('hidden');
    }
  };
  $('celeb-close-x').addEventListener('click', closeCeleb);
  $('celeb-close-btn').addEventListener('click', () => {
    closeCeleb();
    if (state.screen === 'home') {
      setTimeout(() => $('send-card-section').scrollIntoView({ behavior: 'smooth' }), 180);
    }
  });

  $('send-card-btn').addEventListener('click', () => {
    if (!isWallUnlocked()) {
      sfx.error();
      showToast(LOCK_MESSAGE);
      return;
    }
    sfx.tap(1.2);
    if (dataService.currentUser) goToScreen('postbox');
    else {
      state.pendingRouteAfterLogin = 'postbox';
      openLoginModal();
    }
  });
  $('browse-wall-btn').addEventListener('click', () => {
    if (!isWallUnlocked()) {
      sfx.error();
      showToast(LOCK_MESSAGE);
      return;
    }
    sfx.tap(1.1);
    goToScreen('postbox');
  });

  $('login-close-btn').addEventListener('click', closeLoginModal);
  $('login-form').addEventListener('submit', handleLoginSubmit);

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.tap(btn.dataset.nav === 'create' ? 1.25 : 1.05);
      goToScreen(btn.dataset.nav);
    });
  });

  $('logout-btn').addEventListener('click', async () => {
    sfx.tap(0.95);
    await dataService.signOut();
    await refreshUserQuota();
    goToScreen('postbox');
    showToast('Signed out.');
  });
  $('inbox-logout-btn').addEventListener('click', async () => {
    sfx.tap(0.95);
    await dataService.signOut();
    await refreshUserQuota();
    goToScreen('postbox');
    showToast('Signed out.');
  });
  $('copy-my-id-btn').addEventListener('click', async () => {
    const id = dataService.currentUser?.publicId || '';
    if (!id) return;
    sfx.tap(1.2);
    try {
      await navigator.clipboard.writeText(id);
      showToast(`Copied ID: ${id}`);
    } catch {
      showToast(`Your ID is ${id}`);
    }
  });
  $('inbox-postbox-btn').addEventListener('click', openEnvelopeModal);
  $('inbox-sent-btn')?.addEventListener('click', () => {
    sfx.tap(1.1);
    goToScreen('sent');
  });
  $('sent-back-btn')?.addEventListener('click', () => {
    sfx.tap(0.95);
    goToScreen('inbox');
  });
  $('sent-empty-cta')?.addEventListener('click', () => {
    sfx.tap(1.15);
    goToScreen('create');
  });
  $('inbox-drafts-btn')?.addEventListener('click', () => {
    sfx.tap(1.1);
    goToScreen('drafts');
  });
  $('drafts-back-btn').addEventListener('click', () => {
    sfx.tap(0.95);
    goToScreen('inbox');
  });
  $('drafts-empty-back-btn').addEventListener('click', () => {
    sfx.tap(0.95);
    goToScreen('inbox');
  });
  $('env-open-trigger').addEventListener('click', triggerEnvelopeOpen);
  $('env-revealed-card').addEventListener('click', openRevealedCardNote);
  $('env-stage-card').addEventListener('click', openRevealedCardNote);
  $('env-action-btn').addEventListener('click', handleEnvActionBtn);
  $('env-drafts-btn').addEventListener('click', () => {
    sfx.tap(1.1);
    closeEnvelopeModal();
    goToScreen('drafts');
  });
  $('inbox-send-friend-btn').addEventListener('click', () => {
    sfx.tap(1.2);
    state.draft.visibility = 'private';
    state.wizardStep = 1;
    goToScreen('create');
  });
  $('wall-empty-cta').addEventListener('click', () => goToScreen('create'));
  $('load-more-btn').addEventListener('click', () => loadWall({ reset: false }));

  // Card Maker destination toggle (Public Wall vs Send to Friend)
  $('dest-public-btn').addEventListener('click', () => {
    sfx.tap(1.05);
    state.draft.visibility = 'public';
    $('recipient-error').textContent = '';
    syncDestinationUI();
  });
  $('dest-friend-btn').addEventListener('click', () => {
    sfx.tap(1.1);
    state.draft.visibility = 'private';
    syncDestinationUI();
    setTimeout(() => $('recipient-id-input').focus(), 80);
  });
  $('recipient-id-input').addEventListener('input', (e) => {
    state.draft.recipientPublicId = e.target.value;
    $('recipient-error').textContent = '';
  });
  $('recipient-label-input').addEventListener('input', (e) => {
    state.draft.recipientLabel = e.target.value;
    $('recipient-error').textContent = '';
  });

  // Opened Card Modal Like + Cover ↔ Inside toggle
  $('card-like-btn').addEventListener('click', () => {
    if (state.openedCard) handleToggleLike(state.openedCard, null);
  });
  $('card-flip-toggle-btn').addEventListener('click', () => {
    sfx.cardOpen();
    state.cardModalOpenSide = !state.cardModalOpenSide;
    $('card-flip-inner').classList.toggle('is-open', state.cardModalOpenSide);
  });
  $('card-open-close-x').addEventListener('click', closeCardModal);
  $('card-open-modal').addEventListener('click', (e) => {
    if (e.target === $('card-open-modal')) closeCardModal();
  });

/* ============================================================================
   SAVE NOTE AS CRISP FLAT-POSTER PNG IMAGE (1080x1440)
   ============================================================================ */
function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text || '').split(/\r?\n/);
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${current} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

async function saveCardNoteImage(card) {
  if (!card) return;
  const btn = $('card-save-btn');
  if (btn) btn.disabled = true;

  try {
    if (document.fonts?.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);
    }

    const W = 1080;
    const H = 1440;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    const ink = '#1B1B24';
    const paper = '#FFF3B0';
    const cream = '#FDF0D2';
    const orange = '#FF5A2C';
    const cobalt = '#1F1FC4';
    const colorMeta = getCoverColorMeta(card.design?.bgColor || '#FF3D9A');
    const bgHex = colorMeta.color === '#FFFFFF' || colorMeta.color === '#FDF0D2' ? '#FF3D9A' : colorMeta.color;

    // Flat poster background matching the card vibe
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, W, H);

    // Subtle halftone dots in top-right corner
    ctx.fillStyle = 'rgba(253, 240, 210, 0.22)';
    for (let rx = W - 260; rx < W + 20; rx += 32) {
      for (let ry = 20; ry < 260; ry += 32) {
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hard ink offset shadow + paper-yellow note card
    const cx = 88;
    const cy = 128;
    const cw = W - 176;
    const ch = H - 280;
    drawRoundedRect(ctx, cx + 22, cy + 22, cw, ch, 48);
    ctx.fillStyle = ink;
    ctx.fill();

    drawRoundedRect(ctx, cx, cy, cw, ch, 48);
    ctx.fillStyle = paper;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = ink;
    ctx.stroke();

    // Decorative teal 4-point sparkle at top-right corner of the card
    ctx.save();
    ctx.translate(cx + cw - 12, cy + 8);
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(14, -14);
    ctx.lineTo(56, 0);
    ctx.lineTo(14, 14);
    ctx.lineTo(0, 56);
    ctx.lineTo(-14, 14);
    ctx.lineTo(-56, 0);
    ctx.lineTo(-14, -14);
    ctx.closePath();
    ctx.fillStyle = '#2FD0B5';
    ctx.lineWidth = 10;
    ctx.strokeStyle = cream;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fill();
    ctx.restore();

    // Orange header pill
    const pillX = cx + 64;
    const pillY = cy + 72;
    drawRoundedRect(ctx, pillX, pillY, 412, 64, 32);
    ctx.fillStyle = orange;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.font = '700 28px "Rubik", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('HAPPY NEW YEAR 2027', pillX + 34, pillY + 34);

    let cursorY = pillY + 122;

    // Optional dedication ("to my lovely friend Rupam" / "to my viewers")
    const dedication = String(card.recipientLabel || '').trim();
    if (dedication) {
      ctx.font = '700 38px "Kalam", cursive, sans-serif';
      const dedW = Math.min(cw - 128, ctx.measureText(dedication).width + 52);
      drawRoundedRect(ctx, pillX, cursorY - 24, dedW, 66, 20);
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fill();
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(27,27,36,0.45)';
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = cobalt;
      ctx.fillText(dedication, pillX + 26, cursorY + 11, cw - 170);
      cursorY += 98;
    }

    // Handwritten note body
    const noteText = String(card.note || '');
    const noteFontSize = noteText.length > 180 ? 44 : noteText.length > 110 ? 50 : 58;
    const lineHeight = Math.round(noteFontSize * 1.44);
    ctx.font = `700 ${noteFontSize}px "Kalam", cursive, sans-serif`;
    ctx.fillStyle = ink;
    ctx.textBaseline = 'top';
    const maxNoteWidth = cw - 128;
    const lines = wrapCanvasLines(ctx, noteText, maxNoteWidth).slice(0, 12);
    lines.forEach((line, idx) => {
      ctx.fillText(line, pillX, cursorY + idx * lineHeight);
    });

    // Bottom author divider + unique ID chip
    const footerY = cy + ch - 120;
    ctx.beginPath();
    ctx.moveTo(pillX, footerY - 28);
    ctx.lineTo(cx + cw - 64, footerY - 28);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(27, 27, 36, 0.16)';
    ctx.stroke();

    ctx.fillStyle = '#464650';
    ctx.font = '700 42px "Kalam", cursive, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`by ${card.authorName || 'Friend'}`, pillX, footerY + 26);

    const pubId = String(card.authorPublicId || 'NY27-GUEST');
    ctx.font = '700 28px "Rubik", system-ui, sans-serif';
    const chipW = ctx.measureText(pubId).width + 44;
    const chipX = cx + cw - 64 - chipW;
    drawRoundedRect(ctx, chipX, footerY - 4, chipW, 58, 29);
    ctx.fillStyle = cream;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.fillStyle = cobalt;
    ctx.fillText(pubId, chipX + 22, footerY + 26);

    // Watermark below card
    ctx.fillStyle = bgHex === '#1F1FC4' || bgHex === '#8F2BF5' || bgHex === '#14141F' ? cream : ink;
    ctx.font = '700 30px "Rubik", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Made by Rupam Bhai  •  Hello 2027', W / 2, H - 72);

    const safeName = String(card.authorName || '2027')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'card';
    const fileName = `hello-2027-${safeName}.png`;

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Could not generate image.');

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);

    sfx.success();
    showToast('Saved greeting card image!');
  } catch (err) {
    sfx.error();
    showToast(err.message || 'Could not save image.');
  } finally {
    if (btn) btn.disabled = false;
  }
}

  // Save note as image & Admin Hide
  $('card-save-btn').addEventListener('click', () => {
    if (state.openedCard) saveCardNoteImage(state.openedCard);
  });
  $('card-admin-hide-btn').addEventListener('click', async () => {
    if (!state.openedCard) return;
    try {
      const nextHidden = !state.openedCard.hidden;
      await dataService.setCardHidden(state.openedCard.id, nextHidden);
      closeCardModal();
      if (state.screen === 'inbox') await loadInbox();
      else await loadWall({ reset: true });
      showToast(nextHidden ? 'Card hidden by admin.' : 'Card restored.');
    } catch (err) {
      showToast(err.message || 'Admin action failed.');
    }
  });

  // Wizard inputs
  $('note-input').addEventListener('input', (e) => {
    state.draft.note = e.target.value;
    $('note-counter').textContent = `${e.target.value.length} / ${APP_CONFIG.maxNoteLength}`;
    $('note-error').textContent = '';
  });
  $('author-input').addEventListener('input', (e) => {
    state.draft.authorName = e.target.value;
    $('author-counter').textContent = `${e.target.value.length} / ${APP_CONFIG.maxNameLength}`;
    $('author-error').textContent = '';
  });

  $('preview-toggle-btn').addEventListener('click', () => {
    sfx.cardOpen();
    state.previewSide = state.previewSide === 'cover' ? 'inside' : 'cover';
    const live = $('creator-live-card');
    live.classList.remove('bounce');
    void live.offsetWidth;
    live.classList.add('bounce');
    renderCreatorPreview();
  });

  // Always rectangle cards — no shape step needed

  $('sticker-size-slider').addEventListener('input', (e) => {
    const s = state.draft.stickers.find((item) => item.id === state.selectedStickerId);
    if (!s) return;
    s.scale = Number(e.target.value);
    $('sticker-size-val').textContent = `${s.scale.toFixed(1)}×`;
    const el = document.querySelector(`#creator-live-card [data-sticker-id="${s.id}"]`);
    if (el) {
      el.style.width = `${54 * s.scale}px`;
      el.style.height = `${54 * s.scale}px`;
    }
  });
  $('sticker-rotate-slider').addEventListener('input', (e) => {
    const s = state.draft.stickers.find((item) => item.id === state.selectedStickerId);
    if (!s) return;
    s.rotate = Number(e.target.value);
    $('sticker-rotate-val').textContent = `${s.rotate}°`;
    const el = document.querySelector(`#creator-live-card [data-sticker-id="${s.id}"]`);
    if (el) el.style.transform = `translate(-50%, -50%) rotate(${s.rotate}deg)`;
  });
  $('delete-sticker-btn').addEventListener('click', () => {
    if (!state.selectedStickerId) return;
    sfx.tap(0.8);
    state.draft.stickers = state.draft.stickers.filter((s) => s.id !== state.selectedStickerId);
    state.selectedStickerId = null;
    renderCreatorPreview();
  });

  $('preview-bounce-btn').addEventListener('click', () => {
    sfx.cardOpen();
    state.previewSide = state.previewSide === 'cover' ? 'inside' : 'cover';
    fx.confettiBurst(0.5, 0.35, 30);
    const live = $('creator-live-card');
    live.classList.remove('bounce');
    void live.offsetWidth;
    live.classList.add('bounce');
    renderCreatorPreview();
  });

  $('wizard-back-btn').addEventListener('click', () => {
    sfx.tap(0.95);
    if (state.wizardStep === 1) goToScreen('postbox');
    else setWizardStep(state.wizardStep - 1);
  });
  $('wizard-next-btn').addEventListener('click', () => {
    if (state.wizardStep === 1 && !validateStep1()) return;
    sfx.tap(1.2);
    setWizardStep(state.wizardStep + 1);
  });
  $('wizard-post-btn').addEventListener('click', handleConfirmPost);

  document.querySelectorAll('.step-seg').forEach((seg) => {
    seg.addEventListener('click', () => {
      const target = Number(seg.dataset.step);
      if (target > 1 && !validateStep1()) return;
      sfx.tap(1.05);
      setWizardStep(target);
    });
  });
}
