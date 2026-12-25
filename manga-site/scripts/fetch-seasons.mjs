// TVアニメの「期」（1期・2期…）を Wikidata（CC0）から取って src/data/catalog/seasons.json に保存する。
// 作品ページの「見る順番」で使う（src/lib/watch-order.ts）。Wikidata は期が別の項目になっていて、本体の作品とつながっている。
// まちがいを載せないため、次のすべてを満たす作品だけ残す：
//   ・2期以上ある　・1期から番号が抜けていない　・番号の重なりがない　・すべての期に放送開始日があり、番号順になっている
// 話数は、放送済みの期の合計が作品全体の話数と合うとき、またはその期の話数と放送期間（毎週1話）が合うときだけ使う。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';
import { checkRun } from './lib/cours.mjs';

const ENDPOINT = 'https://query.wikidata.org/sparql';
const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const qidOf = (uri) => uri.split('/').pop();

const query = `SELECT ?s ?i ?ja ?ord ?start ?prec ?end ?eprec ?eps WHERE {
  ?i wdt:P31 wd:Q100269041 .
  { ?i wdt:P179 ?s } UNION { ?s wdt:P527 ?i } UNION { ?i wdt:P361 ?s }
  ?s wdt:P31 wd:Q63952888 .
  OPTIONAL { ?i rdfs:label ?ja . FILTER(LANG(?ja) = "ja") }
  OPTIONAL { { ?i p:P179 [ ps:P179 ?s ; pq:P1545 ?ord ] } UNION { ?s p:P527 [ ps:P527 ?i ; pq:P1545 ?ord ] } }
  OPTIONAL { ?i p:P580/psv:P580 [ wikibase:timeValue ?start ; wikibase:timePrecision ?prec ] }
  OPTIONAL { ?i p:P582/psv:P582 [ wikibase:timeValue ?end ; wikibase:timePrecision ?eprec ] }
  OPTIONAL { ?i wdt:P1113 ?eps }
}`;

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
  throw new Error('期の情報の取得に失敗しました');
}

const prev = await loadState('seasons.json', { fetchedAt: null, source: 'Wikidata (CC0)', works: {} });
try {
  const byId = new Map(JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8')).works.map((w) => [w.id, w]));
  const rows = await sparql(query);
  const series = {};
  for (const r of rows) {
    const s = ((series[qidOf(r.s.value)] ??= {})[qidOf(r.i.value)] ??= { title: null, no: new Set(), starts: new Set(), ends: new Set(), eps: new Set() });
    s.title ??= r.ja?.value ?? null;
    if (r.ord) s.no.add(Number(r.ord.value));
    // 日付の細かさ：11=日、10=月、9=年
    const p = Number(r.prec?.value ?? 0);
    if (r.start && p >= 10) s.starts.add(r.start.value.slice(0, p === 11 ? 10 : 7));
    if (r.end) s.ends.add(r.eprec?.value === '11' ? r.end.value.slice(0, 10) : '');
    if (r.eps) s.eps.add(Number(r.eps.value));
  }
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const works = {};
  const dropped = {};
  for (const [id, items] of Object.entries(series)) {
    const work = byId.get(id);
    const drop = (why) => { dropped[why] = (dropped[why] ?? 0) + 1; };
    if (!work) { drop('サイトに無い作品'); continue; }
    let list = Object.values(items);
    if (list.length < 2) { drop('1期だけ'); continue; }
    if (list.some((s) => s.no.size !== 1)) { drop('番号が無い・複数ある'); continue; }
    list = list.map((s) => ({ no: [...s.no][0], title: s.title, starts: [...s.starts], end: s.ends.size === 1 ? [...s.ends][0] || null : null, eps: s.eps.size === 1 ? [...s.eps][0] : null })).sort((a, b) => a.no - b.no);
    if (list.some((s, i) => s.no !== i + 1)) { drop('番号が抜けている・重なっている'); continue; }
    // 放送日が決まっていない最後の期は落とす（これからの期は公式情報から足す）
    while (list.length && list.at(-1).starts.length === 0) list.pop();
    if (list.length < 2) { drop('放送日が足りない'); continue; }
    if (list.some((s) => s.starts.length !== 1)) { drop('放送日が無い・複数ある'); continue; }
    if (list.some((s, i) => i > 0 && s.starts[0] <= list[i - 1].starts[0])) { drop('放送日の順番が合わない'); continue; }
    if (work.start && !work.start.endsWith('-01-01') && work.start.slice(0, 7) !== list[0].starts[0].slice(0, 7)) { drop('1期の放送日が作品と合わない'); continue; }
    const aired = list.filter((s) => s.starts[0] <= today);
    const sum = aired.reduce((n, s) => n + (s.eps ?? NaN), 0);
    const ok = sum === work.episodes;
    works[id] = aired.map((s) => {
      // 合計が合わない作品でも、その期の話数と放送期間が合えば話数を使う。何クールかは、期間が合う期だけ
      const run = checkRun(s.eps, s.starts[0], s.end);
      const cours = run?.cours;
      return { no: s.no, title: s.title, start: s.starts[0], ...(ok || run ? { episodes: s.eps } : {}), ...(s.end ? { end: s.end } : {}), ...(cours ? { cours } : {}) };
    });
    if (works[id].length < 2) { delete works[id]; drop('放送済みが1期だけ'); }
  }
  const n = Object.keys(works).length;
  console.log(`期の情報 ${n}作品（話数つき ${Object.values(works).filter((w) => w.some((s) => s.episodes)).length}作品）。除外: ${JSON.stringify(dropped)}`);
  await saveState('seasons.json', { fetchedAt: new Date().toISOString(), source: 'Wikidata (CC0)', works });
} catch (e) {
  console.warn(`${e.message}。前回のデータを使います`);
  await saveState('seasons.json', prev);
}
