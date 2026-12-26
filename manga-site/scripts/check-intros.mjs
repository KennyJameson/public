// 紹介文ファイル（src/data/intros/*.json）と、Xの感想の追い足し（src/data/x-extra/*.json）が正しいか確かめる。
// 定期実行が push する前に必ず実行する。
// 使い方: node scripts/check-intros.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir } from 'node:fs/promises';
import { checkFacts, report } from './check-facts.mjs';

const dir = 'src/data/intros';
const legacy = JSON.parse(await readFile('src/data/intros.json', 'utf8')).works ?? {};
const MAX_X = 6; // Xの感想の上限。アニメ・漫画それぞれ6件まで（media 無しはアニメ扱い）
const mediaOf = (x) => (x?.media === 'manga' ? 'manga' : 'anime');
const badMedia = (x) => x?.media !== undefined && !['anime', 'manga'].includes(x.media);
const overLimit = (xs) => ['anime', 'manga'].filter((m) => xs.filter((x) => mediaOf(x) === m).length > MAX_X);
// ---- 紹介文の5パート（sections）のルール。INTRO_GUIDE.md の3節と同じ ----
const TYPES = ['story', 'creators', 'visuals', 'awards', 'history', 'breakout', 'cast', 'music', 'original', 'recommend', 'world', 'global'];
const ICONS = ['grand-prize', 'category-prize', 'ranking', 'rank-1', 'rank-2', 'rank-3', 'selected'];
const officialIds = new Set();
for (const e of Object.values(JSON.parse(await readFile('src/data/pv.json', 'utf8')).works ?? {})) for (const v of e.videos ?? []) officialIds.add(v.id);
for (const e of Object.values(JSON.parse(await readFile('src/data/theme-songs.json', 'utf8')).works ?? {}))
  for (const g of e.groups ?? []) for (const x of g.songs ?? []) if (x.mv?.id) officialIds.add(x.mv.id);
const chars = (t) => [...String(t ?? '').replace(/\s/g, '')].length;
function checkSections(secs, err) {
  if (secs.length < 3 || secs.length > 5) err(`sections は3〜5パート（今 ${secs.length}）`);
  if (secs[0]?.type !== 'story') err('1つ目のパートは type "story"（あらすじ）');
  const types = secs.map((x) => x?.type);
  if (new Set(types).size !== types.length) err('同じ type のパートが2つある');
  let total = 0;
  secs.forEach((x, i) => {
    const at = `sections[${i}]`;
    for (const k of Object.keys(x ?? {})) if (!['type', 'heading', 'text', 'visuals'].includes(k)) err(`${at} の知らない項目: ${k}`);
    if (!TYPES.includes(x?.type)) err(`${at}.type が候補にない: ${x?.type}`);
    const h = chars(x?.heading);
    if (h < 4 || h > 15) err(`${at}.heading は4〜15字（今 ${h}字）`);
    if (/とは[？?]?$|徹底解説|まとめ$/.test(x?.heading ?? '')) err(`${at}.heading に決まり文句（〜とは／徹底解説／まとめ）を使わない`);
    const t = chars(x?.text);
    total += t;
    if (t < 80 || t > 230) err(`${at}.text は100〜200字が目安（80〜230字まで。今 ${t}字）`);
    const vs = x?.visuals ?? [];
    if (!Array.isArray(vs) || vs.length > 2) err(`${at}.visuals は2つまで`);
    for (const v of Array.isArray(vs) ? vs : []) {
      if (v?.kind === 'staff') { if (!Array.isArray(v.rows) || v.rows.length < 1 || v.rows.length > 8 || v.rows.some((r) => !r?.role || !r?.name)) err(`${at} staff は rows 1〜8行（role・name）`); }
      else if (v?.kind === 'numbers') { if (!Array.isArray(v.items) || v.items.length < 1 || v.items.length > 3 || v.items.some((n) => !n?.value || !n?.label || chars(n.value) > 6)) err(`${at} numbers は items 1〜3個（value 6字まで・label）`); }
      else if (v?.kind === 'award') { if (!ICONS.includes(v.icon) || !v.title || chars(v.title) > 16) err(`${at} award は icon（${ICONS.join('/')}）と title（16字まで）`); }
      else if (v?.kind === 'tags') { if (!Array.isArray(v.items) || v.items.length < 2 || v.items.length > 6 || v.items.some((t) => chars(t) > 12)) err(`${at} tags は2〜6個（1つ12字まで）`); }
      else if (v?.kind === 'youtube') { if (!officialIds.has(v.id) || !v.title) err(`${at} youtube は pv.json か theme-songs.json にある公式動画のIDだけ（今 ${v?.id}）`); }
      else err(`${at} visuals の kind が不明: ${v?.kind}`);
    }
  });
  if (total < 400 || total > 1100) err(`本文の合計は600〜1,000字が目安（400〜1,100字まで。今 ${total}字）`);
}

const errors = [];
let n = 0;
for (const name of (await readdir(dir)).filter((f) => f.endsWith('.json')).sort()) {
  n++;
  const key = name.slice(0, -5);
  const err = (m) => errors.push(`${name}: ${m}`);
  if (!/^(Q\d+|new-[a-z0-9-]+)$/.test(key)) err('ファイル名は作品キー（Q数字）にする');
  let d;
  try { d = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  const hasSections = Array.isArray(d.sections);
  // 古い intros.json にある作品は、5パート形式（sections）での書き直しだけ認める
  if (legacy[key] && !hasSections) err('intros.json にもう紹介文がある（書き直すなら sections 形式で）');
  if (hasSections) checkSections(d.sections, err);
  else {
    const len = [...String(d.text ?? '').replace(/\s/g, '')].length;
    if (typeof d.text !== 'string' || len < 200 || len > 600) err(`text は200〜600字（今 ${len}字）`);
  }
  if (!Array.isArray(d.sources) || d.sources.length < 1 || d.sources.length > 3) err('sources は1〜3件');
  for (const s of d.sources ?? []) if (!s?.name || !/^https:\/\/[^\s]+$/.test(s?.url ?? '')) err(`sources の形がおかしい: ${JSON.stringify(s)}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.updatedAt ?? '')) err('updatedAt は YYYY-MM-DD');
  const xs = d.xPosts ?? [];
  if (!Array.isArray(xs)) err('xPosts は配列');
  else for (const m of overLimit(xs)) err(`xPosts の${m === 'manga' ? '漫画' : 'アニメ'}の感想は${MAX_X}件まで`);
  for (const x of Array.isArray(xs) ? xs : []) if (badMedia(x)) err(`media は "anime" か "manga": ${x.media}`);
  for (const x of Array.isArray(xs) ? xs : []) for (const k of Object.keys(x ?? {})) if (!['url', 'media'].includes(k)) err(`xPosts の知らない項目: ${k}`);
  for (const x of xs) if (!/^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+$/.test(x?.url ?? '')) err(`xPosts のURLの形がおかしい: ${x?.url}`);
  if (new Set(xs.map((x) => x.url)).size !== xs.length) err('xPosts に同じURLが2回ある');
  for (const k of Object.keys(d)) if (!['title', 'text', 'sections', 'sources', 'xPosts', 'updatedAt'].includes(k)) err(`知らない項目: ${k}`);
  if (hasSections && d.text !== undefined) err('sections 形式では text は書かない（本文は各パートの text）');
}

// ---- Xの感想の追い足し ----
const legacyX = JSON.parse(await readFile('src/data/x-posts.json', 'utf8')).works ?? {};
const introKeys = new Set([...Object.keys(legacy), ...(await readdir(dir)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))]);
const xdir = 'src/data/x-extra';
let nx = 0;
for (const name of (await readdir(xdir).catch(() => [])).filter((f) => f.endsWith('.json')).sort()) {
  nx++;
  const key = name.slice(0, -5);
  const err = (m) => errors.push(`x-extra/${name}: ${m}`);
  if (!introKeys.has(key)) err('紹介文がない作品（追い足しは紹介文がある作品だけ）');
  let d;
  try { d = JSON.parse(await readFile(`${xdir}/${name}`, 'utf8')); } catch (e) { err(`JSONが壊れている: ${e.message}`); continue; }
  const xs = d.xPosts ?? [];
  if (!Array.isArray(xs)) { err('xPosts は配列'); continue; }
  for (const x of xs) if (!/^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+$/.test(x?.url ?? '')) err(`xPosts のURLの形がおかしい: ${x?.url}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt ?? '')) err('checkedAt は YYYY-MM-DD');
  for (const k of Object.keys(d)) if (!['title', 'xPosts', 'checkedAt'].includes(k)) err(`知らない項目: ${k}`);
  // 既存の感想（古い x-posts.json と intros/<key>.json）と合わせて重複なし・上限以内
  let base = [];
  try { base = JSON.parse(await readFile(`${dir}/${name}`, 'utf8')).xPosts ?? []; } catch {}
  const id = (u) => String(u).match(/status\/(\d+)/)?.[1] ?? u;
  for (const x of xs) if (badMedia(x)) err(`media は "anime" か "manga": ${x.media}`);
  for (const x of xs) for (const k of Object.keys(x ?? {})) if (!['url', 'media'].includes(k)) err(`xPosts の知らない項目: ${k}`);
  const merged = [...(legacyX[key] ?? []), ...base, ...xs];
  const all = merged.map((x) => id(x.url));
  if (new Set(all).size !== all.length) err('すでにあるポストと同じものが入っている');
  for (const m of overLimit(merged)) err(`既存と合わせて${m === 'manga' ? '漫画' : 'アニメ'}の感想が${MAX_X}件を超えている`);
}
// ---- 名前の書き間違い・英語だけの出典・「放送されています」（check-facts.mjs） ----
const factsOk = report(await checkFacts());
if (errors.length) {
  console.error(`NG ${errors.length}件\n` + errors.join('\n'));
  process.exit(1);
}
if (!factsOk) process.exit(1);
console.log(`OK 紹介文ファイル ${n}件・Xの感想の追い足し ${nx}件`);
