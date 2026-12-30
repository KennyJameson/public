// Wikidata（構造化データはCC0）からアニメ作品の一覧を取得して
// src/data/catalog/anime.json に保存する。Cloudflare Pagesのビルド時に毎回実行する。
import { readFile, readdir } from 'node:fs/promises';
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
// 日本での公開日と違う開始日（映画祭での先行上映など）は start-overrides.json で直す
const startOverrides = JSON.parse(await readFile('src/data/start-overrides.json', 'utf8')).starts;
// 話数の誤りは episode-overrides.json で直す（1話の長さは fetch-extra.mjs で直す）
const episodeOverrides = JSON.parse(await readFile('src/data/episode-overrides.json', 'utf8')).works;
const fixWork = (w) => ({
  ...w,
  start: startOverrides[w.id]?.start ?? w.start,
  title: titleOverrides[w.id] ?? w.title,
  episodes: episodeOverrides[w.id]?.episodes ?? w.episodes,
  // 原作の名前も同じ一覧で直す（作品ページの「原作」の欄と年表に出る）
  basedOn: (w.basedOn ?? []).map((b) => (titleOverrides[b.id] ? { ...b, title: titleOverrides[b.id] } : b)),
});

// Wikidataで同じ作品が2つ登録されているものは、same-works.json で決めた方だけを残す（外す方の原作・人気の目安などは残す方に足す）
const sameWorks = JSON.parse(await readFile('src/data/same-works.json', 'utf8')).works;
const foldSame = (list) => {
  const byId = new Map(list.map((w) => [w.id, w]));
  const drop = new Set();
  for (const [from, to] of Object.entries(sameWorks)) {
    const d = byId.get(from);
    const k = byId.get(to);
    if (!d || !k) continue; // 残す方が取れなかった日は、作品が消えないようにそのまま出す
    k.links = Math.max(k.links ?? 0, d.links ?? 0);
    k.en ??= d.en;
    k.kana ??= d.kana;
    k.officialSite ??= d.officialSite;
    // 作品のまとまりは原作の先頭で決まる。外す方の原作を先に置いて、まとまりとURLを変えない
    k.basedOn = [...d.basedOn, ...k.basedOn.filter((b) => !d.basedOn.some((x) => x.id === b.id))];
    drop.add(from);
  }
  return list.filter((w) => !drop.has(w.id));
};

const prev = await loadState('anime.json', { fetchedAt: null, source: 'Wikidata (CC0)', works: [] });
const prevById = new Map(prev.works.map((w) => [w.id, w]));

/** 前回公開したデータのまま終わる */
const usePrev = async (reason) => {
  console.warn(`${reason}。前回のデータを使います`);
  await saveState('anime.json', { ...prev, works: foldSame(prev.works.map(fixWork)) });
  process.exit(0);
};

const works = {};
for (const [qid, typeLabel] of Object.entries(TYPES)) {
  let rows;
  try {
    rows = await run(qid);
  } catch (e) {
    // 取得に失敗しても、前回公開したデータのままビルドを続ける
    await usePrev(e.message);
  }
  if (rows.length === 0) await usePrev(`${typeLabel} が0件でした`);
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

// Wikidataが途中までの結果を返したときに、作品がまとめて消えないようにする（前回の95%を下回ったら使わない）
const prevCount = prev.works.filter((w) => !w.manual).length;
const gotCount = Object.values(works).filter((w) => !/^Q\d+$/.test(w.title)).length;
if (gotCount < prevCount * 0.95) await usePrev(`取れた作品が少なすぎます（今回${gotCount}件・前回${prevCount}件）`);

// Wikidataは返す順番が毎回変わる。原作の先頭で作品のまとまりとURLが、制作会社の先頭で主な制作会社が決まるので、前回と同じ順番にそろえる（新しいものは後ろ）
const keepOrder = (list, before, key) => {
  const at = new Map(before.map((x, i) => [key(x), i]));
  return [...list].sort((a, b) => (at.get(key(a)) ?? 1e9) - (at.get(key(b)) ?? 1e9) || (key(a) < key(b) ? -1 : 1));
};
for (const w of Object.values(works)) {
  const p = prevById.get(w.id);
  w.basedOn = keepOrder(w.basedOn, p?.basedOn ?? [], (b) => b.id);
  w.studios = keepOrder(w.studios, p?.studios ?? [], (x) => x);
}

// Wikidataの分類が変わるなどで一覧から外れても、サイトで情報（公式情報・配信・PV・紹介文など）を書いた作品は前回のデータで残す
const ownText = [];
for (const e of await readdir('src/data', { recursive: true, withFileTypes: true })) {
  if (!e.isFile() || !e.name.endsWith('.json') || e.parentPath.includes('catalog')) continue;
  ownText.push(e.name, await readFile(`${e.parentPath}/${e.name}`, 'utf8'));
}
const ownIds = new Set(ownText.join('\n').match(/\bQ\d+\b/g));
for (const w of prev.works) {
  if (works[w.id] || w.manual || !ownIds.has(w.id)) continue;
  works[w.id] = w;
  console.warn(`一覧から外れたが残した作品: ${w.id} ${w.title}`);
}

// ラベルがQIDのまま（日本語名なし）のものは除外
const list = foldSame(Object.values(works).filter((w) => !/^Q\d+$/.test(w.title)).map(fixWork))
  .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '') || a.id.localeCompare(b.id));

// /data/anime.json としても公開する（次回ビルドの予備、Xの感想を探す定期タスクの作品リスト）
await saveState('anime.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works: list });
console.log(`アニメ作品 ${list.length}件を保存しました`);
