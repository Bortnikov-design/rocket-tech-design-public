// Эталонный набор слайдов (грамматика v4) функциями кита PowerPoint: 15 типов.
// Спецификация — docs/superpowers/specs/2026-11-13-reference-set-design.md; та же анатомия в Figma — scripts/figma/patterns/.
//   const k = kit.deck(PptxGenJS, 'Dark' | 'Light');  const P = require('./rt-patterns.js').patterns(k);  P.oneNumber({ … }) → { slide, bottom }
// Тип = функция: 01 cover, 02 section, 03 oneNumber, 04 numberReasons, 05 twoNumbers, 06 contextAnswer, 07 threeMetrics,
// 08 threeBlocks, 09 stages, 10 process, 11 compare, 12 changes, 13 chart, 14 decisions, 15 agenda. Поля — комментарием над функцией.
// Тема — только параметр deck(): ветки по теме нет, геометрия двух тем одна (сверка — scripts/pptx/geom-diff.py).
// Шапка типов 03–15 — поля объекта содержания: tracker { items, active }, title, lead, source, meta, notes (заметки докладчика, по желанию).
//   Активный раздел трекера — text/primary, остальные — text/muted.
//   Заголовок 1–2 строки; лид одна строка, при заголовке в одну строку — до двух. Длиннее — исключение.
// Высоты считает countLines кита (перенос Stratos в Keynote уже метрик), а не числа спецификации: длинный текст сдвигает стек вниз.
// Низ контента ниже 904 и другие «Ошибки» спецификации — исключение «слайд N (тип NN): …»; после него деку собрать заново.
const fs = require('fs');
const path = require('path');
const { TOK } = require('./rt-pptx.js');
const MET = JSON.parse(fs.readFileSync(path.join(__dirname, 'assets', 'metrics.json'), 'utf8'));
const GR = TOK.grid, TOP = GR.content_top, BOTTOM = GR.content_bottom, LOW = GR.footer_top + GR.footer_height;

// Цифра ставится по знакам, а не по рамке. Калибровка рендера Keynote/Stratos (пилот): верх знаков и базовая линия, px от верха рамки.
// Базовая линия — по низу круглых знаков (с нависанием, как absoluteRenderBounds в Figma): плоский низ выше на 2 px у 200 и на 3 px у 320
const INK = { 'number/mega': [-13, 233], 'number/hero': [-8, 146], 'number/kpi': [3, 65] };
// Пробел перед «%» у 320 и 200 набран меньшим стилем: обычный зияет. У 80 — неразрывный пробел типографа кита
const THIN = { 'number/mega': 'number/hero', 'number/hero': 'display/cover' };
// «%» после пробела: обычного, неразрывного, узкого неразрывного или тонкого (коды, а не невидимые знаки в исходнике); режем по первому
const PCT = new RegExp('^(.*?)[ ' + String.fromCharCode(0xa0, 0x202f, 0x2009) + ']%(.*)$', 's');
// Знаки с хвостом ниже базовой линии: Д, Ц, Щ у всех цифр; запятая — у 200 и 320 (замер Keynote 13.11.2026: у 200 до текста ниже 4 px,
// у 320 залезает на 12 px; у 80 не доходит). Подпись под цифрой ниже на 1/8 кегля (у 200 — 25, как в пилоте)
const TAILS = { 'number/kpi': /[ДЦЩ]/i, 'number/hero': /[ДЦЩ,]/i, 'number/mega': /[ДЦЩ,]/i };

function patterns(k) {
  const { X, W, ST, line, rect, countLines } = k, RIGHT = X(0) + W(12);
  const h = (str, style, w) => countLines(str, style, w) * ST[style].line;
  let low = 0, lowText = '';  // низ контента текущего слайда и элемент, который его задаёт
  const mark = (b, t) => { if (b > low) { low = b; lowText = t; } };
  const need = (ok, type, msg) => { if (!ok) throw Object.assign(new Error(`слайд ${k.pres.slides.length} (тип ${type}): ${msg}`), { rt: true }); };
  const text = (s, t, style, o) => { const r = k.text(s, t, style, o); mark(r.bottom, Array.isArray(t) ? t.map(x => x.text).join('') : t); return r; };
  const rule = (s, x, y, w) => line(s, x, y, x + w, y, { tok: 'line/default', w: 1 });                    // линия 1 px
  const arrow = (s, x, y) => line(s, x - 40, y, x - 16, y, { tok: 'line/default', w: 2, end: true });     // стрелка 2 px в межколоннике перед x: 8 от левой колонки, 16 до текста (CEO 16.11.2026)
  function open(type, c, leadW = k.CW) {
    const tl = countLines(c.title, 'heading/title', k.CW), ll = c.lead ? countLines(c.lead, 'text/lead', leadW) : 0;
    const s = k.slide({ ...c, kicker: undefined, titleLines: tl, leadW, leadLines: ll });
    need(tl <= 2 && ll <= (tl === 1 ? 2 : 1), type, `шапка не по правилу: строк заголовка ${tl} (до 2), лида ${ll} (1, при заголовке в одну строку до 2)`);
    low = 0; lowText = '';
    return s;
  }
  const done = (type, s) => { need(low <= BOTTOM, type, `контент ниже ${BOTTOM} (${Math.round(low)}): «${String(lowText).slice(0, 60)}»`); return { slide: s, bottom: low }; };

  // Стек: кикер ↓8 заголовок ↓24 текст, пункты через 16; без заголовка — кикер ↓8 текст. o = { kick, kickColor, head, items, style, color }.
  // Возвращает низ; без слайда (s = null) только меряет — stackH
  function stack(s, x, w, y, o) {
    const put = s ? (t, style, oy, color) => text(s, t, style, { x, y: oy, w, color }).bottom : (t, style, oy) => oy + h(t, style, w);
    let b = y, gap = 0;
    if (o.kick) { b = put(o.kick, 'label/kicker', b, o.kickColor || 'text/muted'); gap = 8; }
    if (o.head) { b = put(o.head, 'heading/card', b + gap); gap = 24; }
    const items = o.items || [], style = o.style || 'text/body';
    const bul = items.length > 1 && style !== 'text/lead';   // список — с маркерами: точка 6 px text/muted, отступ текста 18, пункты через 8 (04-rules, CEO 13.11.2026)
    items.forEach((t, n) => {
      const oy = b + (n ? (bul ? 8 : 16) : gap);
      if (!bul) { b = put(t, style, oy, o.color || 'text/secondary'); return; }
      if (s) s.addShape(k.pres.shapes.OVAL, { x: k.i(x), y: k.i(oy + ST[style].line / 2 - 3), w: k.i(6), h: k.i(6), fill: { color: k.col('text/muted') }, line: { type: 'none' }, objectName: 'Bullet' });
      b = s ? text(s, t, style, { x: x + 18, y: oy, w: w - 18, color: o.color || 'text/secondary' }).bottom : oy + h(t, style, w - 18);
    });
    return b;
  }
  const stackH = (w, o) => stack(null, 0, w, 0, o);
  // Блок: линия 1 px line/default по верху ↓24 стек. Возвращает низ
  const block = (s, x, w, y, o) => { rule(s, x, y, w); return stack(s, x, w, y + 24, o); };
  // Утверждение без линии: кикер ↓8 лид text/primary (угол 09, цель 15, вывод под таблицей 12 и 14). o = { kicker, text }
  const statement = (s, x, w, y, o) => stack(s, x, w, y, { kick: o.kicker, items: [o.text], style: 'text/lead', color: 'text/primary' });
  // Замыкающий вывод (05, 07, 08, 11): линия X(0) W(12) ↓64 от низа содержимого (смысловые группы — 64, CEO 13.11.2026), кикер ↓24, лид ↓8 W(8). К 904 не прижимается
  const close = (s, type, y, o) => { text(s, o.text, 'text/lead', { x: X(0), y: block(s, X(0), W(12), y + 64, { kick: o.kicker }) + 8, w: W(8) }); return done(type, s); };

  // Ряд ячеек на одном y — строка таблицы, пары критериев, подписи цифр: низ по самой длинной. cell = [x, w, текст, стиль, цвет].
  // В строке таблицы (dy 1) heading/card на 1 px ниже: его базовая линия совпадает с базовой линией текста 22
  const row = (s, y, cells, dy = 0) => Math.max(...cells.map(([x, w, t, style, color]) => text(s, t, style, { x, y: y + (style === 'heading/card' ? dy : 0), w, color }).bottom));
  // Таблица: шапка y 320 (label/kicker) ↓12 линия; строки на линиях 1 px до x 1800: линия ↓16 текст ↓16 линия; ячейка до 2 строк.
  // head = [[x, w, подпись, цвет]], rows = [[cell]]. Возвращает y линий
  function table(s, type, x0, head, rows, max) {
    need(rows.length <= max, type, `строк ${rows.length}, нужно до ${max}`);
    let y = row(s, TOP, head.map(([x, w, t, color]) => [x, w, t, 'label/kicker', color])) + 12;
    const ys = [y];
    rule(s, x0, y, RIGHT - x0);
    rows.forEach((cells, r) => {
      cells.forEach(([, w, t, style]) => need(countLines(t, style, w) <= 2, type, `строка ${r + 1}: ячейка «${t}» длиннее двух строк`));
      y = row(s, y + 16, cells, 1) + 16; ys.push(y);
      rule(s, x0, y, RIGHT - x0);
    });
    return ys;
  }

  const tail = (str, style) => TAILS[style].test(str) ? ST[style].size / 8 : 0;
  // Цифра по знакам: учитываем отступ первого знака до внешнего поля слайда.
  // «34 %»: пробел перед % узкий (THIN). Ширина — measure(): кит рвёт строки только по пробелам, одно длинное слово countLines не ловит.
  // Возвращает базовую линию
  function num(s, type, str, style, color, x, top, w) {
    const st = ST[style], m = MET[st.role], ch = str[0].toUpperCase(), p = PCT.exec(str);
    need(m.lsb[ch] !== undefined, type, `нет отступа знака «${ch}» в assets/metrics.json — добавь знак в metrics.py`);
    need(k.measure(str, style) <= w * 0.99, type, `цифра «${str}» шире ${w} px`);
    const y = top - INK[style][0], base = y + INK[style][1];
    const left = Math.max(GR.margin_x, x - Math.round(m.lsb[ch] * st.size / m.upm));
    k.text(s, p && THIN[style] ? [{ text: p[1] }, { text: ' ', style: THIN[style] }, { text: '%' + p[2] }] : str, style,
      { x: left, y, w, color });
    mark(base + tail(str, style), str);
    return base;
  }

  // Полоса доли от 904 вверх: подписи у 904 ↑8 полоса 48 (часть-ответ bg/accent, зазор 4, остаток data/neutral) ↑8 кикер.
  // o = { kicker, part (доля 0…1), left, right }. Возвращает верх кикера
  function share(s, type, x, w, o) {
    const pw = Math.round(w * o.part), by = BOTTOM - 20 - 8 - 48, ky = by - 8 - h(o.kicker, 'label/kicker', w);
    need(o.part > 0 && o.part < 1, type, `доля полосы ${o.part}: нужна дробь от 0 до 1`);
    need(pw - 4 >= 8 && w - pw >= 8, type, `доля полосы ${o.part}: часть уже 8 px — в полосе её не видно`);
    text(s, o.kicker, 'label/kicker', { x, y: ky, w, color: 'text/muted' });
    rect(s, x, by, pw - 4, 48, 'bg/accent');
    rect(s, x + pw, by, w - pw, 48, 'data/neutral');
    text(s, o.left, 'label/caption', { x, y: BOTTOM - 20, w: w / 2, color: 'text/secondary' });
    text(s, o.right, 'label/caption', { x: x + w / 2, y: BOTTOM - 20, w: w / 2, color: 'text/secondary', align: 'right' });
    return ky;
  }

  // Группа раздела строится вверх от свободного места над подвалом.
  function section(c) {
    const type = '02', style = 'display/section';
    const s = k.bareSlide();
    const headerBottom = k.firstRow(s, {tracker: c.tracker});
    const foot = k.footer(s, c);
    const limit = foot === undefined ? LOW : foot - 32;
    const tl = countLines(c.title, style, W(12)), th = tl * ST[style].line;
    need(tl <= 2, type, `строк заголовка ${tl}, нужно до 2`);
    need(countLines(c.lead, 'text/lead', W(8)) <= 2, type, 'лид длиннее двух строк');
    const ly = limit - h(c.lead, 'text/lead', W(8)), ty = ly - 24 - th, ky = ty - 16 - h(c.kicker || '', 'label/kicker', W(12));
    need((c.kicker ? ky : ty) >= headerBottom + 16, type, 'первая строка пересекает заголовок');
    if (c.kicker) k.text(s, c.kicker, 'label/kicker', { x: X(0), y: ky, w: W(12), color: 'text/muted' });
    k.text(s, c.title.split('\n').map((t, n, all) => ({ text: t, breakLine: n < all.length - 1 })), style, { x: X(0), y: ty, w: W(12), h: th });
    k.text(s, c.lead, 'text/lead', { x: X(0), y: ly, w: W(8), color: 'text/secondary' });
    if (c.notes) s.addNotes(c.notes);
    return { slide: s, bottom: LOW };
  }
  function cover(c) {
    const s = k.bareSlide();
    const bottom = k.coverText(s, c, 'display/cover');
    const foot = k.footer(s, c, true);
    const notes = [c.kicker, c.notes].filter(Boolean).join('\n');
    if (notes) s.addNotes(notes);
    return {slide: s, bottom: foot === undefined ? bottom : LOW};
  }

  // 03 Одно число, 12 колонок: шапка (заголовок 2 строки, лида нет) +
  // { kicker, number ('34 %', number/mega), conclusion (вывод, одна строка W(8)), share { kicker, part, left, right } }
  function oneNumber(c) {
    const s = open('03', c), N = 'number/mega';
    const base = num(s, '03', c.number, N, 'text/accent-large', X(0), block(s, X(0), W(12), TOP, { kick: c.kicker }) + 24, W(12));
    const cb = text(s, c.conclusion, 'text/lead', { x: X(0), y: base + tail(c.number, N) + 16, w: W(8) }).bottom;
    const ky = share(s, '03', X(0), W(12), c.share);
    need(ky - cb >= 96, '03', `пустой этаж ${ky - cb} < 96: вывод — одна строка`);
    return done('03', s);
  }

  // 04 Число с доводами, половины: шапка (заголовок 2 строки, лида нет) + слева { kicker, number ('38 %', number/hero), conclusion,
  // share { kicker, part, left, right } }, справа reasons: [{ head, text }] — три блока с кикерами 01–03
  function numberReasons(c) {
    const s = open('04', c), N = 'number/hero';
    const base = num(s, '04', c.number, N, 'text/accent-large', X(0), block(s, X(0), W(6), TOP, { kick: c.kicker }) + 24, W(6));
    const cb = text(s, c.conclusion, 'text/lead', { x: X(0), y: base + tail(c.number, N) + 16, w: W(6) }).bottom;
    const ky = share(s, '04', X(0), W(6), c.share);
    need(ky - cb >= 96, '04', `пустой этаж ${ky - cb} < 96`);
    c.reasons.reduce((y, r, n) => {
      const reason = {kick: String(n + 1).padStart(2, '0'), head: r.head, items: [r.text]};
      const bottom = y + 24 + stackH(W(6), reason);
      need(bottom <= BOTTOM, '04', `контент ниже ${BOTTOM} (${Math.round(bottom)}): «${r.text.slice(0, 60)}»`);
      return block(s, X(6), W(6), y, reason) + 48;
    }, TOP);
    return done('04', s);
  }

  // 05 Две цифры, поля 4 + 8, ответ справа: шапка (заголовок 1 строка, лид 1 строка) +
  // { before { kicker, number, unit, text } — серая number/kpi, after { … } — оранжевая number/hero, close { kicker, text } }.
  // Базовая линия у цифр общая; под цифрами ↓16 что это (text/strong) ↓8 пояснение, ряды на одном y; замыкающий вывод
  function twoNumbers(c) {
    // c.equal: цифры равного веса — и поля равные 6 + 6 (иначе 4 + 8, ответ справа)
    const s = open('05', c), N = 'number/hero', xs = c.equal ? [X(0), X(6)] : [X(0), X(4)], ws = c.equal ? [W(6), W(6)] : [W(4), W(8)], p = [c.before, c.after];
    const kb = Math.max(block(s, xs[0], ws[0], TOP, { kick: c.before.kicker }), block(s, xs[1], ws[1], TOP, { kick: c.after.kicker, kickColor: 'text/primary' }));
    const base = num(s, '05', c.after.number, N, 'text/accent-large', xs[1], kb + 24, ws[1]);
    // c.equal — обе цифры одного кегля, левая серая (решение CEO 13.11.2026: «для баланса той же высоты, но серой»); иначе левая 80
    if (c.equal) num(s, '05', c.before.number, N, 'text/secondary', xs[0], kb + 24, ws[0]);
    else num(s, '05', c.before.number, 'number/kpi', 'text/secondary', X(0), base - INK['number/kpi'][1] + INK['number/kpi'][0], W(4));
    const ub = row(s, base + tail(c.after.number, N) + 16, p.map((o, n) => [xs[n], ws[n], o.unit, 'text/strong']));
    return close(s, '05', row(s, ub + 8, p.map((o, n) => [xs[n], ws[n], o.text, 'text/body', 'text/secondary'])), c.close);
  }

  // 06 Контекст и ответ, поля 4 + 8: шапка (заголовок 2 строки, лид 1 строка W(8)) + { context: [{ kicker, head, items }] — блоки слева,
  // answer { kicker, head, word (number/hero: слово или число из заголовка, одна строка W(8)), conclusion, text } }.
  // Справа блок ответа от 320 и группа героя от 904 вверх: пояснение ↑8 вывод ↑16 герой (с хвостом — выше на хвост); этаж от 96
  function contextAnswer(c) {
    const s = open('06', c, W(8)), a = c.answer, N = 'number/hero';
    c.context.reduce((y, b) => block(s, X(0), W(4), y, { kick: b.kicker, head: b.head, items: b.items }) + 48, TOP);
    const ab = block(s, X(4), W(8), TOP, { kick: a.kicker, head: a.head });
    const ty = BOTTOM - h(a.text, 'text/body', W(8)), cy = ty - 8 - h(a.conclusion, 'text/lead', W(8));
    const top = cy - 16 - tail(a.word, N) - (INK[N][1] - INK[N][0]);
    need(top - ab >= 96, '06', `пустой этаж ${top - ab} < 96`);
    num(s, '06', a.word, N, 'text/accent-large', X(4), top, W(8));
    text(s, a.conclusion, 'text/lead', { x: X(4), y: cy, w: W(8) });
    text(s, a.text, 'text/body', { x: X(4), y: ty, w: W(8), color: 'text/secondary' });
    return done('06', s);
  }

  // 07 Три показателя, трети: шапка (заголовок 1 строка, лид 1 строка) + { metrics: [{ kicker, number, unit, text }] × 3 — цифры 80
  // text/primary, оранжевого нет; close { kicker, text } }. Цифры, «что это» и пояснения — каждые на своём общем y
  function threeMetrics(c) {
    const s = open('07', c), m = c.metrics, N = 'number/kpi', xs = [X(0), X(4), X(8)];
    need(m.length === 3, '07', `показателей ${m.length}, нужно 3`);
    const top = Math.max(...m.map((o, n) => block(s, xs[n], W(4), TOP, { kick: o.kicker }))) + 24;
    const base = Math.max(...m.map((o, n) => num(s, '07', o.number, N, 'text/primary', xs[n], top, W(4))));
    const ub = row(s, base + Math.max(...m.map(o => tail(o.number, N))) + 16, m.map((o, n) => [xs[n], W(4), o.unit, 'text/strong']));
    return close(s, '07', row(s, ub + 8, m.map((o, n) => [xs[n], W(4), o.text, 'text/body', 'text/secondary'])), c.close);
  }

  // 08 Три блока, трети, спокойный: шапка (заголовок 1 строка, лид 1 строка) + { blocks: [{ kicker, head, items }] × 3, close { kicker, text } }
  function threeBlocks(c) {
    const s = open('08', c);
    need(c.blocks.length === 3, '08', `блоков ${c.blocks.length}, нужно 3`);
    return close(s, '08', Math.max(...c.blocks.map((b, n) => block(s, X(4 * n), W(4), TOP, { kick: b.kicker, head: b.head, items: b.items }))), c.close);
  }

  // 09 Ступени, трети от базы 904: шапка (заголовок 2 строки, лид 1 строка) + { statement { kicker, text } — утверждение в пустом углу X(0),
  // stages: [{ name, kicker, head, text, value }] × 3 — высоты 76 / 240 / 304; третья — цель: заливка bg/accent, над ней штриховка;
  // kicker — состояние («Мы сейчас», «Цель …», text/primary); value у низа второй и третьей с кикером valueKicker }.
  // Текст стадии — стек на 32 выше своей ступени, у цели — от 320, штриховка от его низа ↓32 до ступени
  function stages(c) {
    const s = open('09', c), HS = [76, 240, 304], SW = W(4), IW = SW - 48;
    need(c.stages.length === 3, '09', `ступеней ${c.stages.length}, нужно 3`);
    const sb = statement(s, X(0), SW, TOP, c.statement);
    rule(s, X(0), BOTTOM, W(12));
    c.stages.forEach((st, n) => {
      const x = X(4 * n), top = BOTTOM - HS[n], goal = n === 2, on = goal && 'text/on-accent';
      rect(s, x, top, SW, HS[n], goal ? 'bg/accent' : null, goal ? {} : { line: 'line/default', lw: 1 });
      const nb = text(s, st.name, 'heading/card', { x: x + 24, y: top + 24, w: IW, color: on || 'text/primary' }).bottom;
      if (st.value) {   // у низа ступени: кикер ↓8 значение, поле 24; от имени — не ближе 24
        const vs = goal ? 'text/strong' : 'text/body', vy = BOTTOM - 24 - h(st.value, vs, IW), ky = vy - 8 - h(c.valueKicker, 'label/kicker', IW);
        need(ky - nb >= 24, '09', `значение ступени ${n + 1} не помещается под именем`);
        text(s, c.valueKicker, 'label/kicker', { x: x + 24, y: ky, w: IW, color: on || 'text/muted' });
        text(s, st.value, vs, { x: x + 24, y: vy, w: IW, color: on || 'text/secondary' });
      }
      const o = { kick: st.kicker, kickColor: 'text/primary', head: st.head, items: [st.text] };
      if (goal) {
        const hy = stack(s, x, SW, TOP, o) + 32;
        need(hy < top, '09', 'тексту цели не хватает места над ступенью');
        k.hatch(s, x, hy, SW, top - hy, { tok: 'line/accent', w: 1.5, step: 16 });
      } else {
        const y = top - 32 - stackH(SW, o);
        need(y >= (n ? TOP : sb + 48), '09', `тексту ступени ${n + 1} не хватает места над ней`);
        stack(s, x, SW, y, o);
      }
    });
    return done('09', s);
  }

  // 10 Процесс, трети: шапка (заголовок 2 строки, лид 1 строка) + { steps: [{ kicker, now, head, items, result }] × 3, resultKicker }.
  // now — идущий шаг (кикер text/primary). Стрелки 2 px в межколонниках на середине строки заголовка; результат — одна строка
  // в блоке у низа 904; между шагами и результатами пустой этаж от 96; лида в контенте нет
  function processSteps(c) {
    const s = open('10', c), st = c.steps;
    need(st.length === 3, '10', `шагов ${st.length}, нужно 3`);
    const bb = Math.max(...st.map((o, n) => block(s, X(4 * n), W(4), TOP, { kick: o.kicker, kickColor: o.now ? 'text/primary' : 'text/muted', head: o.head, items: o.items })));
    const ay = TOP + 24 + Math.max(...st.map(o => h(o.kicker, 'label/kicker', W(4)))) + 8 + ST['heading/card'].line / 2;
    [X(4), X(8)].forEach(x => arrow(s, x, ay));
    st.forEach((o, n) => {
      need(countLines(o.result, 'text/strong', W(4)) === 1, '10', `результат шага ${n + 1} не в одну строку`);
      const r = { kick: c.resultKicker, items: [o.result], style: 'text/strong', color: 'text/primary' }, y = BOTTOM - 24 - stackH(W(4), r);
      need(y - bb >= 96, '10', `пустой этаж ${y - bb} < 96`);
      block(s, X(4 * n), W(4), y, r);
    });
    return done('10', s);
  }

  // 11 Сравнение вариантов, половины: шапка (заголовок 2 строки, лид 1 строка) + { options: [{ kicker, head, items }] × 2 — второй
  // рекомендуемый (справа, кикер text/primary), критерии в одном порядке, до 4; close { kicker, text } }. Пункты одной пары — на одном y
  function compare(c) {
    const s = open('11', c), o = c.options, xs = [X(0), X(6)], cells = (f, style, color) => o.map((v, n) => [xs[n], W(6), f(v), style, color]);
    need(o.length === 2 && o[0].items.length === o[1].items.length && o[0].items.length <= 4, '11', 'нужно два варианта с одинаковыми критериями, до 4');
    xs.forEach(x => rule(s, x, TOP, W(6)));
    let y = row(s, TOP + 24, o.map((v, n) => [xs[n], W(6), v.kicker, 'label/kicker', n ? 'text/primary' : 'text/muted']));
    y = row(s, y + 8, cells(v => v.head, 'heading/card'));
    o[0].items.forEach((_, i) => { y = row(s, y + (i ? 16 : 24), cells(v => v.items[i], 'text/body', 'text/secondary')); });
    return close(s, '11', y, c.close);
  }

  // 12 Таблица изменений, 2 + 3 + 3 + 4: шапка (заголовок 2 строки, лид 1 строка) + { head: [сейчас, станет, решить] — подписи колонок,
  // rows: [{ area, now, next, ask }] до 5; question { kicker, text } — вывод под последней линией, своей линии нет }.
  // Стрелка 2 px между «сейчас» и «станет» на линия + 31
  function changes(c) {
    const s = open('12', c), [h0, h1, h2] = c.head;
    const ys = table(s, '12', X(0), [[X(2), W(3), h0, 'text/muted'], [X(5), W(3), h1, 'text/primary'], [X(8), W(4), h2, 'text/muted']],
      c.rows.map(r => [[X(0), W(2), r.area, 'heading/card'], [X(2), W(3), r.now, 'text/body', 'text/secondary'], [X(5), W(3), r.next, 'text/strong'], [X(8), W(4), r.ask, 'text/body', 'text/secondary']]), 5);
    ys.slice(0, -1).forEach(y => arrow(s, X(5), y + 31));
    statement(s, X(0), W(8), ys[ys.length - 1] + 24, c.question);
    return done('12', s);
  }

  // 13 График с выводом, зеркало 8 + 4: шапка (заголовок 2 строки, лид 1 строка) + { chart { kicker, values (до 8, в %, от 0), periods,
  // goal, goalLabel }, conclusion { kicker, text } — вывод лидом справа, drivers { kicker, items } }. Столбики W(1) на колонках от базы 868
  // (2 px), 7 px на 1 %; выше цели — bg/accent, остальные data/neutral; цель — линия 1 px под столбиками; значение над столбиком ↑8.
  // Исключение: отрицательное значение; значение чуть ниже цели (линия цели режет его подпись); столбик под подписью цели не ниже её
  function chart(c) {
    const s = open('13', c), g = c.chart, base = BOTTOM - 36;   // под базой подписи периодов 884–904
    need(Number.isFinite(g.goal), '13', 'нет цели графика: chart.goal — число');
    need(g.values.length <= 8 && g.periods.length === g.values.length, '13', `столбиков ${g.values.length} и подписей ${g.periods.length}: нужно поровну, до 8`);
    g.values.forEach((v, n) => need(Number.isFinite(v) && v >= 0, '13', `значение столбика ${n + 1} «${v}»: нужно число от 0 — график от нуля`));
    const kb = text(s, g.kicker, 'label/kicker', { x: X(0), y: TOP, w: W(8), color: 'text/muted' }).bottom;
    // ponytail: 7 px на 1 % влезает до 68 %; выше — масштаб сжимается так, чтобы значение над высоким столбиком стояло на 24 ниже кикера
    const px = Math.min(7, (base - 28 - kb - 24) / Math.max(...g.values, g.goal)), gy = base - g.goal * px, gw = k.measure(g.goalLabel, 'label/caption');
    g.values.forEach((v, n) => {
      const top = base - v * px;
      need(!(top - 28 < gy && gy < top - 8), '13', `линия цели режет подпись столбика ${n + 1} (${v} %): значение слишком близко к цели снизу`);
      need(X(n) >= X(0) + gw || top - 28 >= gy - 8, '13', `столбик ${n + 1} (${v} %) закрывает подпись цели «${g.goalLabel}»: под подписью столбики ниже цели`);
    });
    rule(s, X(0), gy, W(8));
    text(s, g.goalLabel, 'label/caption', { x: X(0), y: gy - 28, w: W(8), color: 'text/muted' });
    g.values.forEach((v, n) => {
      const top = base - v * px, acc = v > g.goal;
      rect(s, X(n), top, W(1), v * px, acc ? 'bg/accent' : 'data/neutral');
      text(s, String(v).replace('.', ',') + ' %', 'label/caption', { x: X(n), y: top - 28, w: W(1), align: 'center', color: acc ? 'text/primary' : 'text/secondary' });
      text(s, g.periods[n], 'label/caption', { x: X(n), y: base + 16, w: W(1), align: 'center', color: 'text/muted' });
    });
    line(s, X(0), base, X(0) + W(8), base, { tok: 'line/default', w: 2 });
    const vb = block(s, X(8), W(4), TOP, { kick: c.conclusion.kicker, items: [c.conclusion.text], style: 'text/lead', color: 'text/primary' });
    block(s, X(8), W(4), vb + 48, { kick: c.drivers.kicker, items: c.drivers.items });
    return done('13', s);
  }

  // 14 Решения и шаги, 2 + 6 + 4: шапка (заголовок 1 строка, лид 1 строка) + { head: [решение, владелец и срок],
  // rows: [{ topic, decision, owner }] до 6; next { kicker, text } — вывод под последней линией }
  function decisions(c) {
    const s = open('14', c);
    const ys = table(s, '14', X(0), [[X(2), W(6), c.head[0], 'text/muted'], [X(8), W(4), c.head[1], 'text/muted']],
      c.rows.map(r => [[X(0), W(2), r.topic, 'heading/card'], [X(2), W(6), r.decision, 'text/strong'], [X(8), W(4), r.owner, 'text/body', 'text/secondary']]), 6);
    statement(s, X(0), W(8), ys[ys.length - 1] + 24, c.next);
    return done('14', s);
  }

  // 15 Повестка, 4 + 8 (правое 4 + 4): шапка (заголовок 1 строка, лида нет) + { goal { kicker, text } — цель встречи лидом слева,
  // head: [тема, что решаем], items: [{ topic, text }] до 5 — в тексте время первым }
  function agenda(c) {
    const s = open('15', {...c, tracker: undefined});
    statement(s, X(0), W(4), TOP, c.goal);
    table(s, '15', X(4), [[X(4), W(4), c.head[0], 'text/muted'], [X(8), W(4), c.head[1], 'text/muted']],
      c.items.map(r => [[X(4), W(4), r.topic, 'heading/card'], [X(8), W(4), r.text, 'text/body', 'text/secondary']]), 5);
    return done('15', s);
  }

  const types = { cover, section, oneNumber, numberReasons, twoNumbers, contextAnswer, threeMetrics, threeBlocks, stages, process: processSteps, compare, changes, chart, decisions, agenda };
  // Ошибка не из need (пропущенное поле содержания) — тоже «слайд N (тип NN): …», а не голый TypeError; исходная — в cause
  return Object.fromEntries(Object.entries(types).map(([name, f], n) => [name, c => {
    const no = k.pres.slides.length + 1;
    try { return f(c); } catch (e) { if (e.rt) throw e; throw new Error(`слайд ${no} (тип ${String(n + 1).padStart(2, '0')}): ${e.message}`, { cause: e }); }
  }]));
}

module.exports = { patterns, INK, THIN };
