// 作品ページの独自コンテンツ（似ている作品・年表・作者の作品・視聴時間・人気の推移）に使う追加情報を
// Wikidata（CC0）から取って src/data/catalog/extra.json に保存する。
//   anime:     ジャンル・1話/本編の長さ（分）・日本語版Wikipediaの記事名
//   originals: 原作の開始/終了日・作者・ジャンル・日本語版Wikipediaの記事名
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TYPES = ['Q63952888', 'Q1047299', 'Q220898', 'Q20650540'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const qidOf = (uri) => uri.split('/').pop();
const wikiTitle = (url) => (url ? decodeURIComponent(url.split('/wiki/')[1] ?? '') || null : null);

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
  throw new Error('追加情報の取得に失敗しました');
}

const add = (arr, v, max) => v && !arr.includes(v) && arr.length < max && arr.push(v);
const prev = await loadState('extra.json', { fetchedAt: null, anime: {}, originals: {} });

// 1話（映画・OVAは本編）の長さの誤りや抜けは episode-overrides.json で直す（前回のデータを使うときも）
const episodeOverrides = JSON.parse(await readFile('src/data/episode-overrides.json', 'utf8')).works;
const fixDur = (anime) => {
  for (const [id, o] of Object.entries(episodeOverrides)) if (o.minutes) anime[id] = { genres: [], wiki: null, ...anime[id], dur: o.minutes };
  return anime;
};

try {
  const anime = {};
  for (const t of TYPES) {
    const rows = await sparql(`SELECT ?item ?genreJa ?dur ?wiki WHERE {
  ?item wdt:P31 wd:${t} . ?item rdfs:label ?ja . FILTER(LANG(?ja) = "ja")
  OPTIONAL { ?item wdt:P136 ?g . ?g rdfs:label ?genreJa . FILTER(LANG(?genreJa) = "ja") }
  OPTIONAL { ?item p:P2047/psv:P2047 [ wikibase:quantityAmount ?dur ; wikibase:quantityUnit ?unit ] . FILTER(?unit = wd:Q7727) }
  OPTIONAL { ?wiki schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> }
}`);
    for (const r of rows) {
      const a = (anime[qidOf(r.item.value)] ??= { genres: [], dur: null, wiki: null });
      add(a.genres, r.genreJa?.value, 5);
      if (r.dur && !a.dur) a.dur = Math.round(Number(r.dur.value));
      a.wiki ??= wikiTitle(r.wiki?.value);
    }
    console.log(`追加情報（${t}）: ${rows.length}行`);
    await sleep(1500);
  }

  // 同じ作品の二重登録は、外す方のジャンルを残す方に足す
  const sameWorks = JSON.parse(await readFile('src/data/same-works.json', 'utf8')).works;
  for (const [from, to] of Object.entries(sameWorks)) {
    if (anime[to]) for (const g of anime[from]?.genres ?? []) add(anime[to].genres, g, 5);
  }

  // 原作（アニメの原作 + アニメ化されていない漫画）
  const animeList = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8')).works;
  const mangaWorks = JSON.parse(await readFile('src/data/catalog/manga-works.json', 'utf8').catch(() => '{"works":[]}')).works;
  const ids = [...new Set([...animeList.flatMap((w) => w.basedOn.map((b) => b.id)), ...mangaWorks.map((m) => m.id)])];
  const originals = {};
  for (let i = 0; i < ids.length; i += 400) {
    const part = ids.slice(i, i + 400);
    const rows = await sparql(`SELECT ?item ?start ?end ?authorJa ?genreJa ?wiki WHERE {
  VALUES ?item { ${part.map((id) => `wd:${id}`).join(' ')} }
  OPTIONAL { ?item wdt:P577|wdt:P580 ?start }
  OPTIONAL { ?item wdt:P582 ?end }
  OPTIONAL { ?item wdt:P50|wdt:P170 ?au . ?au rdfs:label ?authorJa . FILTER(LANG(?authorJa) = "ja") }
  OPTIONAL { ?item wdt:P136 ?g . ?g rdfs:label ?genreJa . FILTER(LANG(?genreJa) = "ja") }
  OPTIONAL { ?wiki schema:about ?item ; schema:isPartOf <https://ja.wikipedia.org/> }
}`);
    for (const r of rows) {
      const o = (originals[qidOf(r.item.value)] ??= { start: null, end: null, authors: [], genres: [], wiki: null });
      const s = r.start?.value?.slice(0, 10);
      if (s && (!o.start || s < o.start)) o.start = s;
      const e = r.end?.value?.slice(0, 10);
      if (e && (!o.end || e > o.end)) o.end = e;
      add(o.authors, r.authorJa?.value, 3);
      add(o.genres, r.genreJa?.value, 5);
      o.wiki ??= wikiTitle(r.wiki?.value);
    }
    await sleep(1500);
  }
  console.log(`原作の追加情報 ${Object.keys(originals).length}件`);
  await saveState('extra.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', anime: fixDur(anime), originals });
} catch (e) {
  console.warn(`${e.message}。前回のデータを使います`);
  await saveState('extra.json', { ...prev, anime: fixDur(prev.anime) });
}
