// 配信状況ファイル（src/data/availability/*.json）が正しいか確かめる。配信チェックの定期実行が push する前に必ず実行する。
// 使い方: node scripts/check-availability.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';

const dir = 'src/data/availability';
const vod = JSON.parse(await readFile('src/data/vod.json', 'utf8'));
const vodKeys = new Set(Object.keys(vod.services ?? vod).filter((k) => !k.startsWith('_')));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const errors = [];
// Huluの広告（アクセストレード）はTBS作品の紹介が禁止。TBS系で放送の作品が ngWorks（広告を出さない作品）に入っているかを見る
const official = JSON.parse(await readFile('src/data/official.json', 'utf8'));
const huluNg = JSON.parse(await readFile('src/data/affiliate.json', 'utf8')).services.hulu.candidates.find((c) => c.asp === 'accesstrade')?.ngWorks ?? [];
const onTbs = (key) => /TBS系|TBSテレビ|(^|[^A-Z-])TBS(?=[ 　・、／/])/.test(((official.works ?? official)[key]?.seasons ?? []).map((s) => `${s.broadcast ?? ''} ${s.broadcastNote ?? ''}`).join(' '));
let n = 0;
for (const name of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
  n++;
  const key = name.slice(0, -5);
  const err = (m) => errors.push(`${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)$/.test(key)) err('ファイル名はアニメ作品のキー（Q数字）にする');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt ?? '') || d.checkedAt > today) err('checkedAt は今日までの YYYY-MM-DD');
  if (!d.services || typeof d.services !== 'object' || Array.isArray(d.services)) err('services はオブジェクト（無ければ {}）');
  for (const [k, v] of Object.entries(d.services ?? {})) {
    if (!vodKeys.has(k)) err(`services のキーは vod.json のもの（${[...vodKeys].join(' ')}）。${k} は others に書く`);
    if (typeof v !== 'string' || !v) err(`services.${k} は「見放題」「レンタル」などの文字`);
  }
  if (d.services?.hulu && d.title && onTbs(key) && !huluNg.some((w) => d.title.includes(w))) err(`TBS系で放送の作品。src/data/affiliate.json の hulu → accesstrade の ngWorks に題名「${d.title}」を足す（Huluの広告はTBS作品の紹介が禁止）`);
  if (d.others !== undefined && (!Array.isArray(d.others) || d.others.some((x) => typeof x !== 'string'))) err('others は文字の配列');
  const empty = !Object.keys(d.services ?? {}).length && !(d.others ?? []).length;
  if (empty && d.none !== true) err('配信が1つも無いときは "none": true を書く');
  if (!empty && d.none) err('配信があるのに none が付いている');
  if (d.checked !== undefined && (!d.none || !Array.isArray(d.checked) || !d.checked.length || d.checked.some((x) => typeof x !== 'string' || !x))) err('checked は none の作品だけに書く、サービス名の配列');
  if (d.rental !== undefined && (!d.none || typeof d.rental?.discs !== 'string' || !d.rental.discs || Object.keys(d.rental).some((k) => !['label', 'discs'].includes(k)))) err('rental は none の作品だけに書く。形は { "label": "1999年版のアニメ", "discs": "DVD全13巻" }（label は無くてもよい）');
  if (!Array.isArray(d.sources) || d.sources.length < 1 || d.sources.length > 8) err('sources は1〜8件');
  for (const s of d.sources ?? []) if (!s?.name || !/^https:\/\/[^\s]+$/.test(s?.url ?? '')) err(`sources の形がおかしい: ${JSON.stringify(s)}`);
  for (const k of Object.keys(d)) if (!['title', 'checkedAt', 'services', 'others', 'sources', 'note', 'none', 'checked', 'rental'].includes(k)) err(`知らない項目: ${k}`);
}
// 確認できずに飛ばした作品の記録（skipped/<key>.json）
let skippedCount = 0;
for (const name of (await readdir(`${dir}/skipped`).catch(() => [])).filter((f) => f.endsWith('.json')).sort()) {
  skippedCount++;
  const err = (m) => errors.push(`skipped/${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)$/.test(name.slice(0, -5))) err('ファイル名はアニメ作品のキー（Q数字）にする');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/skipped/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.skippedAt ?? '') || d.skippedAt > today) err('skippedAt は今日までの YYYY-MM-DD');
  if (typeof d.reason !== 'string' || !d.reason) err('reason に飛ばした理由を書く');
  for (const k of Object.keys(d)) if (!['title', 'skippedAt', 'reason'].includes(k)) err(`知らない項目: ${k}`);
}
if (errors.length) {
  console.error(`NG ${errors.length}件\n` + errors.join('\n'));
  process.exit(1);
}
console.log(`OK 配信状況ファイル ${n}件・飛ばした記録 ${skippedCount}件`);
