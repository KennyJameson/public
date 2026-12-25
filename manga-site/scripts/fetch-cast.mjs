// アニメのキャスト（声優と役名）を Wikidata（CC0）から取って src/data/catalog/cast.json に保存する。
// 2通りのデータを合わせる：
//   1) アニメ作品に直接書かれた「声優」（P725、修飾子 P453=役）
//   2) キャラクターの項目に書かれた「声優」（キャラクター P1441=登場作品 → P725）
// 日本の声優だけ（国籍=日本 か よみがな(P1814)がある人）。吹き替え版の海外の声優は除く。
// 声優ページ /seiyu/<slug>/ と、作品ページの「キャスト（声優）」に使う。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TYPES = ['Q63952888', 'Q1047299', 'Q220898', 'Q20650540'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const qidOf = (uri) => uri.split('/').pop();

const rowKey = (r) => Object.keys(r).sort().map((k) => `${k}=${r[k].value}`).join('|');

async function sparql(q) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: new URLSearchParams({ query: q, format: 'json' }),
    });
    // Wikidataは返す順番が毎回変わる。並べ直して、同じデータなら必ず同じ結果にする
    if (res.ok) return (await res.json()).results.bindings.map((r) => [rowKey(r), r]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]);
    console.warn(`Wikidata: HTTP ${res.status}（${i + 1}回目）`);
    await sleep(10000 * (i + 1));
  }
  throw new Error('キャストの取得に失敗しました');
}

// 同じ作品の二重登録は、残す方の作品にキャストを合わせる
const sameWorks = JSON.parse(await readFile('src/data/same-works.json', 'utf8')).works;

const prev = await loadState('cast.json', { fetchedAt: null, works: {}, people: {} });

try {
  // 作品ID → [{ va, ch, rank }]  rank が小さいほど主要キャスト
  const raw = {};
  const push = (id, va, ch, rank) => {
    const item = sameWorks[id] ?? id;
    const list = (raw[item] ??= []);
    const same = list.find((x) => x.va === va && (x.ch === ch || !x.ch || !ch));
    if (same) { same.ch ??= ch; same.rank = Math.min(same.rank, rank); return; }
    list.push({ va, ch, rank });
  };
  for (const t of TYPES) {
    const a = await sparql(`SELECT ?item ?va ?ch ?ord WHERE { ?item wdt:P31 wd:${t} ; p:P725 ?st . ?st ps:P725 ?va . OPTIONAL { ?st pq:P453 ?ch } OPTIONAL { ?st pq:P1545 ?ord } }`);
    a.forEach((r) => push(qidOf(r.item.value), qidOf(r.va.value), r.ch ? qidOf(r.ch.value) : null, r.ord ? Number(r.ord.value) : 1000));
    await sleep(1500);
    const b = await sparql(`SELECT ?item ?va ?ch ?sl WHERE { ?item wdt:P31 wd:${t} . ?ch wdt:P1441 ?item ; wdt:P725 ?va ; wikibase:sitelinks ?sl . }`);
    // キャラクターはWikipediaの言語数が多いほど主要キャラ
    b.forEach((r) => push(qidOf(r.item.value), qidOf(r.va.value), qidOf(r.ch.value), 500 - Math.min(Number(r.sl.value), 499)));
    console.log(`キャスト（${t}）: 作品の声優 ${a.length}行・キャラクターの声優 ${b.length}行`);
    await sleep(1500);
  }

  // 名前（声優・役）をまとめて取る
  const vaIds = [...new Set(Object.values(raw).flatMap((l) => l.map((x) => x.va)))];
  const chIds = [...new Set(Object.values(raw).flatMap((l) => l.map((x) => x.ch).filter(Boolean)))];
  const people = {};
  for (let i = 0; i < vaIds.length; i += 300) {
    const rows = await sparql(`SELECT ?va ?ja ?en ?kana ?jp WHERE { VALUES ?va { ${vaIds.slice(i, i + 300).map((id) => `wd:${id}`).join(' ')} }
  OPTIONAL { ?va rdfs:label ?ja . FILTER(LANG(?ja) = "ja") } OPTIONAL { ?va rdfs:label ?en . FILTER(LANG(?en) = "en") }
  OPTIONAL { ?va wdt:P1814 ?kana } BIND(EXISTS { ?va wdt:P27 wd:Q17 } AS ?jp) }`);
    for (const r of rows) {
      const id = qidOf(r.va.value);
      const jp = r.jp?.value === 'true' || !!r.kana;
      if (!jp || !r.ja) continue;
      people[id] ??= { name: r.ja.value, kana: r.kana?.value ?? null, en: r.en?.value ?? null };
    }
    await sleep(1000);
  }
  const chars = {};
  for (let i = 0; i < chIds.length; i += 400) {
    const rows = await sparql(`SELECT ?ch ?ja WHERE { VALUES ?ch { ${chIds.slice(i, i + 400).map((id) => `wd:${id}`).join(' ')} } ?ch rdfs:label ?ja . FILTER(LANG(?ja) = "ja") }`);
    for (const r of rows) chars[qidOf(r.ch.value)] = r.ja.value;
    await sleep(1000);
  }

  // 作品ごと：日本の声優だけ、主要キャスト順、最大40人
  const works = {};
  for (const [item, list] of Object.entries(raw)) {
    // 同じ順位の声優は前回と同じ順（新しい人・新しい役は後ろ）に並べる。40人の境目で声優ページが出たり消えたりしないようにするため
    const key = (va, role) => `${va}|${role ?? ''}`;
    const at = new Map((prev.works[item] ?? []).map((x, i) => [key(x.va, x.role), i]));
    const pos = (x) => at.get(key(x.va, chars[x.ch])) ?? 1e9;
    const cast = list
      .filter((x) => people[x.va])
      .sort((a, b) => a.rank - b.rank || pos(a) - pos(b))
      .slice(0, 40)
      .map((x) => ({ va: x.va, role: x.ch ? chars[x.ch] ?? null : null }));
    if (cast.length) works[item] = cast;
  }
  // 使われている声優だけ残す
  const used = new Set(Object.values(works).flatMap((l) => l.map((x) => x.va)));
  for (const id of Object.keys(people)) if (!used.has(id)) delete people[id];
  console.log(`キャスト: ${Object.keys(works).length}作品・声優${Object.keys(people).length}人`);
  await saveState('cast.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works, people });
} catch (e) {
  console.warn(`${e.message}。前回のデータを使います`);
  await saveState('cast.json', prev);
}
