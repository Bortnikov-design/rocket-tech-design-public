import assert from 'node:assert/strict';
import test from 'node:test';
import {brandFlowSvg} from './flow-static.mjs';

for (const [theme, opaqueEnd, ground, accent] of [
  ['Dark', '0.1573512852191925', '#000000', '#F27931'],
  ['Light', '0.22101826965808868', '#FFFFFF', '#EB6A20'],
]) {
  test(theme + ' uses the full-slide mask from the design reference', () => {
    const svg = brandFlowSvg(theme, 'reference');
    const shade = svg.indexOf('id="reference-top-shade"');
    assert.ok(shade !== -1);
    assert.ok(svg.slice(shade).startsWith(
      'id="reference-top-shade" x1="0%" x2="0%" y1="0%" y2="100%">'
      + '<stop offset="' + opaqueEnd + '" stop-color="' + ground + '"/>'
      + '<stop offset="1" stop-color="' + ground + '" stop-opacity="0"/>',
    ));
    assert.ok(svg.endsWith('<rect width="1920" height="1080" fill="url(#reference-top-shade)"/></svg>'));
    const warmStroke = svg.indexOf('id="reference-accent"');
    assert.ok(warmStroke !== -1);
    assert.ok(svg.slice(warmStroke, svg.indexOf('</linearGradient>', warmStroke)).includes(
      'y1="-144" y2="1080"><stop offset="0" stop-color="' + accent + '"',
    ));
  });
}

test('Light warms the accent and strengthens the cool tracks', () => {
  const svg = brandFlowSvg('Light', 'light');
  assert.ok(svg.includes('stop-color="#4F6884"'));
  assert.ok(svg.includes('stop-color="#FA9454"'));
  assert.match(svg, /stroke="url\(#light-body\)" stroke-width="[\d.]+" opacity="0\.11"/);
});
