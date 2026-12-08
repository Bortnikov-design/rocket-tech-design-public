import {readdir, readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const BRAND_FACES = Object.freeze([
  {family: 'Stratos LC Web Light', file: 'StratosLCWeb-Light.ttf', weight: 300},
  {family: 'Stratos LC Web', file: 'StratosLCWeb-Regular.ttf', weight: 400},
  {family: 'Stratos LC Web Medium', file: 'StratosLCWeb-Medium.ttf', weight: 500},
]);

function systemFontDirs() {
  const home = homedir();
  if (process.platform === 'darwin') return [join(home, 'Library/Fonts'), '/Library/Fonts'];
  if (process.platform === 'win32') return [
    process.env.WINDIR && join(process.env.WINDIR, 'Fonts'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Microsoft/Windows/Fonts'),
  ].filter(Boolean);
  return [join(home, '.local/share/fonts'), join(home, '.fonts'), '/usr/local/share/fonts', '/usr/share/fonts'];
}

function fontKey(name) {
  return name.replace(/\s*\(\d+\)(?=\.[^.]+$)/, '').replace(/[\s_-]/g, '').toLowerCase();
}

async function fontFiles(directory, depth = 0) {
  let entries;
  try { entries = await readdir(directory, {withFileTypes: true}); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(error.code)) return [];
    throw error;
  }
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(directory, entry.name);
    if (entry.isFile() && /\.(ttf|otf)$/i.test(entry.name)) files.push({path, name: entry.name});
    else if (entry.isDirectory() && depth < 3) files.push(...await fontFiles(path, depth + 1));
  }
  return files;
}

// Finds fonts already available to the user. Never installs, downloads or commits them.
export async function resolveRocketTechFonts({fontDir, fontDirs, includeSystemFonts = true} = {}) {
  // An explicit fontDirs list replaces default discovery (useful for bounded environments).
  const defaults = fontDirs ?? [process.env.ROCKET_FONT_DIR,
    fileURLToPath(new URL('../../brand/fonts/stratos-lc/', import.meta.url)),
    ...(includeSystemFonts ? systemFontDirs() : [])];
  const directories = [...new Set([
    fontDir, ...defaults,
  ].filter(Boolean).map(directory => resolve(directory)))];
  const indices = await Promise.all(directories.map(directory => fontFiles(directory)));
  const faces = [];
  for (const face of BRAND_FACES) {
    const expected = fontKey(face.file).replace(/\.ttf$/, '');
    let match;
    for (const files of indices) {
      match = files.find(file => file.name === face.file)
        ?? files.find(file => fontKey(file.name).replace(/\.(ttf|otf)$/, '') === expected);
      if (match) break;
    }
    if (!match) throw Error(`Не найден ${face.file}. Проверены локальные папки: ${directories.join(', ')}. Укажите ROCKET_FONT_DIR с лицензированными файлами Stratos LC Web.`);
    const source = await readFile(match.path);
    if (!source.length) throw Error(`Пустой файл шрифта: ${match.path}`);
    faces.push({...face, path: match.path, source});
  }
  return faces;
}

// Use the original text weight when replacing an editor's temporary font for export.
export function rocketTechTypeface(weight = 400) {
  const value = typeof weight === 'string' ? weight.trim().toLowerCase().replace(/[-_\s]+/g, '') : weight;
  if (value === 'light' || (Number.isFinite(Number(value)) && Number(value) < 400)) return BRAND_FACES[0].family;
  if (['medium', 'semibold', 'bold'].includes(value) || Number(value) >= 500) return BRAND_FACES[2].family;
  return BRAND_FACES[1].family;
}
