// TVアニメの「全何話・何クール」を Wikidata（CC0）から取って src/data/catalog/episodes-run.json に保存する。
// 作品ページの「全何話？」の行で使う（src/lib/episode-count.ts）。
// まちがいを載せないため、話数・放送開始日・放送終了日がそろい、毎週1話の計算と合う作品だけ残す（scripts/lib/cours.mjs）。
// 合わない作品（分割クールなど）は、確かめてから src/data/episode-count.json か season-order/ に手で書く。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';
import { checkRun } from './lib/cours.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const query = `SELECT ?i ?start ?sp ?end ?ep ?eps WHERE {
  ?i wdt:P31 wd:Q63952888 ; wdt:P1113 ?eps .
  ?i p:P580/psv:P580 [ wikibase:timeValue ?start ; wikibase:timePrecision ?sp ] .
  ?i p:P582/psv:P582 [ wikibase:timeValue ?end ; wikibase:timePrecision ?ep ] .
}`;

// 期が別の項目になっている作品（第1期・第2期…）。全部の期を足すと作品全体の話数と合うときだけ使う
const seasonQuery = `SELECT ?s ?i ?start ?sp ?end ?ep ?eps WHERE {
  ?i wdt:P31 wd:Q100269041 .
  { ?i wdt:P179 ?s } UNION { ?s wdt:P527 ?i } UNION { ?i wdt:P361 ?s }
  ?s wdt:P31 wd:Q63952888 .
  OPTIONAL { ?i wdt:P1113 ?eps }
  OPTIONAL { ?i p:P580/psv:P580 [ wikibase:timeValue ?start ; wikibase:timePrecision ?sp ] }
  OPTIONAL { ?i p:P582/psv:P582 [ wikibase:timeValue ?end ; wikibase:timePrecision ?ep ] }
}`;
const day = (v, p) => (v && p?.value === '11' ? v.value.slice(0, 10) : '');

async function sparql(q) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: new URLSearchParams({ query: q, format: 'json' }),
    });
    if (res.ok) return (await res.json()).results.bindings;
    console.warn(`Wikidata: HTTP ${res.status}（${i + 1}回目）`);
    await sleep(10000 * (i + 1));
  }
  throw new Error('話数の取得に失敗しました');
}

const prev = await loadState('episodes-run.json', { fetchedAt: null, source: 'Wikidata (CC0)', works: {} });
try {
  const list = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8')).works;
  const ids = new Set(list.map((w) => w.id));
  const found = {};
  for (const r of await sparql(query)) {
    const id = r.i.value.split('/').pop();
    if (!ids.has(id)) continue;
    const x = (found[id] ??= { eps: new Set(), start: new Set(), end: new Set() });
    x.eps.add(Number(r.eps.value));
    x.start.add(day(r.start, r.sp));
    x.end.add(day(r.end, r.ep));
  }
  const works = {};
  for (const [id, x] of Object.entries(found)) {
    // 値が2つ以上ある（どれが正しいかわからない）作品は使わない
    if (x.eps.size !== 1 || x.start.size !== 1 || x.end.size !== 1) continue;
    const [episodes] = x.eps, [start] = x.start, [end] = x.end;
    const run = checkRun(episodes, start, end);
    if (run) works[id] = { episodes, start, end, ...(run.cours ? { cours: run.cours } : {}) };
  }
  const total = new Map(list.map((w) => [w.id, w.episodes]));
  const series = {};
  for (const r of await sparql(seasonQuery)) {
    const id = r.s.value.split('/').pop();
    if (works[id] || !total.get(id)) continue;
    const x = ((series[id] ??= {})[r.i.value] ??= { eps: new Set(), start: new Set(), end: new Set() });
    if (r.eps) x.eps.add(Number(r.eps.value));
    x.start.add(day(r.start, r.sp));
    x.end.add(day(r.end, r.ep));
  }
  let bySeason = 0;
  for (const [id, items] of Object.entries(series)) {
    const all = Object.values(items);
    const seasons = all
      .filter((x) => x.eps.size === 1 && x.start.size === 1 && x.end.size === 1)
      .map((x) => ({ episodes: [...x.eps][0], start: [...x.start][0], end: [...x.end][0] }))
      .map((x) => ({ ...x, run: checkRun(x.episodes, x.start, x.end) }))
      .filter((x) => x.run)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map(({ run, ...x }) => ({ ...x, ...(run.cours ? { cours: run.cours } : {}) }));
    if (!seasons.length || seasons.reduce((n, x) => n + x.episodes, 0) !== total.get(id)) continue;
    if (seasons.some((x, i) => i && x.start <= seasons[i - 1].end)) continue;
    // more: 次の期の項目がもうある（制作決定など）。1期だけの話数だとわかるように「第1期は」をつける
    works[id] = { episodes: total.get(id), seasons, ...(all.length > seasons.length ? { more: true } : {}) };
    bySeason++;
  }
  console.log(`期ごとの話数の合計が合う作品 ${bySeason}件`);
  console.log(`話数と放送期間が合う作品 ${Object.keys(works).length}件（調べた作品 ${Object.keys(found).length}件）`);
  await saveState('episodes-run.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works });
} catch (e) {
  console.warn(`${e.message}。前回のデータを使います`);
  await saveState('episodes-run.json', prev);
}
