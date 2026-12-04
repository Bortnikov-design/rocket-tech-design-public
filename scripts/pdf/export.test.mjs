import assert from 'node:assert/strict';
import test from 'node:test';
import {applyRocketTechPdfAccentNumber, exportRocketTechPdf} from './export.mjs';
import layout from '../pptx/slide-layout.js';

const position = {left: 0, top: 0, width: 1920, height: 1080};

test('only Light replaces the authored accent-number fill', () => {
  const gradient = {type: 'gradient', gradientKind: 'linear', angleDeg: 90, stops: []};
  const shape = {text: {fill: gradient}};
  assert.equal(applyRocketTechPdfAccentNumber(shape, 'Dark'), shape);
  assert.equal(shape.text.fill, gradient);
  assert.equal(applyRocketTechPdfAccentNumber(shape, 'Light'), shape);
  assert.deepEqual(shape.text.fill, {type: 'solid', color: '#F87528'});
});

function row(name, left, top, width, text = 'УЧЕБНЫЙ ПРИМЕР') {
  return {name, text, kind: 'textbox', position: {left, top, width, height: 20}};
}

function presentation(elements) {
  const result = new Blob(['fixture'], {type: 'application/pdf'});
  const slide = {export: async () => new Blob([JSON.stringify({slide: {position}, elements})])};
  return {
    result,
    slides: {items: [slide]},
    resolve: () => ({}),
    export: async ({format}) => {
      assert.equal(format, 'pdf');
      return result;
    },
  };
}

test('pagination reaches x=1872 and y=1032 with a higher named note', async () => {
  const deck = presentation([row('Meta', 1778, 1012, 94, '01 / 1'), row('Footnote 1', 48, 924, 640)]);
  assert.equal(await exportRocketTechPdf(deck), deck.result);
});

test('pagination inset farther from the right or bottom fails', async () => {
  for (const [left, top] of [[1770, 1012], [1778, 1004]]) {
    const deck = presentation([row('Pagination', left, top, 94, '01 / 1')]);
    await assert.rejects(exportRocketTechPdf(deck), /пагинация должна заканчиваться на x=1872, y=1032/);
  }
});

test('cover date or source anchors the last row without pagination', async () => {
  const note = row('Note 1', 48, 924, 640);
  for (const role of ['Date', 'Source']) {
    const good = presentation([note, row(role, 48, 1012, 640)]);
    const bad = presentation([note, row(role, 48, 1004, 640)]);
    assert.equal(await exportRocketTechPdf(good), good.result);
    await assert.rejects(exportRocketTechPdf(bad), /последняя строка подвала должна заканчиваться на y=1032/);
  }
});

test('a higher named footnote still requires uppercase', async () => {
  const deck = presentation([row('Date', 48, 1012, 640), row('Footnote', 48, 924, 640, 'Сноска')]);
  await assert.rejects(exportRocketTechPdf(deck), /строчные буквы в подвале/);
});

test('title and linked source share the left footer group', () => {
  const title = 'Пример', source = {text: 'Ссылка', url: 'https://example.com/Case'};
  const rows = layout.footerRows({deckName: title, source, meta: '01 / 03'}, value => value.length * 10);
  const byName = name => rows.find(row => row.name === name);
  const deck = byName('Deck'), origin = byName('Source'), pages = byName('Meta');
  assert.equal(deck.box.left, 48);
  assert.equal(deck.box.top, 1012);
  assert.equal(origin.box.top, deck.box.top);
  assert.equal(origin.box.left - deck.box.left - deck.box.width, 64);
  assert.deepEqual(origin.runs, [{text: 'ССЫЛКА', url: source.url}]);
  assert.equal(pages.box.left + pages.box.width, 1872);
});

test('long sources move above the final row and keep the footer anchor', () => {
  const rows = layout.footerRows({
    deckName: 'А'.repeat(90), source: 'Б'.repeat(90), footnote: 'Примечание', meta: '1 / 6',
  }, value => value.length * 10);
  assert.deepEqual(rows.map(({name, box}) => [name, box.top]), [
    ['Meta', 1012], ['Deck', 1012], ['Source', 984], ['Footnote', 956],
  ]);
});
