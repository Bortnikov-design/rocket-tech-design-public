const TOK = require('../../tokens/tokens.json');

function lightAccentNumberFill(theme) {
  if (theme !== 'Light') return undefined;
  const color = TOK.primitives.color[TOK.accent_number?.light?.color];
  if (!color) throw Error('Для акцентного числа Light нужен токен accent_number.light.color');
  return color;
}

const SLIDE = TOK.meta.slide;
const GRID = TOK.grid;
const SAFE = {
  left: GRID.margin_x,
  top: GRID.margin_top,
  right: SLIDE.width - GRID.margin_x,
  bottom: SLIDE.height - GRID.margin_bottom,
};
const FOOTER_STYLE = 'label/footer';
const FOOTER_HEIGHT = GRID.footer_height;
const FOOTER_GROUP_GAP = 64;
const FOOTER_LINE_GAP = 8;
const FOOTER_ZONE = 960;
const PAGINATION = /^(?:meta|pagination|пагинация)(?=$|[\s_:.·/-])/i;
const FOOTER = /^(?:deck|date|source|footer|footnote|note|подвал|дата|источник|сноска|примечание)(?=$|[\s_:.·/-])/i;
const FOOTER_LABEL = /^(?:источник|source|сноска|footnote)(?=$|[\s:.·])/i;
const BLEED_BACKGROUNDS = {
  'Фирменная графика · световой поток': 'image',
  'Фирменная волна': 'image',
  'Тонировка': 'shape',
};

function assertContentBox({left, top, width, height, rotation = 0}, name) {
  const epsilon = 1e-6; // Arithmetic on fractional grid columns.
  const radians = rotation * Math.PI / 180;
  const dx = (Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians))) / 2;
  const dy = (Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians))) / 2;
  const x = left + width / 2, y = top + height / 2;
  if (![left, top, width, height, rotation].every(Number.isFinite) || width < 0 || height < 0
      || x - dx < SAFE.left - epsilon || y - dy < SAFE.top - epsilon
      || x + dx > SAFE.right + epsilon || y + dy > SAFE.bottom + epsilon) {
    throw Error(`${name}: объект за полями ${GRID.margin_x} px (${[left, top, width, height].join(', ')})`);
  }
}

function insetOutline(box, strokeWidth, name) {
  assertContentBox(box, name);
  if (!strokeWidth) return box;
  const half = strokeWidth / 2;
  const left = Math.max(box.left, SAFE.left + half);
  const top = Math.max(box.top, SAFE.top + half);
  const right = Math.min(box.left + box.width, SAFE.right - half);
  const bottom = Math.min(box.top + box.height, SAFE.bottom - half);
  const frame = {left, top, width: right - left, height: bottom - top};
  assertContentBox(frame, name);
  return frame;
}

function isFooterText(name, text, top) {
  return PAGINATION.test(name) || FOOTER.test(name) || FOOTER_LABEL.test(text.trimStart()) || top >= FOOTER_ZONE;
}

function assertFooterAnchors(rows, where) {
  const pagination = rows.filter(row => PAGINATION.test(row.name));
  const epsilon = 0.001;
  for (const {box} of pagination) {
    const right = box.left + box.width, bottom = box.top + box.height;
    if (Math.abs(right - SAFE.right) > epsilon || Math.abs(bottom - SAFE.bottom) > epsilon) {
      throw Error(`${where}: пагинация должна заканчиваться на x=${SAFE.right}, y=${SAFE.bottom} (получено ${right}, ${bottom})`);
    }
  }
  if (!pagination.length && rows.length) {
    const bottom = Math.max(...rows.map(({box}) => box.top + box.height));
    if (Math.abs(bottom - SAFE.bottom) > epsilon) {
      throw Error(`${where}: последняя строка подвала должна заканчиваться на y=${SAFE.bottom} (получено ${bottom})`);
    }
  }
}

function footerRun(value) {
  const label = typeof value === 'string' ? value : value.text;
  const url = typeof value === 'string' ? (/^https?:\/\/\S+$/i.test(label) ? label : undefined) : value.url;
  if (typeof label !== 'string' || /[\r\n]/.test(label)) {
    throw Error('Для подписи подвала нужна одна строка');
  }
  return {text: label.toUpperCase(), url};
}

// Keep display text separate from case-sensitive hyperlink targets.
function footerRows(head, measure, {
  left = SAFE.left, right = SAFE.right, top = GRID.footer_top, cover = false,
  deckName, date,
} = {}) {
  const identity = [!cover && (head.deckName ?? deckName), head.date ?? date].filter(Boolean).join('   ');
  const footnotes = Array.isArray(head.footnotes) ? head.footnotes : [head.footnotes];
  const source = head.source ? footerRun(head.source) : undefined;
  const notes = [head.footnote, ...footnotes].filter(Boolean);
  const width = right - left;
  const rows = [];
  function put(name, runs, x, y, w, align = 'left') {
    const box = {left: x, top: y, width: w, height: FOOTER_HEIGHT};
    assertContentBox(box, name);
    if (measure(runs.map(run => run.text).join('')) > w * .99) {
      throw Error(`${name}: подпись подвала слишком длинная`);
    }
    rows.push({name, runs, box, align});
  }
  let free = width;
  if (head.meta) {
    const run = footerRun(head.meta);
    const w = Math.ceil(measure(run.text) / .99);
    const metaLeft = SAFE.right - w;
    put('Meta', [run], metaLeft, top, w, 'right');
    free = Math.min(free, metaLeft - 24 - left);
  }
  let previousTop = top;
  let sourceLeft = left;
  const sourceWidth = source ? Math.ceil(measure(source.text) / .99) : 0;
  if (identity) {
    const run = footerRun(identity);
    const identityWidth = Math.ceil(measure(run.text) / .99);
    put(cover ? 'Date' : 'Deck', [run], left, top, Math.min(identityWidth, free));
    if (source && identityWidth + FOOTER_GROUP_GAP + sourceWidth <= free) {
      sourceLeft += identityWidth + FOOTER_GROUP_GAP;
    } else if (source) {
      previousTop -= FOOTER_HEIGHT + FOOTER_LINE_GAP;
    }
  }
  if (source) {
    const available = previousTop === top ? free - (sourceLeft - left) : width;
    put('Source', [source], sourceLeft, previousTop, Math.min(sourceWidth, available));
  }
  if (notes.length) {
    const runs = notes.flatMap((note, i) => i ? [{text: '   ·   '}, footerRun(note)] : [footerRun(note)]);
    const notesTop = source || identity ? previousTop - FOOTER_HEIGHT - FOOTER_LINE_GAP : top;
    put('Footnote', runs, left, notesTop, notesTop === top ? free : width);
  }
  assertFooterAnchors(rows, 'Подвал');
  return rows;
}

module.exports = {
  TOK, SLIDE, SAFE, FOOTER_STYLE, BLEED_BACKGROUNDS, assertContentBox, insetOutline, assertFooterAnchors,
  isFooterText, footerRows, lightAccentNumberFill,
};
