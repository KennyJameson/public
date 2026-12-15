// 紹介文（intros.json）がまだ無い作品を人気順に並べて public/data/intro-queue.txt に書き出す。
// 毎日の定期実行（紹介文とXの感想を書くClaude）がこのファイルを読んで、上から順に作業する。
// 人気の目安は Wikidata の sitelinks（Wikipediaの言語版の数）。
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const fr = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const anime = new Map((await read('src/data/catalog/anime.json', { works: [] })).works.map((w) => [w.id, w]));
const mangaWorks = new Map((await read('src/data/catalog/manga-works.json', { works: [] })).works.map((w) => [w.id, w]));
const intros = (await read('src/data/intros.json', { works: {} })).works;
const avail = (await read('src/data/availability.json', { works: {} })).works;
const N = Number(process.env.INTRO_QUEUE_SIZE ?? 200);

const score = (g) => {
  if (g.mangaOnly) return mangaWorks.get(g.key)?.links ?? 0;
  const ws = g.anime.map((id) => anime.get(id)).filter(Boolean);
  const verified = ws.some((w) => avail[w.id]) ? 1000 : 0;
  return verified + Math.max(0, ...ws.map((w) => w.links ?? 0)) + Math.min(ws.length, 10);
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
