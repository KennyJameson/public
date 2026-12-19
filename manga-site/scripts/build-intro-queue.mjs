// 紹介文（intros.json）がまだ無い作品を人気順に並べて public/data/intro-queue.txt に書き出す。
// 毎日の定期実行（紹介文とXの感想を書くClaude）がこのファイルを読んで、上から順に作業する。
// 人気の目安は「日本での今の人気」＝日本語版Wikipediaの直近3か月の月間閲覧数（pageviews.json）。
// 収益の柱は動画配信なので、最近のアニメほど高く（配信されていることが多い）、
// 国内の定額配信にほぼ無いスタジオジブリ作品や、アニメ化されていない漫画は低くする。
// 閲覧数がまだ取れていない作品は、Wikidata の sitelinks（言語版の数）で並べる。
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { loadAvailability } from './lib/availability.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const fr = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const anime = new Map((await read('src/data/catalog/anime.json', { works: [] })).works.map((w) => [w.id, w]));
const mangaWorks = new Map((await read('src/data/catalog/manga-works.json', { works: [] })).works.map((w) => [w.id, w]));
const intros = { ...(await read('src/data/intros.json', { works: {} })).works };
// 1作品1ファイルの紹介文（src/data/intros/<key>.json）も「紹介文あり」に数える
for (const f of await readdir('src/data/intros').catch(() => [])) if (f.endsWith('.json')) intros[f.slice(0, -5)] = true;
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
const rows = fr
  .filter((g) => !intros[g.key])
  .map((g) => ({ g, s: score(g) }))
  .sort((a, b) => b.s - a.s || a.g.key.localeCompare(b.g.key))
  .slice(0, N)
  .map(({ g, s }) => {
    const m = mangaWorks.get(g.key);
    const ws = g.anime.map((id) => anime.get(id)).filter(Boolean);
    const info = g.mangaOnly
      ? `漫画（アニメ化なし）。作者:${m?.authors.join('、') || '不明'}`
      : `アニメ${ws.length}作品（${ws.slice(0, 3).map((w) => w.title).join('、')}）。原作:${g.originals.map((o) => o.title).join('、') || 'オリジナル'}`;
    return [g.key, g.slug, clean(g.title), s, clean(info)].join('\t');
  });

const head = '# 紹介文がまだ無い作品（人気順）。列: key\tslug\ttitle\tscore\tinfo';
await mkdir('public/data', { recursive: true });
await writeFile('public/data/intro-queue.txt', [head, ...rows].join('\n') + '\n');
console.log(`紹介文の作業リスト ${rows.length}件（紹介文あり ${Object.keys(intros).length}件）`);
