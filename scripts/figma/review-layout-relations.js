// Read-only. Передавайте измеренные узлы, смысловые группы и реальные концы путей.
// Ничего не ищет по всему файлу; схема проверяется только по указанным связям.
function reviewLayoutRelations({rows = [], cardRows = [], cardStyle, verticalGaps = [], panels = [], backdrops = [], links = [], tolerance = 0.75} = {}) {
  if (!(tolerance >= 0 && Number.isFinite(tolerance))) throw Error('Invalid tolerance');
  const issues = [];
  const box = node => {
    const b = node?.absoluteBoundingBox;
    if (!b || !['x', 'y', 'width', 'height'].every(k => Number.isFinite(b[k]))) {
      throw Error(`Missing measured bounds: ${node?.id}`);
    }
    return b;
  };
  const near = (a, b) => Math.abs(a - b) <= tolerance;
  const report = (node, rule, actual, expected) => issues.push({node: node.id, rule, actual, expected});
  if (cardRows.length && (!cardStyle || !['gap', 'radius', 'padding'].every(k => Number.isFinite(cardStyle[k])))) {
    throw Error('Передайте cardStyle из tokens.card_layout');
  }
  for (const nodes of cardRows) {
    for (const node of nodes) {
      if (!Number.isFinite(node.cornerRadius) || !near(node.cornerRadius, cardStyle.radius)) {
        report(node, 'card-radius', node.cornerRadius, cardStyle.radius);
      }
      if (node.layoutMode && node.layoutMode !== 'NONE') {
        for (const side of ['Left', 'Top', 'Right', 'Bottom']) {
          if (!near(node['padding' + side], cardStyle.padding)) {
            report(node, 'card-padding-' + side.toLowerCase(), node['padding' + side], cardStyle.padding);
          }
        }
      }
    }
  }
  for (const {nodes, gap} of rows.concat(cardRows.map(nodes => ({nodes, gap: cardStyle.gap})))) {
    for (let i = 1; i < nodes.length; i++) {
      const a = box(nodes[i - 1]), b = box(nodes[i]);
      const actual = b.x - a.x - a.width;
      if (!near(actual, gap)) report(nodes[i], 'gap', actual, gap);
      if (!near(a.y, b.y)) report(nodes[i], 'row-alignment', b.y, a.y);
    }
  }
  for (const {above, below, minimum} of verticalGaps) {
    if (!Number.isFinite(minimum)) throw Error('Missing minimum vertical gap');
    const a = box(above), b = box(below);
    const actual = b.y - a.y - a.height;
    if (actual + tolerance < minimum) report(below, 'vertical-gap', actual, minimum);
  }
  for (const {node, content, padding} of panels) {
    const p = box(node), c = box(content);
    const actual = {left: c.x - p.x, top: c.y - p.y,
      right: p.x + p.width - c.x - c.width, bottom: p.y + p.height - c.y - c.height};
    for (const [edge, expected] of Object.entries(padding)) {
      if (!(edge in actual) || !Number.isFinite(expected)) throw Error('Invalid padding edge');
      if (!near(actual[edge], expected)) report(node, `padding-${edge}`, actual[edge], expected);
    }
  }
  for (const {node, container} of backdrops) {
    const b = box(node), c = box(container);
    if (!near(b.x, c.x) || !near(b.width, c.width)) report(node, 'backdrop-width', b, c);
  }
  for (const {node, parent, child, start, end} of links) {
    const p = box(parent), c = box(child);
    const expected = [{x: p.x + p.width / 2, y: p.y + p.height}, {x: c.x + c.width / 2, y: c.y}];
    [start, end].forEach((actual, i) => {
      if (!actual || !Number.isFinite(actual.x) || !Number.isFinite(actual.y)) throw Error('Missing path endpoint');
      if (!near(actual.x, expected[i].x) || !near(actual.y, expected[i].y)) {
        report(node, i ? 'link-end' : 'link-start', actual, expected[i]);
      }
    });
  }
  return issues;
}
if (typeof module !== 'undefined') module.exports = {reviewLayoutRelations};
