// 「見る順番」の期のファイル（src/data/season-order/*.json）が正しいか確かめる。
// 使い方: node scripts/check-season-order.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';

const dir = 'src/data/season-order';
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const SKIP = ['総集編', '先行上映', '番外編', 'OVA'];
const DATE = /^\d{4}-\d{2}(-\d{2})?$/;
const errors = [];
const names = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
for (const name of names) {
  const err = (m) => errors.push(`${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)\.json$/.test(name)) err('ファイル名はTVアニメのQ数字にする');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  for (const k of Object.keys(d)) if (!['title', 'seasons', 'works', 'checkedAt', 'sources'].includes(k)) err(`知らない項目: ${k}`);
  if (!d.title) err('title（作品名）が無い');
  if (!Array.isArray(d.seasons) || !d.seasons.length) err('seasons が無い');
  let prev = '';
  for (const s of d.seasons ?? []) {
    for (const k of Object.keys(s)) if (!['label', 'name', 'start', 'episodes', 'note', 'cours'].includes(k)) err(`seasons の知らない項目: ${k}`);
    if (!s.label) err('label が無い');
    if (!DATE.test(s.start ?? '')) err(`start は YYYY-MM か YYYY-MM-DD: ${s.start}`);
    else if (s.start > today) err(`これから放送する期は書かない: ${s.label}`);
    if (s.start < prev) err('seasons は放送順に');
    prev = s.start;
    if (s.episodes !== undefined && (!Number.isInteger(s.episodes) || s.episodes < 1)) err(`episodes は整数: ${s.episodes}`);
  }
  for (const [k, w] of Object.entries(d.works ?? {})) {
    if (!/^Q\d+$/.test(k)) err(`works のキーはQ数字: ${k}`);
    if (w.skip !== undefined && !SKIP.includes(w.skip)) err(`skip は ${SKIP.join('・')} のどれか: ${w.skip}`);
    if (w.start !== undefined && !DATE.test(w.start)) err(`works の start の形がおかしい: ${w.start}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt ?? '') || d.checkedAt > today) err('checkedAt は今日までの YYYY-MM-DD');
  if (!d.sources?.length) err('sources（出典）が無い');
  for (const s of d.sources ?? []) if (!s?.name || !/^https:\/\/\S+$/.test(s?.url ?? '')) err(`sources の形がおかしい: ${JSON.stringify(s)}`);
}
if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`NG ${errors.length}件`);
  process.exit(1);
}
console.log(`OK ${names.length}件`);
