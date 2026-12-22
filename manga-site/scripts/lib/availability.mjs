// 配信状況を読む（ビルド用スクリプト向け）。src/data/availability.json と、1作品1ファイルの src/data/availability/*.json の両方。
// 同じ作品が両方にあるときの決まりは merge-availability.mjs（src/lib/catalog.ts と共通）。
import { readFile, readdir } from 'node:fs/promises';
import { mergeAvailability } from './merge-availability.mjs';

export async function loadAvailability(root = 'src/data') {
  const base = JSON.parse(await readFile(`${root}/availability.json`, 'utf8').catch(() => '{"works":{}}')).works ?? {};
  const out = { ...base };
  for (const f of await readdir(`${root}/availability`).catch(() => [])) {
    if (!f.endsWith('.json')) continue;
    const d = JSON.parse(await readFile(`${root}/availability/${f}`, 'utf8'));
    const key = f.slice(0, -5);
    out[key] = mergeAvailability(out[key], d);
  }
  return out;
}

// 確認できずに飛ばした作品（src/data/availability/skipped/<key>.json）。作業リストで30日間うしろに回すためだけに使い、サイトには出さない。
export async function loadSkipped(root = 'src/data') {
  const dir = `${root}/availability/skipped`;
  const out = {};
  for (const f of await readdir(dir).catch(() => [])) {
    if (f.endsWith('.json')) out[f.slice(0, -5)] = JSON.parse(await readFile(`${dir}/${f}`, 'utf8'));
  }
  return out;
}
