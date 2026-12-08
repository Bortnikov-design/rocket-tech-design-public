// Read-only layout acceptance checks. Pass explicit targets from the comment journal.
async function reviewCommentLayout(specs) {
  const issues = [];
  let checks = 0;
  const near = (a, b) => Math.abs(a - b) <= 0.6;
  const assert = (ok, code, id, actual) => {
    checks++;
    if (!ok) issues.push({code, id, actual});
  };
  for (const spec of specs) {
    const node = await figma.getNodeByIdAsync(spec.id);
    if (!node) { assert(false, 'MISSING_NODE', spec.id); continue; }
    if (spec.radius !== undefined) assert(near(node.cornerRadius, spec.radius), 'RADIUS', node.id, node.cornerRadius);
    if (spec.width !== undefined) assert(near(node.width, spec.width), 'WIDTH', node.id, node.width);
    if (spec.within) {
      const root = await figma.getNodeByIdAsync(spec.within);
      const a = node.absoluteBoundingBox, b = root?.absoluteBoundingBox;
      assert(b && a.x >= b.x - 0.6 && a.y >= b.y - 0.6 && a.x + a.width <= b.x + b.width + 0.6 &&
        a.y + a.height <= b.y + b.height + 0.6, 'OUTSIDE_SLIDE', node.id, a);
      if (spec.bottom !== undefined) assert(b && near(b.y + b.height - a.y - a.height, spec.bottom),
        'BOTTOM_ANCHOR', node.id);
      if (spec.inset !== undefined) assert(b && a.x >= b.x + spec.inset - 0.6 &&
        a.y >= b.y + spec.inset - 0.6 && a.x + a.width <= b.x + b.width - spec.inset + 0.6 &&
        a.y + a.height <= b.y + b.height - spec.inset + 0.6, 'CARD_CONTENT_PADDING', node.id, a);
    }
    if (spec.centerYOf) {
      const other = await figma.getNodeByIdAsync(spec.centerYOf);
      const a = node.absoluteBoundingBox, b = other?.absoluteBoundingBox;
      assert(b && near(a.y + a.height / 2, b.y + b.height / 2), 'VERTICAL_CENTER', node.id);
    }
    if (spec.borderless) assert(!node.strokes.some(p => p.visible !== false && p.opacity !== 0), 'OUTLINE', node.id);
    if (spec.boundColors) {
      for (const layer of [node, ...(node.findAll?.(() => true) || [])]) {
        for (const prop of ['fills', 'strokes']) {
          if (!Array.isArray(layer[prop])) continue;
          for (const paint of layer[prop]) {
            const id = paint.type === 'SOLID' && paint.boundVariables?.color?.id;
            if (!id) continue;
            const variable = await figma.variables.getVariableByIdAsync(id);
            const expected = variable?.resolveForConsumer(layer).value;
            assert(expected && Math.max(...['r','g','b'].map(k => Math.abs(expected[k]-paint.color[k]))) < 0.005,
              'BOUND_COLOR_RESOLUTION', layer.id, {prop, actual:paint.color, expected});
          }
        }
      }
    }
    // Regions distinguish repeated values by their role (e.g. axis 15% vs hero 15%).
    if (spec.region) {
      const root = await figma.getNodeByIdAsync(spec.region.root);
      const a = node.absoluteBoundingBox, b = root?.absoluteBoundingBox, r = spec.region;
      const x = a?.x - b?.x, y = a?.y - b?.y;
      assert(a && b && x >= r.x - 0.6 && y >= r.y - 0.6 &&
        x + a.width <= r.x + r.width + 0.6 && y + a.height <= r.y + r.height + 0.6,
        'ROLE_REGION', node.id, {x, y, width:a?.width, height:a?.height});
    }
    // Supply ink measured from the final font render; TEXT bounds include leading.
    if (spec.inkWithin) {
      const root = await figma.getNodeByIdAsync(spec.inkWithin.id);
      const a = spec.inkWithin.bounds, b = root?.absoluteBoundingBox;
      const pad = spec.inkWithin.padding, top = a?.y - b?.y;
      assert(a && b && a.x >= b.x + pad - 0.6 && top >= pad - 0.6 &&
        a.x + a.width <= b.x + b.width - pad + 0.6 &&
        a.y + a.height <= b.y + b.height - pad + 0.6, 'INK_PADDING', node.id, a);
      if (spec.inkWithin.maxTop !== undefined)
        assert(top <= spec.inkWithin.maxTop + 0.6, 'METRIC_TOP_ANCHOR', node.id, top);
    }
    if (spec.nativeLine) assert(node.type === 'LINE' && near(node.strokeWeight, 1), 'NATIVE_LINE_1PX', node.id);
    if (spec.equalSides) {
      const m = node.absoluteTransform;
      const w = node.width * Math.hypot(m[0][0], m[1][0]);
      const h = node.height * Math.hypot(m[0][1], m[1][1]);
      assert(near(w, h), 'SHAPE_PROPORTIONS', node.id, {w, h});
    }
    if (spec.after) {
      const previous = await figma.getNodeByIdAsync(spec.after);
      assert(previous && near(node.absoluteBoundingBox.x - previous.absoluteBoundingBox.x - previous.width, spec.gap),
        'CARD_GAP', node.id);
    }
    if (spec.badge) {
      const text = node.children.find(n => n.type === 'TEXT' && n.visible);
      assert(text && node.layoutSizingHorizontal === 'HUG' && node.cornerRadius >= node.height / 2 &&
        near(node.width, text.width + node.paddingLeft + node.paddingRight), 'BADGE_HUG', node.id);
    }
    if (spec.list) {
      for (const row of node.children) {
        const marker = row.children.find(n => n.name === 'Маркер');
        const text = row.children.find(n => n.type === 'TEXT');
        assert(marker && text && near(text.x - marker.x - marker.width, 12), 'BULLET_GAP', row.id);
        if (!marker || !text) continue;
        const dot = marker.children[0];
        assert(dot && near(dot.width, dot.height) && dot.type === 'INSTANCE', 'BULLET_INSTANCE', marker.id);
        const line = text.lineHeight.unit === 'PIXELS' ? text.lineHeight.value : text.fontSize * 1.35;
        assert(dot && near(dot.y + dot.height / 2, line / 2), 'BULLET_FIRST_LINE', marker.id);
        assert(!!text.textStyleId, 'TEXT_STYLE', text.id);
      }
    }
  }
  return {checks, passed: issues.length === 0, issues};
}
