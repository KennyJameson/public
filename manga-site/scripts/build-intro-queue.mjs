// 紹介文（intros.json）がまだ無い作品を人気順に並べて public/data/intro-queue.txt に書き出す。
// 毎日の定期実行（紹介文とXの感想を書くClaude）がこのファイルを読んで、上から順に作業する。
// 人気の目安は「日本での今の人気」＝日本語版Wikipediaの直近3か月の月間閲覧数（pageviews.json）。
// 収益の柱は動画配信なので、最近のアニメほど高く（配信されていることが多い）、
// 国内の定額配信にほぼ無いスタジオジブリ作品や、アニメ化されていない漫画は低くする。
// 閲覧数がまだ取れていない作品は、Wikidata の sitelinks（言語版の数）で並べる。
// ただし、もうすぐ始まる・始まったばかりの季節のアニメ（例: 12月〜2月は冬アニメ）は人気に関係なく先頭に置く。
// 新作は閲覧数がまだ無く、人気順だけだとリストに入らないため（2026-12-22）。
// その次の季節（例: 冬の次は春）も、始まる100日前から2番目に置く（2026-12-25）。
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { loadAvailability } from './lib/availability.mjs';
import { focusSeasons, seasonAnimeIds } from './lib/season.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const fr = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const anime = new Map((await read('src/data/catalog/anime.json', { works: [] })).works.map((w) => [w.id, w]));
const mangaWorks = new Map((await read('src/data/catalog/manga-works.json', { works: [] })).works.map((w) => [w.id, w]));
const intros = { ...(await read('src/data/intros.json', { works: {} })).works };
// 1作品1ファイルの紹介文（src/data/intros/<key>.json）も「紹介文あり」に数える
for (const f of await readdir('src/data/intros').catch(() => [])) if (f.endsWith('.json')) intros[f.slice(0, -5)] = true;
// 紹介文を書かない作品（src/data/intro-skip/<key>.json）。新規・書き直しの両方のリストから外す。
// reason が adult（性的な内容が中心・成人向け）はずっと、info（情報不足）は date から90日間だけ外す。
// ただし優先する季節のアニメは放送前に情報が増えるので、info でも30日でリストに戻す。
// 優先する季節: [冬, 春, 夏, 秋, 年だけ発表] のように近い順。どの季節にも入らない作品は -1
const seasons = focusSeasons();
const seasonIds = await Promise.all(seasons.map((s) => seasonAnimeIds(s, [...anime.values()])));
const focusOf = (g) => (g.mangaOnly ? -1 : seasonIds.findIndex((ids) => g.anime.some((id) => ids.has(id))));
const seasonal = new Set(fr.filter((g) => focusOf(g) >= 0).map((g) => g.key));
const skip = new Set();
for (const f of await readdir('src/data/intro-skip').catch(() => [])) {
  if (!f.endsWith('.json')) continue;
  const d = await read(`src/data/intro-skip/${f}`, {});
  if (d.reason === 'info' && (Date.now() - new Date(d.date)) / 86400000 >= (seasonal.has(f.slice(0, -5)) ? 30 : 90)) continue;
  skip.add(f.slice(0, -5));
}
// 新しい作品のページを増やさない間は、優先する季節（1年分）の作品だけを書く（src/data/index-freeze.json）
const freeze = await read('src/data/index-freeze.json', { newWorks: true });
const writable = fr.filter((g) => !skip.has(g.key) && (freeze.newWorks || seasonal.has(g.key)));
const avail = await loadAvailability();
const pageviews = (await read('src/data/catalog/pageviews.json', { items: {} })).items ?? {};
const N = Number(process.env.INTRO_QUEUE_SIZE ?? 600);

const thisYear = new Date().getFullYear();
const recentViews = (key) => {
  const m = pageviews[key]?.months ?? [];
  const last = m.slice(-3);
  return last.length ? last.reduce((sum, [, v]) => sum + v, 0) / last.length : 0;
};
const score = (g) => {
  if (g.mangaOnly) {
    const links = mangaWorks.get(g.key)?.links ?? 0;
    return Math.round(recentViews(g.key) * 0.3) + links;
  }
  const ws = g.anime.map((id) => anime.get(id)).filter(Boolean);
  const verified = ws.some((w) => avail[w.id]) ? 1_000_000 : 0;
  const links = Math.max(0, ...ws.map((w) => w.links ?? 0));
  const latest = Math.max(0, ...ws.map((w) => (w.start ? Number(w.start.slice(0, 4)) : 0)));
  const ghibli = ws.length > 0 && ws.every((w) => (w.studios ?? []).some((s) => s.includes('ジブリ')));
  const k = ghibli ? 0.05 : latest >= thisYear - 3 ? 1.5 : latest >= thisYear - 10 ? 1 : 0.5;
  return verified + Math.round(recentViews(g.key) * k) + links;
};

const clean = (s) => String(s ?? '').replace(/[\t\n]/g, ' ');
const rank = (focus) => (focus < 0 ? seasons.length : focus);
const rows = writable
  .filter((g) => !intros[g.key])
  .map((g) => ({ g, s: score(g), focus: focusOf(g) }))
  .sort((a, b) => rank(a.focus) - rank(b.focus) || b.s - a.s || a.g.key.localeCompare(b.g.key))
  .slice(0, N)
  .map(({ g, s, focus }) => {
    const m = mangaWorks.get(g.key);
    const ws = g.anime.map((id) => anime.get(id)).filter(Boolean);
    const info = g.mangaOnly
      ? `漫画（アニメ化なし）。作者:${m?.authors.join('、') || '不明'}`
      : `アニメ${ws.length}作品（${ws.slice(0, 3).map((w) => w.title).join('、')}）。原作:${g.originals.map((o) => o.title).join('、') || 'オリジナル'}`;
    return [g.key, g.slug, clean(g.title), s, clean(focus >= 0 ? `【${seasons[focus].label}】${info}` : info)].join('\t');
  });

const head = `# 紹介文がまだ無い作品（${seasons.map((s) => s.label).join('→')}${freeze.newWorks ? '→人気順' : '。ほかの作品は休み'}）。列: key\tslug\ttitle\tscore\tinfo`;
await mkdir('public/data', { recursive: true });
await writeFile('public/data/intro-queue.txt', [head, ...rows].join('\n') + '\n');
console.log(`紹介文の作業リスト ${rows.length}件（先頭から ${seasons.map((s) => `${s.label} ${rows.filter((r) => r.includes(`\t【${s.label}】`)).length}件`).join('・')}、紹介文あり ${Object.keys(intros).length}件）`);

// ---- 紹介文の書き直しリスト（public/data/intro-rewrite-queue.txt）----
// 2026-12-19 紹介文を「5パート・見出しつき（sections）」に変更。古い形式（text だけ）の紹介文がある作品を人気順に並べる。
// 毎日の定期実行（10:17の担当1〜4）が上から書き直す。書き直すと sections ができてリストから消える。
const legacyKeys = new Set(Object.keys((await read('src/data/intros.json', { works: {} })).works));
const withSections = new Set();
for (const f of await readdir('src/data/intros').catch(() => [])) {
  if (!f.endsWith('.json')) continue;
  if ((await read(`src/data/intros/${f}`, {})).sections?.length) withSections.add(f.slice(0, -5));
}
// 新しい作品を休んでいる間（index-freeze.json）も、書き直しは季節に関係なく全部の作品が対象。
const rw = fr
  .filter((g) => !skip.has(g.key) && intros[g.key] && !withSections.has(g.key))
  .map((g) => ({ g, s: score(g) }))
  .sort((a, b) => b.s - a.s || a.g.key.localeCompare(b.g.key))
  .map(({ g, s }) => [g.key, g.slug, clean(g.title), s, legacyKeys.has(g.key) ? 'intros.json' : 'file'].join('\t'));
await writeFile('public/data/intro-rewrite-queue.txt', ['# 5パート形式に書き直す作品（人気順）。列: key\tslug\ttitle\tscore\twhere（今の紹介文の場所）', ...rw].join('\n') + '\n');
console.log(`紹介文を書かない作品 ${skip.size}件（作業リストから除外）`);
console.log(`紹介文の書き直しリスト ${rw.length}件（5パート済み ${withSections.size}件）`);

// ---- Xの感想の追い足しリスト（public/data/x-extra-queue.txt）----
// 紹介文がある作品のうち、アニメの感想・漫画の感想（原作漫画がある作品だけ）のどちらかが6件未満の作品を
// 「足りない件数が多い順 → 人気順」に並べる。追い足し担当の定期実行が上から順に感想を足す（手順は X_EXTRA_GUIDE.md）。
// 追い足しで確認した作品（src/data/x-extra/<key>.json の checkedAt）は30日間リストから外す。
const legacyX = (await read('src/data/x-posts.json', { works: {} })).works;
const MAX_X = 6;
const today = new Date();
const xs = {};
const recent = new Set();
const sid = (u) => String(u).match(/status\/(\d+)/)?.[1] ?? u;
const addX = (key, list) => {
  xs[key] ??= { anime: new Set(), manga: new Set() };
  for (const x of list ?? []) xs[key][x.media === 'manga' ? 'manga' : 'anime'].add(sid(x.url));
};
for (const [k, v] of Object.entries(legacyX)) addX(k, v);
for (const f of await readdir('src/data/intros').catch(() => [])) {
  if (!f.endsWith('.json')) continue;
  addX(f.slice(0, -5), (await read(`src/data/intros/${f}`, {})).xPosts);
}
for (const f of await readdir('src/data/x-extra').catch(() => [])) {
  if (!f.endsWith('.json')) continue;
  const d = await read(`src/data/x-extra/${f}`, {});
  addX(f.slice(0, -5), d.xPosts);
  if (d.checkedAt && (today - new Date(d.checkedAt)) / 86400000 < 30) recent.add(f.slice(0, -5));
}
// 原作が漫画か（漫画のみの作品、または原作に漫画がある作品）
const hasManga = (g) => g.mangaOnly || (g.originals ?? []).some((o) => mangaWorks.has(o.id));
const hasAnime = (g) => !g.mangaOnly && (g.anime ?? []).length > 0;
const XN = Number(process.env.X_EXTRA_QUEUE_SIZE ?? 300);
const xRows = fr
  .filter((g) => intros[g.key] && !recent.has(g.key))
  .map((g) => {
    const a = xs[g.key]?.anime.size ?? 0;
    const m = xs[g.key]?.manga.size ?? 0;
    // まず各3件までを埋める作品を優先（足りない件数が多いほど上）
    const need = (hasAnime(g) ? Math.max(0, 3 - a) : 0) + (hasManga(g) ? Math.max(0, 3 - m) : 0);
    const room = (hasAnime(g) ? MAX_X - a : 0) + (hasManga(g) ? MAX_X - m : 0);
    return { g, a, m, need, room, s: score(g) };
  })
  .filter(({ room }) => room > 0)
  .sort((x, y) => y.need - x.need || y.s - x.s || x.g.key.localeCompare(y.g.key))
  .slice(0, XN)
  .map(({ g, a, m }) => [g.key, g.slug, clean(g.title), a, hasManga(g) ? m : '-', hasAnime(g) ? 'アニメあり' : 'アニメなし'].join('\t'));
await writeFile('public/data/x-extra-queue.txt', ['# Xの感想を追い足す作品（足りない順→人気順）。列: key\tslug\ttitle\tアニメの感想数\t漫画の感想数(-は原作漫画なし)\tアニメの有無', ...xRows].join('\n') + '\n');
console.log(`Xの感想の追い足しリスト ${xRows.length}件`);
