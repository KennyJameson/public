// 紹介文ファイル（src/data/intros/*.json）が正しいか確かめる。定期実行が push する前に必ず実行する。
// 使い方: node scripts/check-intros.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';

const dir = 'src/data/intros';
const legacy = JSON.parse(await readFile('src/data/intros.json', 'utf8')).works ?? {};
const errors = [];
let n = 0;
for (const name of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
  n++;
  const key = name.slice(0, -5);
  const err = (m) => errors.push(`${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)$/.test(key)) err('ファイル名は作品キー（Q数字）にする');
  if (legacy[key]) err('intros.json にもう紹介文がある（二重登録）');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  const len = [...String(d.text ?? '').replace(/\s/g, '')].length;
  if (typeof d.text !== 'string' || len < 200 || len > 600) err(`text は200〜600字（今 ${len}字）`);
  if (!Array.isArray(d.sources) || d.sources.length < 1 || d.sources.length > 3) err('sources は1〜3件');
  for (const s of d.sources ?? []) if (!s?.name || !/^https:\/\/[^\s]+$/.test(s?.url ?? '')) err(`sources の形がおかしい: ${JSON.stringify(s)}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.updatedAt ?? '')) err('updatedAt は YYYY-MM-DD');
  const xs = d.xPosts ?? [];
  if (!Array.isArray(xs) || xs.length > 3) err('xPosts は0〜3件の配列');
  for (const x of xs) if (!/^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+$/.test(x?.url ?? '')) err(`xPosts のURLの形がおかしい: ${x?.url}`);
  if (new Set(xs.map((x) => x.url)).size !== xs.length) err('xPosts に同じURLが2回ある');
  for (const k of Object.keys(d)) if (!['title', 'text', 'sources', 'xPosts', 'updatedAt'].includes(k)) err(`知らない項目: ${k}`);
}
if (errors.length) {
  console.error(`NG ${errors.length}件\n` + errors.join('\n'));
  process.exit(1);
}
console.log(`OK 紹介文ファイル ${n}件`);
