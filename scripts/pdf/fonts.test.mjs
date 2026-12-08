import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {BRAND_FACES, resolveRocketTechFonts, rocketTechTypeface} from './fonts.mjs';
import {prepareRocketTechPdf} from './export.mjs';

async function fixture(t, {medium = 'StratosLCWeb-Medium (1).ttf'} = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'rocket-font-check-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  for (const [i, name] of ['StratosLCWeb-Light.ttf', 'StratosLCWeb-Regular.ttf', medium].entries()) {
    if (name) await writeFile(join(dir, name), Buffer.from([i + 1]));
  }
  return dir;
}

test('finds installed duplicate filenames and keeps all three faces', async t => {
  const fontDir = await fixture(t);
  const faces = await resolveRocketTechFonts({fontDir, fontDirs: []});
  assert.deepEqual(faces.map(face => face.weight), [300, 400, 500]);
  assert.equal(faces[2].path, join(fontDir, 'StratosLCWeb-Medium (1).ttf'));
  assert.deepEqual(faces.map(face => [...face.source]), [[1], [2], [3]]);
  await writeFile(join(fontDir, 'StratosLCWeb-Medium.ttf'), Buffer.from([4]));
  assert.equal((await resolveRocketTechFonts({fontDir, fontDirs: []}))[2].source[0], 4);
});

test('automatically searches configured directories without copying fonts', async t => {
  const dir = await fixture(t);
  const parent = join(dir, 'available'); await mkdir(parent);
  const faces = await resolveRocketTechFonts({fontDir: parent, fontDirs: [dir], includeSystemFonts: false});
  assert.ok(faces.every(face => face.path.startsWith(dir)));
});

test('missing Medium fails before any partial renderer registration', async t => {
  const fontDir = await fixture(t, {medium: null});
  const calls = [];
  await assert.rejects(prepareRocketTechPdf({fontDir, fontDirs: [],
    canvas: {GlobalFonts: {registerFromPath: (...args) => calls.push(args)}},
    registerPdfFontFace: (...args) => calls.push(args),
  }), /StratosLCWeb-Medium/);
  assert.equal(calls.length, 0);
});

test('registers the same files for measurement, rendering and PDF embedding', async t => {
  const fontDir = await fixture(t);const measure=[], embed=[], render=[];
  const previous = globalThis.OffscreenCanvas;
  t.after(() => {globalThis.OffscreenCanvas = previous;});
  class Canvas {constructor(width, height) {this.width=width;this.height=height;}}
  const result = await prepareRocketTechPdf({fontDir, fontDirs: [],
    canvas: {GlobalFonts: {registerFromPath: (path, family) => {measure.push([family,path]);return true;}}},
    registerPdfFontFace: config => embed.push(config),
    artifactCanvas: {Canvas, FontLibrary: {use: (family, paths) => render.push([family,paths[0]])}},
  });
  assert.deepEqual(measure, render);
  assert.deepEqual(embed.map(face => face.family), BRAND_FACES.map(face => face.family));
  assert.deepEqual(result.faces.map(face => [face.family,face.path]), measure);
  assert.ok(new OffscreenCanvas(100,50) instanceof Canvas);
  for (const weight of [300,'Light',400,'Regular',500,'Medium']) {
    assert.ok(embed.some(face => face.family === rocketTechTypeface(weight)));
  }
});

test('a font rejected by the measurement engine is not silently replaced', async t => {
  const fontDir = await fixture(t);
  await assert.rejects(prepareRocketTechPdf({fontDir, fontDirs: [],
    canvas: {GlobalFonts: {registerFromPath: () => false}}, registerPdfFontFace() {},
  }), /Не удалось загрузить Stratos/);
});
