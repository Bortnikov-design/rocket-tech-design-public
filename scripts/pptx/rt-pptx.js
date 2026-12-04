// RT PPTX KIT — сборка слайдов стандарта Rocket Tech прямо в PowerPoint (pptxgenjs).
// Координаты — px макета 1920 × 1080 (как в Figma), кегли — px стиля; 1 pt = 2 px, слайд 13,33 × 7,5 дюйма.
// Цвета и шрифты читаются из tokens/tokens.json — тот же источник правды, что у Figma.
// Подключение: const kit = require('<repo>/scripts/pptx/rt-pptx.js'); const k = kit.deck(pptxgen, 'Dark');
const fs = require('fs');
const policy = require('../../artifacts/reference-catalog.json').policy;
const { TOK, SLIDE, SAFE, FOOTER_STYLE, assertContentBox, insetOutline, footerRows, lightAccentNumberFill } = require('./slide-layout');
const path = require('path');
const { writePptx } = require('./write-pptx');
const ROOT = path.resolve(__dirname, '..', '..');
const IN = 144; // px в дюйме: 1920 px = 13,333"
// Ширины знаков Stratos (scripts/pptx/metrics.py): перенос строк считается здесь, а не на глаз
const MET = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'metrics.json'), 'utf8'));
const i = px => px / IN;
const LARGE_NUMBER_STYLES = new Set(['number/hero', 'number/mega', 'number/kpi']);
const DIGIT = /\p{Nd}/u;
const METRIC_START = /^(?:(?:от|до|более|около|up to|from)\s+)?[≈~+−–<>≤≥±$€₽£×\s-]*\p{Nd}/iu;

// Шрифты PowerPoint по ролям стиля (имена семейств Stratos LC Web, как их видит Office)
const FACE = { display: 'Stratos LC Web Medium', text: 'Stratos LC Web Light', strong: 'Stratos LC Web' };
// Типограф, как typo() кита Figma: U+00A0 после коротких предлогов и союзов, перед «—» и «%»
const typo = s => { const re = /(^|[\s(«])(в|во|и|к|ко|с|со|у|о|об|а|из|на|по|за|до|от|не|но|ни|да|для|без|при|про|над|под) /giu; return s.replace(re, '$1$2 ').replace(re, '$1$2 ').replace(/ —/g, ' —').replace(/ %/g, ' %').replace(/ (\S{1,10})$/gm, ' $1'); };
// последнее слово абзаца до 10 знаков склеено с предыдущим: без висячих слов

// Сетка по умолчанию — стандарт из tokens.json (поля 48, 12 колонок с зазором 48, шапка фиксированной высоты,
// контент с y 320). opts.grid переопределяет её: { mx, top, foot, col, gut, leadGap, contentTop, contentGap };
// contentGap > 0 — контент от низа лида (пробы), GRID_V1 — старая сетка для старых дек
const TG = TOK.grid;
const GRID = { mx: TG.margin_x, top: TG.kicker_top, foot: TG.footer_top, col: TG.column, gut: TG.gutter, leadGap: TG.lead_gap, contentTop: TG.content_top, contentGap: 0 };
const GRID_V1 = { ...GRID, col: (SLIDE.width - 2 * TG.margin_x - (TG.columns - 1) * 24) / TG.columns,
  gut: 24, leadGap: 16, contentTop: 280 };

function deck(PptxGenJS, theme = 'Dark', opts = {}) {
  const G = Object.assign({}, GRID, opts.grid || {});
  const CW = SLIDE.width - 2 * G.mx, X = c => G.mx + c * (G.col + G.gut), W = n => n * G.col + (n - 1) * G.gut;
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  pres.theme = { headFontFace: FACE.display, bodyFontFace: FACE.text };
  const col = tok => { if (tok === 'line/strong') tok = 'line/default'; const ref = TOK.themes[theme][tok]; if (!ref) throw new Error('no color ' + tok); return TOK.primitives.color[ref].slice(1); };
  const ST = TOK.typography.styles;
  const logo = policy.wordmark;
  const png = file => 'image/png;base64,' + fs.readFileSync(path.join(ROOT, file)).toString('base64');
  const WM = { primary: png(logo[theme]), muted: png(logo.muted[theme]) };
  const logoX = SAFE.right - logo.width;
  const rowWidth = Math.min(CW, logoX - 24 - G.mx);
  // Знак — PNG 8× с прозрачностью: SVG не показывают Keynote и PowerPoint до 2016
  // Ширина строки стилем, px; число строк при переносе по пробелам (U+00A0 не рвётся)
  function measure(str, style) {
    const s = ST[style], m = MET[s.role], up = s.case === 'UPPER' ? str.toUpperCase() : str;
    let u = 0; for (const ch of up) u += m.adv[ch] ?? m.adv['n'];
    return u / m.upm * s.size + (s.tracking / 100) * s.size * up.length;
  }
  function countLines(str, style, width) {
    let n = 0;
    for (const para of str.split('\n')) {
      let cur = '';
      // запас 1 %: PowerPoint считает без кернинга (как measure), Keynote с кернингом уже — строка до 99 % влезает в обоих
      for (const w of typo(para).split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && measure(t, style) > width * 0.99) { n++; cur = w; } else cur = t; }
      n++;
    }
    return n;
  }
  // Текст стилем стандарта. t — строка или массив runs [{text, color, style}]. o: x, y, w, h (px), color, align, valign, bullets, gap (отбивка пунктов, px)
  function text(slide, t, style, o) {
    const s = ST[style]; if (!s) throw new Error('no style ' + style);
    const upper = str => typo(s.case === 'UPPER' ? str.toUpperCase() : str);
    const rich = Array.isArray(t);
    const plain = rich ? t.map(run => run.text).join('') : t;
    const value = plain.trim();
    const isNumber = METRIC_START.test(value) && !/^0\d$/.test(value) && (LARGE_NUMBER_STYLES.has(style)
      || (rich && t.some(run => LARGE_NUMBER_STYLES.has(run.style) && DIGIT.test(run.text))));
    const accentNumber = o.accentNumber ?? isNumber;
    const textColor = token => {
      const accentColor = token === 'text/accent-large' || token === 'text/accent';
      const solid = accentNumber && accentColor ? lightAccentNumberFill(theme) : undefined;
      return solid ? solid.slice(1) : col(token);
    };
    // tracking в токенах — проценты кегля (как letterSpacing PERCENT в Figma), charSpacing в pptx — пункты
    const base = { fontFace: FACE[s.role], fontSize: s.size / 2, color: textColor(o.color || 'text/primary'), charSpacing: (s.tracking / 100) * (s.size / 2) };
    const bulletGap = o.gap ?? s.listSpacing ?? 8;
    const styledList = typeof t === 'string' && s.listSpacing !== undefined;
    let runs;
    if (rich) runs = t.map(r => ({
      text: upper(r.text),
      options: {
        ...base,
        ...(r.color ? { color: textColor(r.color) } : {}),
        ...(r.style ? { fontFace: FACE[ST[r.style].role], fontSize: ST[r.style].size / 2 } : {}),
        ...(r.breakLine ? { breakLine: true } : {}),
        ...(r.bullet ? { bullet: { indent: 14 }, paraSpaceAfter: bulletGap / 2 } : {}),
        ...(r.hyperlink ? { hyperlink: r.hyperlink } : {}),
      },
    }));
    else if (o.bullets || styledList) runs = t.split('\n').map((line, k, a) => ({ text: upper(line), options: Object.assign({}, base, { bullet: { indent: 14 }, paraSpaceAfter: k < a.length - 1 ? bulletGap / 2 : 0, breakLine: k < a.length - 1 }) }));
    else runs = [{ text: upper(t), options: base }];
    // h: 'auto' — высота по числу строк; возвращает {lines, h, bottom}, чтобы ставить следующий элемент от настоящего низа
    const lines = countLines(plain, style, styledList ? o.w - 28 : o.w);
    const listGaps = styledList ? (t.split('\n').length - 1) * bulletGap : 0;
    const h = o.h === 'auto' || o.h === undefined ? lines * s.line + listGaps : o.h;
    assertContentBox({left: o.x, top: o.y, width: o.w, height: h}, o.name || 'Текст');
    slide.addText(runs, { x: i(o.x), y: i(o.y), w: i(o.w), h: i(h), margin: 0, valign: o.valign || 'top', align: o.align || 'left', lineSpacing: s.line / 2, isTextBox: true, fit: 'none', objectName: o.name });
    return { lines, h, bottom: o.y + h };
  }
  function rect(slide, x, y, w, h, fill, o = {}) {
    const stroke = o.line ? o.lw || 2 : 0;
    const {left, top, width, height} = insetOutline({left: x, top: y, width: w, height: h}, stroke, o.name || 'Прямоугольник');
    return slide.addShape(pres.shapes.RECTANGLE, { x: i(left), y: i(top), w: i(width), h: i(height), fill: fill ? { color: col(fill) } : { type: 'none' }, line: o.line ? { color: col(o.line), transparency: ['line/default', 'line/strong'].includes(o.line) ? 35 : 0, width: stroke / 2, dashType: o.dash ? 'dash' : 'solid' } : { type: 'none' }, objectName: o.name });
  }
  // Линия из (x1, y1) в (x2, y2); o = {tok, w (px), dash, end: наконечник}
  function line(slide, x1, y1, x2, y2, o = {}) {
    const left = Math.min(x1, x2), top = Math.min(y1, y2), width = Math.abs(x2 - x1), height = Math.abs(y2 - y1);
    assertContentBox({left, top, width, height}, o.name || 'Линия');
    slide.addShape(pres.shapes.LINE, { x: i(left), y: i(top), w: i(width), h: i(height), flipH: x2 < x1, flipV: y2 < y1, objectName: o.name,
      line: { color: col(o.tok || 'line/default'), transparency: !o.tok || ['line/default', 'line/strong'].includes(o.tok) ? 35 : 0, width: (o.w || 2) / 2, dashType: o.dash ? 'dash' : 'solid', endArrowType: o.end ? 'arrow' : undefined } });
  }
  // Штриховка прямоугольника линиями «/» с шагом step: прогноз, цель, будущий период. o = {tok, w (px), step}
  function hatch(slide, x, y, w, h, o = {}) {
    const step = o.step || 16;
    for (let k = -w + step / 2; k < h; k += step) {  // линия v − u = k, u вправо от левого края, v вверх от низа
      const [u1, v1] = k >= 0 ? [0, k] : [-k, 0], [u2, v2] = h - k <= w ? [h - k, h] : [w, w + k];
      line(slide, x + u1, y + h - v1, x + u2, y + h - v2, { tok: o.tok || 'line/default', w: o.w || 2 });
    }
  }
  // Marker: заполненный круг без обводки; номера без ведущих нулей, буквы сохраняются.
  function marker(slide, num, x, y, accent, d = 40) {
    slide.addText(String(num).replace(/^0+(?=\d)/, ''), { shape: pres.shapes.OVAL, x: i(x), y: i(y), w: i(d), h: i(d), margin: 0, align: 'center', valign: 'middle', fontFace: FACE.display, fontSize: ST['number/marker'].size / 2,
      color: col(accent ? 'text/on-accent' : 'text/primary'), fill: { color: col(accent ? 'bg/accent' : 'bg/marker-neutral') }, line: { color: col(accent ? 'bg/accent' : 'bg/marker-neutral'), transparency: 100 }, isTextBox: false });
  }
  // Бейдж-капсула: accent — заливка, иначе контур
  function badge(slide, label, x, y, accent, o = {}) {
    const w = o.w || Math.round(label.length * 10.5 + 32);
    slide.addText(label.toUpperCase(), { shape: pres.shapes.ROUNDED_RECTANGLE, rectRadius: 0.5, x: i(x), y: i(y), w: i(w), h: i(28), margin: 0, align: 'center', valign: 'middle', fontFace: FACE.strong, fontSize: 7, charSpacing: 0.9,
      color: col(accent ? 'text/on-accent' : 'text/secondary'), fill: accent ? { color: col('bg/accent') } : { type: 'none' }, line: accent ? { type: 'none' } : { color: col('line/default'), width: 0.75 } });
    return w;
  }
  // Ряд шевронов этапов на всю ширину 1800: states[k] = 'default' | 'active' | 'muted'.
  // Остриё входит в выемку следующего с зазором 8; подпись — отдельным текстом, ровно по колонке этапа
  function chevRow(slide, labels, y, h, states, style = 'heading/card') {
    const n = labels.length, sw = (CW - G.gut * (n - 1)) / n, X = k => G.mx + k * (sw + G.gut), d = h / 2;
    labels.forEach((lab, k) => {
      const L = k ? X(k) - G.gut : G.mx, R = k < n - 1 ? X(k + 1) - G.gut + d - 8 : G.mx + CW, st = states[k] || 'default';
      slide.addShape(k ? pres.shapes.CHEVRON : pres.shapes.PENTAGON, { x: i(L), y: i(y), w: i(R - L), h: i(h), fill: { color: col(st === 'active' ? 'bg/accent' : 'bg/card') }, line: { type: 'none' }, objectName: 'Chevron ' + (k + 1) });
      text(slide, lab, style, { x: X(k) + (k ? d - 12 : 32), y, w: sw - d, h, valign: 'middle', color: st === 'active' ? 'text/on-accent' : st === 'muted' ? 'text/muted' : 'text/primary' });
    });
  }
  // Плашка для общего вывода, принципа или критерия.
  function callout(slide, label, body, x, y, w, h = 0) {
    const padding = 24, gap = 12, radius = 16;
    const labelStyle = 'label/kicker', bodyStyle = 'text/lead';
    const width = w - padding * 2;
    const labelHeight = countLines(label, labelStyle, width) * ST[labelStyle].line;
    const bodyHeight = countLines(body, bodyStyle, width) * ST[bodyStyle].line;
    const height = Math.max(h, padding * 2 + labelHeight + gap + bodyHeight);
    const box = {left: x, top: y, width: w, height};
    assertContentBox(box, 'Плашка');
    slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: i(x), y: i(y), w: i(w), h: i(height), rectRadius: i(radius),
      fill: {color: col('bg/accent-subtle')}, line: {type: 'none'}, objectName: 'Callout background',
    });
    text(slide, label, labelStyle, {x: x + padding, y: y + padding, w: width, h: labelHeight,
      color: 'text/accent', name: 'Callout label'});
    text(slide, body, bodyStyle, {x: x + padding, y: y + padding + labelHeight + gap, w: width,
      h: bodyHeight, color: 'text/primary', name: 'Callout body'});
    return y + height;
  }
  // Единственное место для знака во всех раскладках, включая обложку.
  function wordmark(s, data = WM.primary) {
    s.addImage({ data, x: i(logoX), y: i(SAFE.top), w: i(logo.width), h: i(logo.height),
      altText: 'Rocket Tech', objectName: 'Wordmark' });
  }
  function bareSlide() {
    const s = pres.addSlide();
    s.background = { color: col('bg/slide') };
    wordmark(s);
    return s;
  }
  function checkWords(value, style, width) {
    if (typo(value).split(/[ \n]/).some(word => measure(word, style) > width * 0.99))
      throw Error('Слово не помещается рядом со знаком');
  }
  // Отступ между разделами одинаковый, в том числе на новой строке.
  function firstRow(s, head) {
    const style = 'label/kicker', lh = ST[style].line;
    const items = head.tracker ? head.tracker.items : [head.kicker].filter(Boolean);
    let x = 0, y = G.top, bottom = y;
    for (const [index, label] of items.entries()) {
      const natural = Math.ceil(measure(typo(label), style) / 0.99);
      if (x && x + natural > rowWidth) { x = 0; y = bottom + 8; }
      checkWords(label, style, rowWidth);
      const w = Math.min(natural, rowWidth);
      const color = head.tracker && index === head.tracker.active ? 'text/primary' : 'text/muted';
      bottom = Math.max(bottom, text(s, label, style, {x: G.mx + x, y, w, color, name: 'Kicker'}).bottom);
      x += w + 24;
    }
    return Math.max(G.top + lh, bottom);
  }
  function footer(s, head, cover = false) {
    const rows = footerRows(head, value => measure(typo(value), FOOTER_STYLE), {
      deckName: opts.deckName, date: opts.date, left: G.mx, right: G.mx + CW, top: G.foot, cover,
    });
    for (const {name, runs, box, align} of rows) {
      const value = runs.map(run => ({
        text: run.text, hyperlink: run.url ? {url: run.url, color: col('text/muted'), underline: false} : undefined,
      }));
      text(s, value, FOOTER_STYLE, {
        x: box.left, y: box.top, w: box.width, h: box.height, color: 'text/muted', name, align,
      });
    }
    return rows.length ? Math.min(...rows.map(row => row.box.top)) : undefined;
  }
  function coverText(s, head, style, width = rowWidth, leadWidth = W(8)) {
    const w = Math.min(width, rowWidth);
    const titleLines = countLines(head.title, style, w);
    checkWords(head.title, style, w);
    if (titleLines > 2)
      throw Error('Заголовок обложки не помещается рядом со знаком');
    const title = text(s, head.title, style, {x: G.mx, y: G.top, w, name: 'title'});
    if (!head.lead) return title.bottom;
    const lead = text(s, head.lead, 'text/lead', {x: G.mx, y: title.bottom + 24, w: leadWidth, color: 'text/secondary', name: 'subtitle'});
    if (lead.lines > 2) throw Error('Лид обложки длиннее двух строк');
    return lead.bottom;
  }
  function slide(head) {
    const s = bareSlide();
    const navigation = head.tracker?.items.length || head.kicker;
    const ty = navigation ? firstRow(s, head) + 16 : G.top;
    const tw = Math.min(head.titleW || CW, navigation ? CW : rowWidth);
    if (!navigation) checkWords(head.title, 'heading/title', tw);
    const lines = Math.max(head.titleLines || 2, countLines(head.title, 'heading/title', tw));
    text(s, head.title, 'heading/title', { x: G.mx, y: ty, w: tw, h: 52 * lines, name: 'Title' });
    let bottom = ty + 52 * lines;
    if (head.lead) { const ll = head.leadLines || 1; text(s, head.lead, 'text/lead', { x: G.mx, y: bottom + G.leadGap, w: head.leadW || CW, h: 36 * ll, color: 'text/secondary', name: 'Lead' }); bottom += G.leadGap + 36 * ll; }
    s.top = G.contentGap ? Math.ceil((bottom + G.contentGap) / 8) * 8 : G.contentTop; // верх контента: фиксированный по сетке или от низа лида (пробы)
    if (bottom > s.top) throw Error('Шапка пересекает начало контента');
    footer(s, head);
    if (head.notes) s.addNotes(head.notes);
    return s;
  }
  return { pres, writeFile: fileName => writePptx(pres, fileName), col, text, measure, countLines, rect, line, hatch, marker, badge, chevRow, callout, slide, bareSlide, firstRow, coverText, footer, footerWordmark: wordmark, WM, i, ST, FACE, G, CW, X, W };
}
module.exports = { deck, TOK, FACE, GRID, GRID_V1 };
