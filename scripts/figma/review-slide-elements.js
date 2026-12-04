// Для use_figma: передайте проверяемые слайды и исходные размеры пиктограмм.
// Соотношение берётся из viewBox или из корня мастера, а не из размера плитки.
async function reviewSlideElements(frames, icons = []) {
  const findings = [];
  function report(frame, node, rule, details) {
    findings.push({slide: frame.id, node: node.id, rule, details});
  }
  function walk(frame, node) {
    if (!node.visible) return;
    if (node.type === 'TEXT' && node.characters.trim()) {
      const runs = node.getStyledTextSegments(['textStyleId', 'fills', 'fillStyleId']);
      if (runs.some(run => !run.textStyleId)) {
        report(frame, node, 'text-style', 'Есть фрагмент без текстового стиля');
      }
      if (runs.some(run => !run.fillStyleId && run.fills.some(paint =>
        paint.visible !== false && paint.type === 'SOLID' && !paint.boundVariables?.color))) {
        report(frame, node, 'text-color', 'Есть заливка без привязки к цвету темы');
      }
    } else if (node.children) {
      for (const child of node.children) walk(frame, child);
    }
  }
  for (const frame of frames) walk(frame, frame);
  for (const {frame, node, sourceWidth, sourceHeight, labels = []} of icons) {
    if (!frame || !node || !(sourceWidth > 0 && sourceHeight > 0)) {
      throw new Error('Для сравнения нужны слайд, слой и исходные ширина и высота');
    }
    if (!node.visible) continue;
    // Учитываем масштаб родительских групп; поворот сам по себе пропорций не меняет.
    const [[a, b], [c, d]] = node.absoluteTransform;
    const width = Math.hypot(a, c) * node.width;
    const height = Math.hypot(b, d) * node.height;
    const expectedWidth = height * sourceWidth / sourceHeight;
    if (Math.abs(width - expectedWidth) > Math.max(0.5, expectedWidth * 0.01)) {
      report(frame, node, 'icon-ratio', {width, height, sourceWidth, sourceHeight});
    }
    const icon = node.absoluteRenderBounds;
    if (!icon) continue;
    for (const label of labels) {
      const ink = label.absoluteRenderBounds;
      if (!label.visible || !ink) continue;
      const w = Math.min(icon.x + icon.width, ink.x + ink.width) - Math.max(icon.x, ink.x);
      const h = Math.min(icon.y + icon.height, ink.y + ink.height) - Math.max(icon.y, ink.y);
      if (w > 0.5 && h > 0.5) report(frame, node, 'inspect-icon-label', {label: label.id, w, h});
    }
  }
  return findings;
}

if (typeof module !== 'undefined') module.exports = {reviewSlideElements};
