// node scripts/figma/review-slide-elements.check.js
const assert = require('node:assert/strict');
const {reviewSlideElements} = require('./review-slide-elements.js');

async function check() {
  const text = {
    id: 'label', type: 'TEXT', visible: true, characters: 'Контроль',
    getStyledTextSegments: () => [
      {textStyleId: 'S:body', fillStyleId: '', fills: [{type: 'SOLID', boundVariables: {color: {id: 'theme'}}}]},
      {textStyleId: '', fillStyleId: '', fills: [{type: 'SOLID'}]},
    ],
    absoluteRenderBounds: {x: 30, y: 10, width: 90, height: 20},
  };
  const frame = {id: 'slide', visible: true, children: [text]};
  const icon = {
    id: 'icon', visible: true, width: 24, height: 24,
    absoluteTransform: [[1.25, 0, 0], [0, 1, 0]],
    absoluteRenderBounds: {x: 2, y: 4, width: 30, height: 24},
  };
  const probe = {frame, node: icon, sourceWidth: 24, sourceHeight: 24, labels: [text]};
  const issues = await reviewSlideElements([frame], [probe]);
  assert.deepEqual(issues.map(f => f.rule), ['text-style', 'text-color', 'icon-ratio', 'inspect-icon-label']);
  icon.absoluteTransform = [[0, -1, 0], [1, 0, 0]];
  icon.absoluteRenderBounds.width = 24;
  assert.deepEqual(await reviewSlideElements([], [probe]), []);
  frame.visible = false;
  assert.deepEqual(await reviewSlideElements([frame]), []);
}

check().then(() => console.log('Проверки стилей, пропорций и пересечений прошли.'))
  .catch(error => { console.error(error); process.exitCode = 1; });
