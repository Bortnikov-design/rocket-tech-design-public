import {access, copyFile, mkdir} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repository = resolve(root, '../..');

async function copyFirstAvailable(target, candidates) {
  try { await access(target); return; } catch {}
  for (const source of candidates) {
    try { await access(source); } catch { continue; }
    await copyFile(source, target);
    return;
  }
  throw new Error(`Не найден ${target}. Добавьте разрешённые файлы Stratos в brand/fonts/stratos-lc/ или задайте ROCKET_FONT_DIR.`);
}

export async function prepareAssets() {
  const assetDirectory = join(root, 'assets');
  await mkdir(assetDirectory, {recursive: true});
  const fontDirectories = [
    process.env.ROCKET_FONT_DIR,
    join(repository, 'brand/fonts/stratos-lc'),
    process.env.HOME && join(process.env.HOME, 'Library/Fonts'),
  ].filter(Boolean);
  const fontPaths = {};
  for (const weight of ['Light', 'Regular', 'Medium']) {
    const name = `StratosLCWeb-${weight}.ttf`;
    const target = join(assetDirectory, name);
    await copyFirstAvailable(target, fontDirectories.flatMap(directory => [
      join(directory, name), join(directory, `StratosLCWeb-${weight} (1).ttf`),
    ]));
    fontPaths[weight] = target;
  }
  for (const color of ['black', 'white']) {
    const name = `wordmark-${color}.svg`;
    await copyFile(join(repository, 'scripts/pptx/assets', name), join(assetDirectory, name));
  }
  return {assetDirectory, fontPaths};
}
