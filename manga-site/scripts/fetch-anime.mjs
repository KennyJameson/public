// Wikidata（構造化データはCC0）からアニメ作品の一覧を取得して
// src/data/catalog/anime.json に保存する。Cloudflare Pagesのビルド時に毎回実行する。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';

// 取得する作品の種類（Wikidataの「分類」）
const TYPES = {
  Q63952888: 'TVアニメ',
  Q1047299: 'Webアニメ',
  Q220898: 'OVA',
  Q20650540: 'アニメ映画',
};

const query = (qid) => `
SELECT ?item ?ja ?en ?links ?kana ?start ?pub ?eps ?site ?based ?basedJa ?basedEn ?studioJa WHERE {
  ?item wdt:P31 wd:${qid} .
  ?item rdfs:label ?ja . FILTER(LANG(?ja) = "ja")
  OPTIONAL { ?item rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?item wikibase:sitelinks ?links }
  OPTIONAL { ?item wdt:P1814 ?kana }
  OPTIONAL { ?item wdt:P580 ?start }
  OPTIONAL { ?item wdt:P577 ?pub }
  OPTIONAL { ?item wdt:P1113 ?eps }
  OPTIONAL { ?item wdt:P856 ?site }
  OPTIONAL { ?item wdt:P144 ?based . ?based rdfs:label ?basedJa . FILTER(LANG(?basedJa) = "ja")
    OPTIONAL { ?based rdfs:label ?basedEn . FILTER(LANG(?basedEn) = "en") } }
  OPTIONAL { ?item wdt:P272 ?studio . ?studio rdfs:label ?studioJa . FILTER(LANG(?studioJa) = "ja") }
}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(qid) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(`${ENDPOINT}?format=json&query=${encodeURIComponent(query(qid))}`, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA },
    });
    if (res.ok) return (await res.json()).results.bindings;
    console.warn(`${qid}: HTTP ${res.status}（${i + 1}回目）`);
    await sleep(10000 * (i + 1));
  }
  throw new Error(`${qid} の取得に失敗しました`);
}

const qidOf = (uri) => uri.split('/').pop();
const day = (v) => (v ? v.slice(0, 10) : null);

// 公式の表記と違う作品名は title-overrides.json で直す（前回のデータを使うときも）
const titleOverrides = JSON.parse(await readFile('src/data/title-overrides.json', 'utf8')).titles;
const fixTitle = (w) => (titleOverrides[w.id] ? { ...w, title: titleOverrides[w.id] } : w);

const works = {};
for (const [qid, typeLabel] of Object.entries(TYPES)) {
  let rows;
  try {
    rows = await run(qid);
  } catch (e) {
    // 取得に失敗しても、前回公開したデータのままビルドを続ける
    console.warn(`${e.message}。前回のデータを使います`);
    const prev = await loadState('anime.json', { fetchedAt: null, source: 'Wikidata (CC0)', works: [] });
    await saveState('anime.json', { ...prev, works: prev.works.map(fixTitle) });
    process.exit(0);
  }
  for (const r of rows) {
    const id = qidOf(r.item.value);
    const w = (works[id] ??= {
      id,
      slug: id.toLowerCase(),
      title: r.ja.value,
      en: null,
      links: 0,
      kana: null,
      type: typeLabel,
      start: null,
      episodes: null,
      officialSite: null,
      basedOn: [],
      studios: [],
    });
    w.kana ??= r.kana?.value ?? null;
    w.en ??= r.en?.value ?? null;
    if (r.links) w.links = Math.max(w.links, Number(r.links.value));
    const d = day(r.start?.value) ?? day(r.pub?.value);
    if (d && (!w.start || d < w.start)) w.start = d;
    if (r.eps) w.episodes = Number(r.eps.value);
    w.officialSite ??= r.site?.value ?? null;
    if (r.based && r.basedJa && !w.basedOn.some((b) => b.id === qidOf(r.based.value)))
      w.basedOn.push({ id: qidOf(r.based.value), title: r.basedJa.value, en: r.basedEn?.value ?? null });
    if (r.studioJa && !w.studios.includes(r.studioJa.value)) w.studios.push(r.studioJa.value);
  }
  console.log(`${typeLabel}: ${rows.length}行`);
  await sleep(2000);
}

// ラベルがQIDのまま（日本語名なし）のものは除外
const list = Object.values(works)
  .filter((w) => !/^Q\d+$/.test(w.title))
  .map(fixTitle)
  .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '') || a.id.localeCompare(b.id));

// /data/anime.json としても公開する（次回ビルドの予備、Xの感想を探す定期タスクの作品リスト）
await saveState('anime.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works: list });
console.log(`アニメ作品 ${list.length}件を保存しました`);
