// /guide/ の記事データ（src/data/guides/*.json）の検査。書いたら node scripts/check-guides.mjs
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('../src/data/guides/', import.meta.url);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ['TV', '映画', 'OVA', '配信', '特番'];
const NO_CHART_OK = new Set(['baki-junban', 'bungo-stray-dogs-junban', 'danganronpa-junban', 'ghost-in-the-shell-junban', 'higurashi-junban', 'macross-junban', 'naruto-nanjikan', 'one-piece-nanjikan', 'shingeki-nanjikan', 'yurucamp-junban']);
let bad = 0;
for (const file of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
  const errors = [];
  const need = (ok, msg) => { if (!ok) errors.push(msg); };
  let g;
  try { g = JSON.parse(readFileSync(new URL(file, dir), 'utf8')); } catch (e) { console.log(`NG ${file}: JSONが読めない ${e.message}`); bad++; continue; }
  need(['nanjikan', 'junban'].includes(g.type), 'type は nanjikan か junban');
  need(`${g.slug}.json` === file, 'slug とファイル名が違う');
  for (const k of ['keyword', 'name', 'title', 'h1', 'description']) need(typeof g[k] === 'string' && g[k].trim(), `${k} が無い`);
  need(g.work || g.works?.length, 'work（作品ページの slug）が無い');
  need([...(g.title ?? '')].length <= 48, `title が長い（${[...(g.title ?? '')].length}字）`);
  need([...(g.description ?? '')].length >= 60 && [...(g.description ?? '')].length <= 160, `description は60〜160字（${[...(g.description ?? '')].length}字）`);
  need(g.answer?.lead && g.answer?.points?.length >= 2, 'answer.lead と points（2個以上）が要る');
  need(g.entries?.some((e) => e.group === 'main'), 'entries に main が無い');
  for (const e of g.entries ?? []) {
    need(e.title && e.year && KINDS.includes(e.kind) && ['main', 'extra'].includes(e.group), `entries「${e.title}」の kind・year・group を確認`);
    need(e.kind !== 'TV' || e.episodes || e.future, `TV「${e.title}」に episodes が無い`);
    need(!(e.minutes > 60 && e.episodes > 3), `「${e.title}」の minutes は1話の長さ`);
  }
  need(g.pvs?.length >= 3, 'pvs（公式PV）は3本以上');
  for (const v of [...(g.pvs ?? []), ...(g.entries ?? []).flatMap((e) => (e.pv ? [e.pv] : []))]) need(/^[\w-]{11}$/.test(v.id) && v.title && v.channel, `PV「${v.id}」の id・title・channel を確認`);
  for (const s of g.sections ?? []) {
    need(s.h && Array.isArray(s.body), 'sections は h と body[]');
    for (const r of s.table?.rows ?? []) need(r.length === s.table.head.length, `「${s.h}」の表の列の数が合わない`);
    if (s.chart) need(s.chart.title && s.chart.rows?.length >= 2 && s.chart.rows.every((r) => r.label && r.value > 0), `「${s.h}」のグラフの title・rows を確認`);
    if (s.calendar) need(s.calendar.title && DATE.test(s.calendar.start) && DATE.test(s.calendar.goal?.date ?? '') && s.calendar.count > 0, `「${s.h}」の予定表の start・goal・count を確認`);
  }
  // 2026-12-25 の決まり：新しい記事には、画像のほかにグラフか図を入れる（それより前の10本はそのまま）
  need(NO_CHART_OK.has(g.slug) || g.sections?.some((s) => s.chart || s.calendar), 'グラフ（sections[].chart か calendar）が1つも無い');
  need(g.sections?.length >= 2 && g.faq?.length >= 3 && g.notes?.length, 'sections 2個・faq 3個・notes 1個以上');
  need(g.sources?.length && g.sources.every((s) => s.name && /^https?:\/\//.test(s.url)), 'sources が無いかURLがおかしい');
  need(DATE.test(g.checkedAt) && DATE.test(g.updatedAt), 'checkedAt・updatedAt は 2026-12-25 の形');
  for (const m of JSON.stringify(g).matchAll(/\{([a-z]+)\}/g)) need(['main', 'all', 'n'].includes(m[1]), `使えない差しこみ {${m[1]}}`);
  if (errors.length) { bad++; console.log(`NG ${file}\n  ${errors.join('\n  ')}`); } else console.log(`OK ${file}`);
}
process.exit(bad ? 1 : 0);
