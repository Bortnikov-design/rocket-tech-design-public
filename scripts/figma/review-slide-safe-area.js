// Run in Figma with every slide in both themes and the grid from tokens/tokens.json.
function reviewSlideSafeArea(slides, grid) {
  if (typeof figma !== 'undefined') figma.skipInvisibleInstanceChildren = false;
  const epsilon = 0.1;
  const near = (a, b) => Math.abs(a - b) <= epsilon;
  const backgrounds = /^(Под текст|Под подвал|Фирменная графика · световой поток|Background|Фон)$/i;
  const footerRows = /^(Footer|Нижняя строка|Колонтитул)$/i;
  const footnoteLabels = /^(Сноска|Примечание к слайду|Footnote)(?:\s|[:·.]|$)/i;
  const footnoteText = /^(?:(?:Источник(?:и)?|Примечание|Source(?:s)?|Note)\s*[:·.]|\*\s)/i;
  const footerLabels = /^(Подпись колонтитула|Исходная презентация|Номер (слайда|страницы)|Колонтитул · .*)$/i;
  const findings = [];
  const checks = [];

  for (const slide of slides) {
    const canvas = slide.absoluteBoundingBox;
    const left = grid.margin_x;
    const top = grid.margin_top;
    const right = canvas.width - left;
    const bottom = canvas.height - grid.margin_bottom;
    const footerTop = bottom - grid.footer_height;
    const guides = slide.layoutGrids;
    const footer = [];
    let textCount = 0;
    const report = (node, rule, detail) => findings.push({slide: slide.id, node: node.id, rule, detail});

    const columns = guides.find(guide => guide.pattern === 'COLUMNS' && guide.alignment === 'STRETCH');
    const row = guides.find(guide => guide.pattern === 'ROWS' && guide.alignment === 'STRETCH' && guide.count === 1);
    if (!columns || !near(columns.offset, left) || columns.count !== grid.columns || !near(columns.gutterSize, grid.gutter)
      || !row || !near(row.offset, top) || !near(grid.margin_bottom, top)) {
      report(slide, 'safe-area-guides', {left, top, right, bottom});
    }

    function visit(node, inheritedFooter = false) {
      const isFooterRow = inheritedFooter || footerRows.test(node.name);
      const bounds = node.absoluteBoundingBox;
      if (!node.visible || node.opacity === 0) {
        const hiddenY = bounds && bounds.y - canvas.y;
        if (isFooterRow || (hiddenY !== null && hiddenY >= footerTop - 72)) {
          report(node, 'hidden-footer-layer', {y: hiddenY});
        }
        return;
      }
      if (!bounds) return;
      const x = bounds.x - canvas.x;
      const y = bounds.y - canvas.y;
      const endX = x + bounds.width;
      const endY = y + bounds.height;
      const fillsCanvas = x <= epsilon && y <= epsilon && endX >= canvas.width - epsilon && endY >= canvas.height - epsilon;
      if (backgrounds.test(node.name) && fillsCanvas) return;
      const containsSlideLayers = fillsCanvas && 'children' in node && node.children.length > 0;

      const isText = node.type === 'TEXT' && node.characters.trim() !== '';
      const hasFill = Array.isArray(node.fills) && node.fills.some(paint => paint.visible !== false && paint.opacity !== 0);
      const hasStroke = Array.isArray(node.strokes) && node.strokes.some(paint => paint.visible !== false && paint.opacity !== 0);
      if (isText || (node.type !== 'TEXT' && node.type !== 'SLOT' && !containsSlideLayers && (hasFill || hasStroke))) {
        if (x < left - epsilon || y < top - epsilon || endX > right + epsilon || endY > bottom + epsilon) {
          report(node, 'foreground-outside-safe-area', {x, y, endX, endY});
        }
      }

      if (isText) {
        textCount++;
        const isMainFooter = isFooterRow || footerLabels.test(node.name) || y >= footerTop - epsilon;
        const isFootnote = y >= canvas.height * 0.75 && (footnoteLabels.test(node.name) || footnoteText.test(node.characters.trim()));
        if (isMainFooter || isFootnote) {
          if (node.textCase !== 'UPPER' && node.characters !== node.characters.toUpperCase()) {
            report(node, 'footer-uppercase', {y, endY});
          }
          if (isMainFooter) footer.push({node, y, x, endY, endX});
          if (/^\d+\s*\/\s*\d+$/.test(node.characters.trim()) && !near(endX, right)) {
            report(node, 'folio-right-inset', {endX, right});
          }
        }
      }
      if ('children' in node) node.children.forEach(child => visit(child, isFooterRow));
    }

    slide.children.forEach(child => visit(child));
    const foot = footer.reduce((end, entry) => Math.max(end, entry.endY), 0);
    if (footer.length && !near(foot, bottom)) report(slide, 'footer-bottom-inset', {foot, bottom});
    checks.push({slide: slide.id, textCount, footerLabels: footer.length, footerBottom: footer.length ? foot : null});
  }
  return {checks, findings};
}

if (typeof module !== 'undefined') module.exports = {reviewSlideSafeArea};
