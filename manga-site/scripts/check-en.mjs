// 英語版の中身（src/data/en/*.json）が EN_GUIDE.md のルールどおりか確かめる。
// 定期実行が push する前に必ず実行する。
// 使い方: node scripts/check-en.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';

const dir = 'src/data/en';
const KINDS = ['Story', 'From Japan', 'The creators', 'The look', 'Awards', 'History', 'Why it blew up', 'Characters & cast', 'Music', 'Anime vs. manga', 'The world', 'Who it’s for'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/;
const words = (t) => String(t ?? '').trim().split(/\s+/).filter(Boolean).length;
const https = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
const today = new Date().toISOString().slice(0, 10);

const files = (await readdir(dir).catch(() => [])).filter((f) => f.endsWith('.json'));
const errors = [];
for (const f of files) {
  const err = (m) => errors.push(`${f}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)\.json$/.test(f)) err('ファイル名は作品キー（例 Q55522899.json・new-demons-crest.json）');
  let c;
  try { c = JSON.parse(await readFile(`${dir}/${f}`, 'utf8')); } catch (e) { err(`JSONが読めない: ${e.message}`); continue; }
  for (const k of Object.keys(c)) if (!['title', 'sections', 'us', 'usNoneCheckedAt', 'sources', 'updatedAt'].includes(k)) err(`知らない項目: ${k}`);
  if (c.title !== undefined && (typeof c.title !== 'string' || CJK.test(c.title))) err('title は英語の作品名');
  const secs = c.sections ?? [];
  if (!Array.isArray(secs) || secs.length < 4 || secs.length > 6) err(`sections は4〜6パート（今 ${secs.length}）`);
  if (secs[0]?.kind !== 'Story') err('1つ目のパートは kind "Story"');
  if (!secs.some((s) => s?.kind === 'From Japan')) err('kind "From Japan" のパートが必要');
  const kinds = secs.map((s) => s?.kind);
  if (new Set(kinds).size !== kinds.length) err('同じ kind のパートが2つある');
  let total = 0;
  secs.forEach((s, i) => {
    const at = `sections[${i}]`;
    for (const k of Object.keys(s ?? {})) if (!['kind', 'heading', 'text'].includes(k)) err(`${at} の知らない項目: ${k}`);
    if (!KINDS.includes(s?.kind)) err(`${at}.kind が候補にない: ${s?.kind}`);
    const h = String(s?.heading ?? '');
    if (h.length < 8 || h.length > 60) err(`${at}.heading は8〜60文字（今 ${h.length}）`);
    if (CJK.test(h) || CJK.test(s?.text ?? '')) err(`${at} に日本語の文字がある（ローマ字か英語にする）`);
    const w = words(s?.text);
    total += w;
    const [min, max] = s?.kind === 'From Japan' ? [120, 320] : [60, 200];
    if (w < min || w > max) err(`${at}.text は${min}〜${max}語（今 ${w}語）`);
    // 配信サービス名は事実（「Netflixで世界配信」など）なら書いてよい。料金・無料体験は書かない
    if (/free trial|\$\d|per month|subscription price/i.test(s?.text ?? '')) err(`${at} 本文に料金・無料体験を書かない`);
  });
  if (total && (total < 400 || total > 1100)) err(`本文の合計は400〜1,100語（今 ${total}語）`);
  const us = c.us ?? [];
  if (!Array.isArray(us)) err('us は配列');
  us.forEach((u, i) => {
    if (!u?.service) err(`us[${i}].service が無い`);
    if (!https(u?.url)) err(`us[${i}].url は https のURL（作品ページ）`);
    if (!DATE.test(u?.checkedAt ?? '') || u.checkedAt > today) err(`us[${i}].checkedAt は確認した日 YYYY-MM-DD`);
    if (u?.source !== undefined && !https(u.source)) err(`us[${i}].source は https のURL`);
  });
  if (c.usNoneCheckedAt !== undefined && (!DATE.test(c.usNoneCheckedAt) || c.usNoneCheckedAt > today)) err('usNoneCheckedAt は YYYY-MM-DD');
  if (us.length && c.usNoneCheckedAt) err('us と usNoneCheckedAt は片方だけ');
  const src = c.sources ?? [];
  if (!Array.isArray(src) || src.length < 2 || src.length > 8) err('sources は2〜8件');
  for (const s of Array.isArray(src) ? src : []) if (!s?.name || !https(s?.url)) err(`sources に name と https の url が必要: ${JSON.stringify(s)}`);
  if (!DATE.test(c.updatedAt ?? '')) err('updatedAt は YYYY-MM-DD');
}
if (errors.length) {
  console.log(`NG ${errors.length}件`);
  for (const e of errors) console.log('- ' + e);
  process.exit(1);
}
console.log(`OK（${files.length}ファイル）`);
