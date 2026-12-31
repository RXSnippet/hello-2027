/**
 * Hello 2027 — Rectangle Folded Greeting Card Renderer (Cover + Crisp Inside)
 * Supports optional recipient dedication ("to my lovely friend Rupam") on both faces.
 */
import { getCoverColorMeta } from './config.js';
import { getStickerSvg } from './stickers.js';

const FONT_CLASS_MAP = {
  editorial: 'gc-font-editorial',
  modern: 'gc-font-modern',
  round: 'gc-font-round',
  hand: 'gc-font-hand',
};

const IG_HANDLE = '@rupambhai.ai';
const IG_URL = 'https://www.instagram.com/rupambhai.ai/';

function appendTextWithIgLink(container, text) {
  const str = String(text || '');
  const idx = str.indexOf(IG_HANDLE);
  if (idx === -1) {
    container.textContent = str;
    return;
  }
  const before = str.slice(0, idx);
  const after = str.slice(idx + IG_HANDLE.length);
  if (before) container.appendChild(document.createTextNode(before));
  const link = document.createElement('a');
  link.href = IG_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.className = 'ig-link';
  link.textContent = IG_HANDLE;
  link.addEventListener('click', (e) => e.stopPropagation());
  container.appendChild(link);
  if (after) container.appendChild(document.createTextNode(after));
}

function computeNoteFontSize(length, compact) {
  if (compact) return '10.5px';
  if (length > 200) return '14px';
  if (length > 140) return '15.5px';
  if (length > 85) return '17px';
  return '19px';
}

function buildStickerEl(s, compact, draggable, selectedId, innerRef, onStickerDown) {
  const wrap = document.createElement('div');
  wrap.className = 'gc-sticker';
  if (draggable) wrap.classList.add('draggable');
  if (selectedId && s.id === selectedId) wrap.classList.add('selected');
  wrap.dataset.stickerId = s.id;

  const scale = Math.min(2.1, Math.max(0.55, Number(s.scale) || 1));
  const rotate = Math.min(180, Math.max(-180, Number(s.rotate) || 0));
  const basePx = compact ? 28 : 48;

  wrap.style.left = `${Math.min(90, Math.max(10, Number(s.x) || 50))}%`;
  wrap.style.top = `${Math.min(90, Math.max(10, Number(s.y) || 50))}%`;
  wrap.style.width = `${basePx * scale}px`;
  wrap.style.height = `${basePx * scale}px`;
  wrap.style.transform = `translate(-50%, -50%) rotate(${rotate}deg)`;

  wrap.innerHTML = getStickerSvg(s.emoji);

  if (draggable && typeof onStickerDown === 'function') {
    wrap.addEventListener('pointerdown', (e) => onStickerDown(e, s.id, innerRef));
  }
  return wrap;
}

export function renderGreetingCard(card, options = {}) {
  const {
    mode = 'cover',
    compact = false,
    draggableStickers = false,
    selectedStickerId = null,
    onStickerDown = null,
  } = options;

  const design = card.design || {};
  const colorMeta = getCoverColorMeta(design.bgColor || '#FFFFFF');
  const fontClass = FONT_CLASS_MAP[design.fontFamily] || 'gc-font-editorial';
  const toLabel = String(card.recipientLabel || '').trim();

  const root = document.createElement('div');
  root.className = `gc-root gc-rect ${fontClass} gc-mode-${mode}${compact ? ' compact' : ''}`;
  root.style.backgroundColor = mode === 'cover' ? colorMeta.color : '#FFF3B0';

  const inner = document.createElement('div');
  inner.className = mode === 'cover' ? 'gc-inner gc-cover-surface' : 'gc-inner gc-inside-paper';

  if (mode === 'cover') {
    inner.style.backgroundColor = colorMeta.color;
    inner.style.color = colorMeta.textColor;

    if (toLabel) {
      const toEl = document.createElement('div');
      toEl.className = 'gc-cover-to';
      toEl.textContent = toLabel;
      inner.appendChild(toEl);
    }

    const title = document.createElement('div');
    title.className = 'gc-cover-title';
    title.textContent = 'HAPPY NEW YEAR';
    title.style.color = colorMeta.textColor;
    inner.appendChild(title);

    const year = document.createElement('div');
    year.className = 'gc-cover-year';
    year.textContent = '2027';
    year.style.color = colorMeta.subColor;
    inner.appendChild(year);

    const byLine = document.createElement('div');
    byLine.className = 'gc-cover-by';
    byLine.textContent = `by ${card.authorName || 'Your Name'}`;
    byLine.style.color = colorMeta.subColor;
    byLine.style.borderColor = colorMeta.subColor;
    inner.appendChild(byLine);

    const stickers = Array.isArray(card.stickers) ? card.stickers.slice(0, 20) : [];
    for (const s of stickers) {
      inner.appendChild(
        buildStickerEl(s, compact, draggableStickers, selectedStickerId, inner, onStickerDown)
      );
    }
  } else {
    const kicker = document.createElement('div');
    kicker.className = 'gc-inside-kicker';
    kicker.textContent = 'Happy New Year 2027';
    inner.appendChild(kicker);

    if (toLabel) {
      const toEl = document.createElement('div');
      toEl.className = 'gc-inside-to';
      toEl.textContent = toLabel;
      inner.appendChild(toEl);
    }

    const noteText = card.note || 'Write your Happy New Year 2027 note...';
    const noteEl = document.createElement('p');
    noteEl.className = 'gc-note';
    noteEl.style.fontSize = computeNoteFontSize(noteText.length, compact);
    appendTextWithIgLink(noteEl, noteText);
    inner.appendChild(noteEl);

    const authorRow = document.createElement('div');
    authorRow.className = 'gc-author';
    const authorName = document.createElement('span');
    authorName.textContent = `by ${card.authorName || 'Your Name'}`;
    authorRow.appendChild(authorName);
    if (card.authorPublicId) {
      const idTag = document.createElement('span');
      idTag.className = 'gc-author-id';
      idTag.textContent = card.authorPublicId;
      authorRow.appendChild(idTag);
    }
    inner.appendChild(authorRow);
  }

  root.appendChild(inner);
  return root;
}
