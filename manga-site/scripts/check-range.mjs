// 「何巻まで」のファイル（src/data/source-range/*.json）が正しいか確かめる。定期実行が push する前に必ず実行する。
// 使い方: node scripts/check-range.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';

const dir = 'src/data/source-range';
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const KEYS = ['title', 'status', 'book', 'bookTitle', 'aired', 'basis', 'upcomingScope', 'upcomingNote', 'nextBook', 'reason', 'checkedAt', 'recheckAt', 'sources'];
const errors = [];
const names = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
for (const name of names) {
  const err = (m) => errors.push(`${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)$/.test(name.slice(0, -5))) err('ファイル名は作業リストの key（Q数字）にする');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  for (const k of Object.keys(d)) if (!KEYS.includes(k)) err(`知らない項目: ${k}`);
  if (!d.title) err('title（作品名）が無い');
  if (!['known', 'unaired', 'pending', 'none'].includes(d.status)) err(`status がおかしい: ${d.status}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt ?? '') || d.checkedAt > today) err('checkedAt は今日までの YYYY-MM-DD');
  if (d.recheckAt !== undefined && !(/^\d{4}-\d{2}-\d{2}$/.test(d.recheckAt) && d.recheckAt > d.checkedAt)) err('recheckAt は checkedAt より後の YYYY-MM-DD');
  const sources = d.sources ?? [];
  if (!Array.isArray(sources) || sources.length > 6) err('sources は6件までの配列');
  else for (const s of sources) if (!s?.name || !/^https:\/\/\S+$/.test(s?.url ?? '')) err(`sources の形がおかしい: ${JSON.stringify(s)}`);
  if (d.status === 'known' || d.status === 'unaired') {
    if (!['漫画', '小説'].includes(d.book)) err('book は「漫画」か「小説」');
    if (sources.length < 1) err('sources（出典）が1件も無い');
  }
  if (d.status === 'known') {
    if (!Array.isArray(d.aired) || !d.aired.length) err('aired（放送済みの期と巻）が無い');
    let prev = 0;
    for (const x of d.aired ?? []) {
      if (!x.label) err('aired の label が無い');
      if (!Number.isInteger(x.volume) || x.volume < 1 || x.volume > 200) err(`volume は整数: ${x.volume}`);
      if (x.volume < prev) err('aired は古い期から順に。巻が前の期より戻っている');
      prev = x.volume;
      if (x.partial !== undefined && x.partial !== true) err('partial は true のときだけ書く');
      if (x.chapter !== undefined && !/まで$/.test(x.chapter)) err('chapter は「第74話まで」の形');
      for (const k of Object.keys(x)) if (!['label', 'volume', 'partial', 'chapter'].includes(k)) err(`aired の知らない項目: ${k}`);
    }
    if (!['official', 'titles', 'media'].includes(d.basis)) err('basis（確認のしかた）は official / titles / media');
    if (d.basis === 'titles' && sources.length < 2) err('basis が titles のときは出典を2件以上（各話の題名と、収録話の題名または巻数の記事）');
    if (d.nextBook !== undefined && !(d.nextBook?.title && Number.isInteger(d.nextBook.volume) && d.nextBook.volume >= 1 && Object.keys(d.nextBook).length === 2)) err('nextBook は { title, volume } の形');
    if (d.nextBook && d.aired?.at(-1)?.partial) err('nextBook は、いまの本を最後まで進んだときだけ書く（partial と一緒に使わない）');
    if (d.upcomingNote !== undefined && (typeof d.upcomingNote !== 'string' || !d.upcomingNote)) err('upcomingNote は文で書く');
  } else if (d.nextBook || d.upcomingNote) err('nextBook・upcomingNote は status が known のときだけ書く');
  else if (d.aired || d.basis) err('aired・basis は status が known のときだけ書く');
  if ((d.status === 'pending' || d.status === 'none') && !d.reason) err('reason に理由を書く');
}
if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`NG ${errors.length}件`);
  process.exit(1);
}
console.log(`OK ${names.length}件`);
