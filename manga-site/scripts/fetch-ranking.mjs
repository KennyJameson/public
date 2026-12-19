// 今期アニメランキング（/anime/ranking/）の元データを集めて src/data/catalog/ranking.json に保存する。
// ・Wikipedia：日本語版Wikipediaの作品記事の「日ごとの閲覧数」（Wikimedia Pageviews API、無料・キー不要）
// ・YouTube：pv.json に登録した公式PVの再生数（YouTube Data API v3、無料枠。環境変数 YOUTUBE_API_KEY があるときだけ）
// ・Annict：日本のアニメ視聴記録サービスの「視聴者数」（Annict API、無料。広告・アフィリエイトのサイトでも利用可と規約に明記。環境変数 ANNICT_TOKEN があるときだけ）
// ・AniList：海外のアニメ記録サービスの「popularity（リストに入れた人数）」（AniList GraphQL API、無料・キー不要。月の売上$150未満は無料）
// Annict・AniListは「その季節の作品一覧」から取るので、Wikidataで続編が別作品になっていない作品（第3期・第2クールなど）も拾える。
// 対象は「前の季節〜2つ先の季節」に放送が始まる作品だけ（毎日100〜200本ほど）。
// 再生数は毎日の合計を残しておき、直近7日でどれだけ増えたかを順位に使う。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TIME_LIMIT_MIN = Number(process.env.RANKING_TIME_LIMIT_MIN ?? 3);
const deadline = Date.now() + TIME_LIMIT_MIN * 60_000;
const YT_KEY = process.env.YOUTUBE_API_KEY ?? '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));

const anime = (await read('src/data/catalog/anime.json', { works: [] })).works;
const extra = await read('src/data/catalog/extra.json', { anime: {}, originals: {} });
const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const official = (await read('src/data/official.json', { works: {} })).works;
const pv = (await read('src/data/pv.json', { works: {} })).works;
// 記事やPVを手で指定したいとき（自動で選んだ記事が違う作品だった場合など）: { "Q123": { "wiki": "記事名" } }
const overrides = (await read('src/data/ranking-overrides.json', { works: {} })).works;
const prev = await loadState('ranking.json', { works: {} });

const jst = (offsetDays = 0) => new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
const today = jst();
// 前の季節の頭〜2つ先の季節の終わり（だいたい前後200日）
const from = jst(-200), until = jst(200);

const groupOf = new Map();
for (const g of groups) for (const id of g.anime) groupOf.set(id, g);

/** 作品の記事：手で指定 → そのアニメの記事 → 原作の記事 */
const articleOf = (w) => {
  const o = overrides[w.id] ?? (w.officialKey ? overrides[w.officialKey] : undefined);
  if (o?.wiki) return o.wiki;
  if (extra.anime[w.id]?.wiki) return extra.anime[w.id].wiki;
  const g = groupOf.get(w.id);
  for (const x of g?.originals ?? []) if (extra.originals[x.id]?.wiki) return extra.originals[x.id].wiki;
  if (g && extra.originals[g.key]?.wiki) return extra.originals[g.key].wiki;
  return null;
};

const starts = (w) => {
  const o = official[w.id] ?? (w.officialKey ? official[w.officialKey] : undefined);
  const ss = (o?.seasons ?? []).map((s) => s.start).filter(Boolean);
  return ss.length ? ss : w.start && !w.start.endsWith('-01-01') ? [w.start] : [];
};
const inRange = (w) => starts(w).some((s) => s.length >= 7 && s >= from.slice(0, s.length) && s <= until.slice(0, s.length));
const targetSet = new Set(anime.filter((w) => w.type !== 'アニメ映画' && inRange(w)).map((w) => w.id));

// ---- 季節（前の季節〜2つ先）----
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
const seasonList = (() => {
  const [y, m] = today.split('-').map(Number);
  const c = y * 4 + Math.floor((m - 1) / 3);
  return [-1, 0, 1, 2].map((d) => ({ y: Math.floor((c + d) / 4), q: (c + d) % 4 })).map((x) => ({ ...x, slug: `${x.y}-${SEASONS[x.q]}` }));
})();

// ---- 作品名から、カタログの作品を探す（Annict・AniList共通）----
const norm = (t) =>
  (t ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s・･!?.,、。:;'"“”‘’「」『』【】()\[\]{}〈〉《》<>\/|~〜～\-‐‑–—―_*#&＆☆★♪]/g, '');
const byNorm = new Map();
const byWiki = new Map();
for (const w of anime) {
  if (w.type === 'アニメ映画') continue;
  for (const t of [w.title, w.en]) {
    const k = norm(t);
    if (k.length >= 2) byNorm.set(k, [...(byNorm.get(k) ?? []), w]);
  }
  const wk = extra.anime[w.id]?.wiki;
  if (wk) byWiki.set(wk.replace(/_/g, ' '), [...(byWiki.get(wk.replace(/_/g, ' ')) ?? []), w]);
}
const normKeys = [...byNorm.keys()].sort((a, b) => b.length - a.length);
// 続編の書き方（「第2期」「Season2」「第2クール」「〜編」など）。前方一致で続編を親作品に寄せるのは、残りがこの形のときだけ
const SEQUEL_REST = /(第[0-9一二三四五六七八九十]+(期|クール|シリーズ|部|章|シーズン)|season\d|\d+(st|nd|rd|th)season|其の[二三四五六七八九]|最終章|編$|^\d+$|^(ii|iii|iv|ⅱ|ⅲ|ⅳ)$|^if)/i;
const pickWork = (cands) => {
  if (!cands?.length) return null;
  return [...cands].sort((a, b) => Number(inRange(b)) - Number(inRange(a)) || (b.start ?? '').localeCompare(a.start ?? ''))[0];
};
/** 作品名（とWikipedia記事）→ { w: カタログの作品, label: 続編の部分（例「第3期第2クール」）} */
const matchWork = (title, wikiTitle) => {
  if (wikiTitle) {
    const w = pickWork(byWiki.get(wikiTitle.replace(/_/g, ' ')));
    if (w) return { w, label: '' };
  }
  const raw = (title ?? '').replace(/\s*[(（]\d{4}[)）]\s*$/, '');
  const k = norm(raw);
  const exact = pickWork(byNorm.get(k));
  if (exact) return { w: exact, label: '' };
  for (const key of normKeys) {
    if (key.length < 3 || !k.startsWith(key)) continue;
    const rest = k.slice(key.length);
    if (!SEQUEL_REST.test(rest)) continue;
    const w = pickWork(byNorm.get(key));
    if (!w) continue;
    // 表示用の続編ラベルは元の表記から（カタログの作品名を取り除いた残り）
    let i = 0;
    for (let n = 0; i < raw.length && n < key.length; i++) n += norm(raw[i]).length;
    const label = raw.slice(i).replace(/^[\s\-‐〜～~:：]+/, '').trim() || raw;
    return { w, label };
  }
  return null;
};
const pushDay = (days, n) => [...(days ?? []).filter(([d]) => d !== today), [today, n]].slice(-15);

// ---- Annict：季節ごとの作品一覧と視聴者数（毎日の累計を残して、7日の増加を順位に使う）----
const ANNICT_TOKEN = process.env.ANNICT_TOKEN ?? '';
const annict = { ...(prev.annict ?? {}) };
let annictDone = 0;
if (ANNICT_TOKEN) {
  for (const s of seasonList) {
    for (let page = 1; page && page <= 20; ) {
      const url = `https://api.annict.com/v1/works?filter_season=${s.slug}&per_page=50&page=${page}&fields=id,title,media,season_name,wikipedia_url,released_on,watchers_count&access_token=${ANNICT_TOKEN}`;
      try {
        const res = await fetch(url, { headers: { 'User-Agent': UA } });
        if (!res.ok) { console.warn(`Annict ${res.status}`); break; }
        const j = await res.json();
        for (const x of j.works ?? []) {
          if (x.media === 'movie') continue;
          const wikiTitle = x.wikipedia_url ? decodeURIComponent(x.wikipedia_url.split('/wiki/')[1] ?? '') : '';
          const m = matchWork(x.title, wikiTitle);
          const cur = annict[x.id] ?? {};
          annict[x.id] = {
            title: x.title,
            season: x.season_name,
            start: x.released_on || undefined,
            workId: m?.w.id,
            label: m?.label || undefined,
            days: pushDay(cur.days, Number(x.watchers_count ?? 0)),
          };
          annictDone++;
        }
        page = j.next_page ?? 0;
      } catch (e) {
        console.warn(`Annict: ${e.message}`);
        break;
      }
      await sleep(1000);
    }
  }
}
// 範囲外になった季節の作品は消す
const seasonSlugs = new Set(seasonList.map((s) => s.slug));
for (const id of Object.keys(annict)) if (!seasonSlugs.has(annict[id].season)) delete annict[id];

// ---- AniList：季節ごとの作品一覧と popularity（キー不要。1分90回までなので1秒あける）----
const anilist = { ...(prev.anilist ?? {}) };
let anilistDone = 0;
const AL_Q = `query($s:MediaSeason,$y:Int,$p:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage}media(season:$s,seasonYear:$y,type:ANIME,format_not_in:[MOVIE,MUSIC]){id title{native romaji english} synonyms popularity}}}`;
for (const s of seasonList) {
  for (let p = 1; p && p <= 10; ) {
    try {
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
        body: JSON.stringify({ query: AL_Q, variables: { s: SEASONS[s.q].toUpperCase().replace('AUTUMN', 'FALL'), y: s.y, p } }),
      });
      if (!res.ok) { console.warn(`AniList ${res.status}`); break; }
      const page = (await res.json()).data?.Page;
      for (const x of page?.media ?? []) {
        let m = null;
        for (const t of [x.title?.native, x.title?.english, ...(x.synonyms ?? [])]) if (t && (m = matchWork(t))) break;
        if (!m) continue;
        const cur = anilist[x.id] ?? {};
        anilist[x.id] = { title: x.title?.native, season: s.slug, workId: m.w.id, days: pushDay(cur.days, Number(x.popularity ?? 0)) };
        anilistDone++;
      }
      p = page?.pageInfo?.hasNextPage ? p + 1 : 0;
    } catch (e) {
      console.warn(`AniList: ${e.message}`);
      break;
    }
    await sleep(1000);
  }
}
for (const id of Object.keys(anilist)) if (!seasonSlugs.has(anilist[id].season)) delete anilist[id];

// Annictで見つかった続編（Wikidataでは昔の作品のまま）も、WikipediaとPVの対象に入れる
for (const x of Object.values(annict)) if (x.workId) targetSet.add(x.workId);
const targets = anime.filter((w) => targetSet.has(w.id));

const works = {};
for (const w of targets) works[w.id] = { ...(prev.works?.[w.id] ?? {}) };

// ---- Wikipedia：直近60日の日ごとの閲覧数（直近7日と「ここ1か月の普段」を比べるため）----
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}00`;
const end = new Date(Date.now() - 86400e3); // 昨日（UTC）まで
const start = new Date(end.getTime() - 59 * 86400e3);
let wikiDone = 0;
for (const w of targets) {
  if (Date.now() > deadline) break;
  const wiki = articleOf(w);
  const cur = works[w.id];
  if (!wiki) { delete cur.wiki; continue; }
  if (cur.wiki === wiki && cur.wikiCheckedAt === today && (cur.wikiDays?.length ?? 0) > 14) continue;
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/ja.wikipedia/all-access/user/${encodeURIComponent(wiki.replace(/ /g, '_'))}/daily/${ymd(start)}/${ymd(end)}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429) { await sleep(5000); continue; }
    const days = res.ok ? ((await res.json()).items ?? []).map((i) => [i.timestamp.slice(0, 8), i.views]) : [];
    Object.assign(cur, { wiki, wikiCheckedAt: today, wikiDays: days });
    wikiDone++;
  } catch (e) {
    console.warn(`${wiki}: ${e.message}`);
  }
  await sleep(50);
}

// ---- YouTube：公式PVの再生数の合計を毎日記録 ----
let ytDone = 0;
if (YT_KEY) {
  const vids = new Map(); // 動画ID → 作品ID
  for (const w of targets) {
    const e = pv[w.id] ?? (w.officialKey ? pv[w.officialKey] : undefined);
    for (const v of e?.videos ?? []) vids.set(v.id, w.id);
  }
  const ids = [...vids.keys()];
  const views = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    // videos.list は50本で1ユニット（無料枠は1日1万ユニット）
    const url = `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.slice(i, i + 50).join(',')}&key=${YT_KEY}`;
    try {
      const res = await fetch(url);
      if (!res.ok) { console.warn(`YouTube ${res.status}`); break; }
      for (const it of (await res.json()).items ?? []) views.set(it.id, Number(it.statistics?.viewCount ?? 0));
    } catch (e) {
      console.warn(`YouTube: ${e.message}`);
    }
  }
  const total = new Map();
  for (const [id, wid] of vids) if (views.has(id)) total.set(wid, (total.get(wid) ?? 0) + views.get(id));
  for (const [wid, n] of total) {
    const cur = works[wid];
    // 動画の組み合わせが変わったら、増え方が比べられないので記録をやり直す
    const sig = [...vids].filter(([, x]) => x === wid).map(([id]) => id).sort().join(',');
    if (cur.ytSig !== sig) cur.ytDays = [];
    cur.ytSig = sig;
    cur.ytDays = [...(cur.ytDays ?? []).filter(([d]) => d !== today), [today, n]].slice(-15);
    ytDone++;
  }
}

// ---- サイト内の閲覧数（GA4 Data API）と Google検索での表示回数（Search Console API） ----
// どちらも同じサービスアカウント（環境変数 GA4_SA_KEY にJSONキー）で読む。作品ページ /<slug>/ 以下の直近7日を slug ごとに合計
let site = prev.site ?? {};
let search = prev.search ?? {};
const SA_KEY = process.env.GA4_SA_KEY ?? '';
const GA_PROP = process.env.GA4_PROPERTY_ID ?? '';
const SC_SITE = process.env.SC_SITE_URL ?? 'sc-domain:anime-net.com';
const tokenFor = async (scope) => {
  const { createSign } = await import('node:crypto');
  const sa = JSON.parse(SA_KEY);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const body = b64({ iss: sa.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
  });
  const j = await res.json();
  if (!j.access_token) throw new Error(`token ${res.status}`);
  return j.access_token;
};
const bySlug = (pairs) => {
  const out = {};
  for (const [path, n] of pairs) {
    const slug = path.replace(/^https?:\/\/[^/]+/, '').split('/')[1];
    if (slug) out[slug] = (out[slug] ?? 0) + n;
  }
  return out;
};
if (SA_KEY && GA_PROP) {
  try {
    const tok = await tokenFor('https://www.googleapis.com/auth/analytics.readonly');
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${GA_PROP}:runReport`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], dimensions: [{ name: 'pagePath' }], metrics: [{ name: 'screenPageViews' }], limit: 100000 }),
    });
    if (!res.ok) throw new Error(`${res.status}`);
    site = bySlug(((await res.json()).rows ?? []).map((r) => [r.dimensionValues[0].value, Number(r.metricValues[0].value)]));
  } catch (e) {
    console.warn(`GA4: ${e.message}`);
  }
}
if (SA_KEY && SC_SITE) {
  try {
    const tok = await tokenFor('https://www.googleapis.com/auth/webmasters.readonly');
    // Search Console は2〜3日遅れなので、3日前までの7日間
    const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SC_SITE)}/searchAnalytics/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ startDate: jst(-10), endDate: jst(-3), dimensions: ['page'], rowLimit: 25000 }),
    });
    if (!res.ok) throw new Error(`${res.status}`);
    search = bySlug(((await res.json()).rows ?? []).map((r) => [r.keys[0], r.impressions]));
  } catch (e) {
    console.warn(`Search Console: ${e.message}`);
  }
}

await saveState('ranking.json', {
  fetchedAt: new Date().toISOString(),
  sources: ['Annict API', 'Wikimedia Pageviews API（日本語版Wikipedia）', 'YouTube Data API', 'Google Search Console', 'AniList API', 'Googleアナリティクス'],
  works,
  annict,
  anilist,
  site,
  search,
});
console.log(`ランキング: 対象${targets.length}作品 / Annict ${ANNICT_TOKEN ? `${annictDone}作品` : 'トークン未設定のためスキップ'} / AniList ${anilistDone}作品 / Wikipedia ${wikiDone}件更新 / YouTube ${YT_KEY ? `${ytDone}作品` : 'キー未設定のためスキップ'} / サイト内 ${Object.keys(site).length}・検索 ${Object.keys(search).length}ページ`);
