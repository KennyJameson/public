// アニメ化されていない漫画を Wikidata（CC0）から取得して
// src/data/catalog/manga-works.json に保存する。
// 人気の目安は「Wikipediaの言語版の数（sitelinks）」。多い順に MANGA_WORKS_TARGET 件（既定2,000）まで。
// 一度載せた作品は次回以降も残す（公開したURLを消さない）。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TARGET = Number(process.env.MANGA_WORKS_TARGET ?? 2000);
const EMPTY = { fetchedAt: null, source: 'Wikidata (CC0)', works: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const qidOf = (uri) => uri.split('/').pop();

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
  throw new Error('漫画一覧の取得に失敗しました');
}

// アニメのまとめに入っている作品（原作ID・タイトル）は除く
const anime = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8')).works;
const animeIds = new Set(anime.flatMap((w) => [w.id, ...w.basedOn.map((b) => b.id)]));
const nt = (t) => t.normalize('NFKC').replace(/[\s　・!！?？]/g, '').toLowerCase();
const animeTitles = [...new Set(anime.flatMap((w) => [w.title, ...w.basedOn.map((b) => b.title)]).map(nt))];
const hasAnime = (title) => {
  const t = nt(title);
  if (!t) return true;
  // 短い名前は完全一致・前方一致だけ（「ゴン」が別作品に含まれるだけで外さない）
  return animeTitles.some((a) => a === t || a.startsWith(t) || (t.length >= 4 && a.includes(t)));
};

const prev = await loadState('manga-works.json', EMPTY);
const prevById = new Map(prev.works.map((w) => [w.id, w]));

let list;
try {
  // 1) アニメ化されていない漫画の一覧（日本語名あり）と人気の目安
  const rows = await sparql(`SELECT ?item ?ja ?links ?country WHERE {
  ?item wdt:P31 wd:Q21198342 ; wikibase:sitelinks ?links .
  ?item rdfs:label ?ja . FILTER(LANG(?ja) = "ja")
  OPTIONAL { ?item wdt:P495 ?country }
  FILTER NOT EXISTS { ?item wdt:P361 ?whole . ?whole wdt:P31 wd:Q21198342 }
  FILTER NOT EXISTS { ?a wdt:P144 ?item . ?a wdt:P31 ?t . VALUES ?t { wd:Q63952888 wd:Q1047299 wd:Q220898 wd:Q20650540 wd:Q1107 wd:Q581714 } }
}`);
  const cand = new Map();
  for (const r of rows) {
    const id = qidOf(r.item.value);
    const c = cand.get(id) ?? { id, title: r.ja.value, links: Number(r.links.value), countries: new Set() };
    if (r.country) c.countries.add(qidOf(r.country.value));
    cand.set(id, c);
  }
  // 日本の作品（国の登録が無いものも含む）だけ。名前がQIDのまま・アニメのある作品は除く
  const ok = (c) =>
    (c.countries.size === 0 || c.countries.has('Q17')) && !/^Q\d+$/.test(c.title) && !animeIds.has(c.id) && !hasAnime(c.title);
  const keep = [...prevById.keys()].filter((id) => cand.has(id) && ok(cand.get(id)));
  const fresh = [...cand.values()]
    .filter((c) => ok(c) && !prevById.has(c.id))
    .sort((a, b) => b.links - a.links || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, TARGET - keep.length))
    .map((c) => c.id);
  const ids = [...keep, ...fresh];
  console.log(`候補 ${cand.size}件 → 掲載 ${ids.length}件（新規 ${fresh.length}件）`);

  // 2) くわしい情報を300件ずつ
  const works = new Map(ids.map((id) => [id, { id, title: cand.get(id).title, en: null, kana: null, authors: [], publishers: [], magazines: [], genres: [], start: null, end: null, links: cand.get(id).links }]));
  for (let i = 0; i < ids.length; i += 300) {
    const part = ids.slice(i, i + 300);
    const det = await sparql(`SELECT ?item ?en ?kana ?authorJa ?pubJa ?magJa ?start ?end ?genreJa WHERE {
  VALUES ?item { ${part.map((id) => `wd:${id}`).join(' ')} }
  OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?item wdt:P1814 ?kana }
  OPTIONAL { ?item wdt:P50 ?au . ?au rdfs:label ?authorJa . FILTER(LANG(?authorJa) = "ja") }
  OPTIONAL { ?item wdt:P123 ?pu . ?pu wdt:P17 wd:Q17 . ?pu rdfs:label ?pubJa . FILTER(LANG(?pubJa) = "ja") }
  OPTIONAL { ?item wdt:P1433 ?mg . ?mg rdfs:label ?magJa . FILTER(LANG(?magJa) = "ja") }
  OPTIONAL { ?item wdt:P577|wdt:P580 ?start }
  OPTIONAL { ?item wdt:P582 ?end }
  OPTIONAL { ?item wdt:P136 ?ge . ?ge rdfs:label ?genreJa . FILTER(LANG(?genreJa) = "ja") }
}`);
    for (const r of det) {
      const w = works.get(qidOf(r.item.value));
      if (!w) continue;
      w.en ??= r.en?.value ?? null;
      w.kana ??= r.kana?.value ?? null;
      const add = (arr, v, max) => v && !arr.includes(v) && arr.length < max && arr.push(v);
      add(w.authors, r.authorJa?.value, 3);
      add(w.publishers, r.pubJa?.value, 2);
      add(w.magazines, r.magJa?.value, 2);
      add(w.genres, r.genreJa?.value, 4);
      const s = r.start?.value?.slice(0, 10);
      if (s && (!w.start || s < w.start)) w.start = s;
      const e = r.end?.value?.slice(0, 10);
      if (e && (!w.end || e > w.end)) w.end = e;
    }
    await sleep(1500);
  }
  list = [...works.values()];
} catch (e) {
  // 取得に失敗しても、前回公開したデータのままビルドを続ける
  console.warn(`${e.message}。前回のデータを使います`);
  list = prev.works.filter((w) => !animeIds.has(w.id));
  await saveState('manga-works.json', { ...prev, works: list });
  process.exit(0);
}

await saveState('manga-works.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works: list });
console.log(`アニメ化されていない漫画 ${list.length}件を保存しました`);
