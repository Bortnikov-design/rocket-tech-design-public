import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import layout from '../pptx/slide-layout.js';
import {resolveRocketTechFonts} from './fonts.mjs';
export {resolveRocketTechFonts, rocketTechTypeface} from './fonts.mjs';
export {asArtifactFill} from './fill.mjs';

const {TOK, SLIDE, SAFE, FOOTER_STYLE, BLEED_BACKGROUNDS, assertContentBox, assertFooterAnchors,
  isFooterText, footerRows, lightAccentNumberFill} = layout;
const require = createRequire(import.meta.url);
const footerLinks = new WeakMap();

export async function prepareRocketTechPdf({registerPdfFontFace, canvas, fontDir, fontDirs,
  includeSystemFonts = true, artifactCanvas,
  runtimeNodeModules = process.env.RUNTIME_NODE_MODULES ?? process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES}) {
  const faces = await resolveRocketTechFonts({fontDir, fontDirs, includeSystemFonts});
  let renderer = artifactCanvas;
  if (!renderer && runtimeNodeModules) {
    // Use the renderer belonging to this Artifact Tool runtime, not a global install.
    const artifactRequire = createRequire(join(runtimeNodeModules, '@oai/artifact-tool/package.json'));
    renderer = artifactRequire('skia-canvas');
  }
  for (const { family, path, source } of faces) {
    if (!canvas.GlobalFonts.registerFromPath(path, family)) {
      throw new Error(`Не удалось загрузить ${family} для расчёта строк PDF`);
    }
    await registerPdfFontFace({ family, source });
    if (renderer) renderer.FontLibrary.use(family, [path]);
  }
  // В Node у Artifact Tool должен быть холст для замера строк тем же шрифтом.
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      return renderer ? new renderer.Canvas(width, height) : canvas.createCanvas(width, height);
    }
  };
  return {faces: faces.map(({family, path, weight}) => ({family, path, weight}))};
}

export function applyRocketTechPdfAccentNumber(shape, theme) {
  const color = lightAccentNumberFill(theme);
  if (color) shape.text.fill = {type: 'solid', color};
  return shape;
}

export function addRocketTechPdfFooter(slide, theme, head, options) {
  const style = TOK.typography.styles[FOOTER_STYLE];
  const typeface = 'Stratos LC Web';
  const color = TOK.primitives.color[TOK.themes[theme]['text/muted']];
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  context.font = `${style.size}px "${typeface}"`;
  const rows = footerRows(head, value => context.measureText(value).width, options);
  return rows.map(({name, box, runs, align}) => {
    const shape = slide.shapes.add({name, geometry: 'rect', position: box, fill: 'none',
      line: {fill: 'none', width: 0}});
    shape.text.set([runs.map(({text, url}) => ({
      run: text,
      ...(url ? {link: {uri: url, isExternal: true}} : {}),
    }))]);
    shape.text.style = {typeface, fontSize: style.size, color, alignment: align,
      verticalAlignment: 'top', insets: 0, autoFit: 'none', wrap: 'none'};
    if (runs.some(run => run.url)) {
      const links = [];
      const measure = value => context.measureText(value).width;
      const start = align === 'right' ? box.width - measure(runs.map(run => run.text).join('')) : 0;
      let preceding = '';
      for (const {text, url} of runs) {
        const left = start + measure(preceding);
        preceding += text;
        if (url) links.push({url, left, right: start + measure(preceding)});
      }
      footerLinks.set(shape, links);
    }
    return shape;
  });
}

export async function exportRocketTechPdf(presentation, {pdfLib} = {}) {
  const links = [];
  for (const [index, slide] of presentation.slides.items.entries()) {
    const serialized = await slide.export({format: 'layout'});
    const {slide: {position}, elements} = JSON.parse(await serialized.text());
    const sx = SLIDE.width / position.width, sy = SLIDE.height / position.height;
    const footer = [];
    for (const element of elements) {
      const {name, text, kind, position: box} = element;
      const label = `Слайд ${index + 1}, ${name || kind}`;
      const {left, top, width, height, rotation = 0} = box;
      const bounds = {
        left: (left - position.left) * sx, top: (top - position.top) * sy,
        width: width * sx, height: height * sy, rotation,
      };
      const bleed = !text && Object.hasOwn(BLEED_BACKGROUNDS, name)
        && BLEED_BACKGROUNDS[name] === kind && bounds.left === 0 && bounds.top === 0
        && bounds.width === SLIDE.width && bounds.height === SLIDE.height && rotation === 0;
      if (!bleed) assertContentBox(bounds, label);
      if (text && isFooterText(name, text, bounds.top)) {
        if (text !== text.toUpperCase()) throw Error(`${label}: строчные буквы в подвале`);
        footer.push({name, box: bounds});
        const shape = presentation.resolve(element.id);
        const registered = footerLinks.get(shape);
        const href = shape?.hyperlink;
        for (const link of registered ?? (href?.isExternal ? [{url: href.uri, left: 0, right: width}] : [])) {
          links.push({index, link: link.url, bounds: [
            bounds.left + link.left * sx, bounds.top,
            bounds.left + link.right * sx, bounds.top + bounds.height,
          ]});
        }
      }
    }
    assertFooterAnchors(footer, `Слайд ${index + 1}`);
  }
  const pdf = await presentation.export({format: 'pdf'});
  if (!links.length) return pdf;

  // Artifact Tool retains source hyperlinks in PPTX but omits their PDF annotations.
  const {PDFDocument, PDFString} = pdfLib ?? require('pdf-lib');
  const document = await PDFDocument.load(await pdf.arrayBuffer(), {updateMetadata: false});
  for (const {index, link, bounds: [left, top, right, bottom]} of links) {
    const page = document.getPage(index);
    const {x, y, width, height} = page.getMediaBox();
    const px = width / SLIDE.width, py = height / SLIDE.height;
    const annotation = document.context.obj({
      Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
      Rect: [x + left * px, y + height - bottom * py, x + right * px, y + height - top * py],
      A: {Type: 'Action', S: 'URI', URI: PDFString.of(link)},
    });
    page.node.addAnnot(document.context.register(annotation));
  }
  return new Blob([await document.save()], {type: 'application/pdf'});
}

export async function addRocketTechPdfWordmark(slide, theme) {
  const asset = theme === 'Light' ? 'wordmark-black.svg' : 'wordmark-white.svg';
  const svg = await readFile(new URL(`../pptx/assets/${asset}`, import.meta.url), 'utf8');
  // Фирменные SVG содержат только абсолютные M/C/Z. Переносим контуры как вектор.
  const customPaths = Array.from(svg.matchAll(/<path d="([^"]+)"/g), ([, path]) => ({
    width: 132,
    height: 20,
    commands: Array.from(path.matchAll(/([MCZ])([^MCZ]*)/g)).flatMap(([, op, args]) => {
      if (op === 'Z') return [{ close: {} }];
      const xy = args.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g).map(Number);
      if (op === 'M') return [{ moveTo: { x: xy[0], y: xy[1] } }];
      const curves = [];
      for (let i = 0; i < xy.length; i += 6) {
        const [x1, y1, x2, y2, x, y] = xy.slice(i, i + 6);
        curves.push({ cubicBezTo: { x1, y1, x2, y2, x, y } });
      }
      return curves;
    }),
  }));
  slide.shapes.add({
    name: 'Rocket Tech',
    geometry: 'custom',
    customPaths,
    fill: theme === 'Light' ? '#000000' : '#FFFFFF',
    line: { style: 'solid', fill: 'none', width: 0 },
    position: { left: SAFE.right - 132, top: SAFE.top, width: 132, height: 20 },
  });
}
