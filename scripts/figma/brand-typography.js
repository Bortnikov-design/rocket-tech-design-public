// В use_figma передай редактируемый текстовый слой или корень нового слайда.
async function withBrandTypography(target, edit) {
  const collections = await figma.variables.getLocalVariableCollectionsAsync();
  const typography = collections.find(c => c.name === 'Typography');
  const agent = typography?.modes.find(m => m.name === 'Agent');
  const brand = typography?.modes.find(m => m.name === 'Brand');
  if (!agent || !brand) throw Error('В файле нужны режимы Typography Agent и Brand');

  const original = target.explicitVariableModes[typography.id];
  const inheritedBrand = !original && target.resolvedVariableModes[typography.id] === brand.modeId;
  const family = 'Stratos LC Web';
  const weights = ['Light', 'Regular', 'Medium'];
  const available = (await figma.listAvailableFontsAsync()).map(f => f.fontName);
  let direct = weights.every(style => available.some(f => f.family === family && f.style === style));
  if (direct) {
    try { await Promise.all(weights.map(style => figma.loadFontAsync({family, style}))); }
    catch { direct = false; }
  }
  if (!direct) {
    const needed = available.filter(f => ['Fira Sans Condensed', 'Exo 2'].includes(f.family)
      || (['Noto Sans', 'Noto Sans Symbols', 'Noto Sans Symbols2'].includes(f.family)
        && ['Medium', 'Regular'].includes(f.style)));
    await Promise.all(needed.map(f => figma.loadFontAsync(f)));
  }
  let result;
  try {
    target.setExplicitVariableModeForCollection(typography, direct ? brand.modeId : agent.modeId);
    result = await edit(target);
  } finally {
    if (inheritedBrand) target.clearExplicitVariableModeForCollection(typography);
    else target.setExplicitVariableModeForCollection(typography, brand.modeId);
  }
  return result;
}

// Проверяй готовые слайды целиком, включая собственные режимы вложенных экземпляров.
async function verifyBrandTypography(roots) {
  const c = (await figma.variables.getLocalVariableCollectionsAsync()).find(t => t.name === 'Typography');
  const brand = c?.modes.find(m => m.name === 'Brand');
  if (!brand) throw Error('В файле отсутствует Typography/Brand');
  const issues = [];
  const missingFonts = [];
  const pagesOutsideBrand = [];
  let checked = 0;
  function visit(n) {
    if ('visible' in n && !n.visible) return;
    if (n.type === 'PAGE' && n.explicitVariableModes[c.id] !== brand.modeId) pagesOutsideBrand.push(n.id);
    if (n.type === 'TEXT' && n.characters.trim()) {
      checked++;
      const runs = n.getStyledTextSegments(['fontName', 'textStyleId']);
      if (n.hasMissingFont) missingFonts.push(n.id);
      if (n.hasMissingFont || n.resolvedVariableModes[c.id] !== brand.modeId || runs.some(r =>
        !r.textStyleId || r.fontName.family !== 'Stratos LC Web'
        || !['Light', 'Regular', 'Medium'].includes(r.fontName.style))) issues.push(n.id);
    }
    if ('children' in n) n.children.forEach(visit);
  }
  roots.forEach(visit);
  const ok = checked > 0 && !issues.length && !pagesOutsideBrand.length;
  return {ok, checked, issues, missingFonts, pagesOutsideBrand};
}
