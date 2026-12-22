// 今期アニメランキング（/anime/ranking/）の元データを集めて src/data/catalog/ranking.json に保存する。
// ・Wikipedia：日本語版Wikipediaの作品記事の「日ごとの閲覧数」（Wikimedia Pageviews API、無料・キー不要）
// ・Annict：日本のアニメ視聴記録サービスの「視聴者数」（Annict API、無料。広告・アフィリエイトのサイトでも利用可と規約に明記。環境変数 ANNICT_TOKEN があるときだけ）
// ・AniList：海外のアニメ記録サービスの「popularity（リストに入れた人数）」（AniList GraphQL API、無料・キー不要。月の売上$150未満は無料）
// Annict・AniListは「その季節の作品一覧」から取るので、Wikidataで続編が別作品になっていない作品（第3期・第2クールなど）も拾える。
// 対象は「前の季節〜2つ先の季節」に放送が始まる作品だけ（毎日100〜200本ほど）。
// 登録者数は毎日の合計を残しておき、合計と、直近7日でどれだけ増えたかを順位に使う（配点は src/lib/ranking.ts）。
// ・YouTube：公式PV（src/data/pv.json）の再生数（YouTube Data API、無料枠内。環境変数 YOUTUBE_API_KEY があるときだけ）
//   ほかのデータと混ぜた点数にすることは規約で認められていないので、点数には入れず「PV再生数」タブの並び順だけに使う。毎日の値は残さず、最新の値で上書きする。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';
import { makeMatcher } from './lib/match-work.mjs';

const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TIME_LIMIT_MIN = Number(process.env.RANKING_TIME_LIMIT_MIN ?? 3);
const deadline = Date.now() + TIME_LIMIT_MIN * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));

const anime = (await read('src/data/catalog/anime.json', { works: [] })).works;
const extra = await read('src/data/catalog/extra.json', { anime: {}, originals: {} });
const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const official = (await read('src/data/official.json', { works: {} })).works;
// 記事を手で指定したいとき（自動で見つからない・転送ページで数字が小さい場合など）: { "Q123": { "wiki": "記事名" } }
const overrideFile = await read('src/data/ranking-overrides.json', { works: {} });
const overrides = overrideFile.works;
const prev = await loadState('ranking.json', { works: {} });

const jst = (offsetDays = 0) => new Date(Date.now() + 9 * 3600e3 + offsetDays * 86400e3).toISOString().slice(0, 10);
const today = jst();
// 前の季節の頭〜2つ先の季節の終わり（だいたい前後200日）
const from = jst(-200), until = jst(200);

const animeById = new Map(anime.map((w) => [w.id, w]));
const groupOf = new Map();
for (const g of groups) for (const id of g.anime) groupOf.set(id, g);

/** 作品の記事：手で指定 → そのアニメの記事 → 原作の記事 */
const articleOf = (w) => {
  const o = overrides[w.id] ?? (w.officialKey ? overrides[w.officialKey] : undefined);
  if (o && 'wiki' in o) return o.wiki; // null なら「記事なし」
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
const matchWork = makeMatcher({ anime, extra, inRange });
// 自動の照合が間違えた作品は、ranking-overrides.json の links に { "annict:16900": { "workId": "Q…", "label": "第2期" } } と書いて直す（workId が null なら、どの作品にもつなげない）
const linkFix = (key, auto) => {
  const o = overrideFile.links?.[key];
  if (!o) return auto;
  const w = animeById.get(o.workId);
  return w ? { w, label: o.label ?? '' } : null;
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
          const m = linkFix(`annict:${x.id}`, matchWork(x.title, wikiTitle));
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
        m = linkFix(`anilist:${x.id}`, m);
        // 前回まちがって紐づいた記録が残らないように、見つからなければ消す
        if (!m) { delete anilist[x.id]; continue; }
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

// Annictで見つかった続編（Wikidataでは昔の作品のまま）も、Wikipediaの対象に入れる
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
  if (!wiki) { delete cur.wiki; delete cur.wikiDays; delete cur.wikiCheckedAt; continue; }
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

// ---- YouTube：公式PVの再生数（50本ずつ。1回で1ユニット、1日の無料枠は1万ユニット）----
const YT_KEY = (process.env.YOUTUBE_API_KEY ?? '').trim();
const pvWorks = (await read('src/data/pv.json', { works: {} })).works;
const pvIds = [...new Set(targets.flatMap((w) => (pvWorks[w.id] ?? (w.officialKey ? pvWorks[w.officialKey] : undefined))?.videos?.map((v) => v.id) ?? []))];
// 取れなかった日は前回の値を使う。ただし7日より古い値は使わない（YouTubeの規約：保存は30日まで）
let pv = prev.pv && Date.parse(prev.pv.fetchedAt) > Date.now() - 7 * 86400e3 ? prev.pv : undefined;
// 取得の結果（ranking.json の pvStatus で、公開後にうまくいったか見分ける。キーそのものは書かない）
let pvStatus = YT_KEY ? 'ok' : 'no-key';
if (YT_KEY && pvIds.length) {
  const views = {}, dates = {};
  let ok = true;
  for (let i = 0; i < pvIds.length && ok; i += 50) {
    try {
      const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&maxResults=50&id=${pvIds.slice(i, i + 50).join(',')}`, { headers: { 'X-Goog-Api-Key': YT_KEY } });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))).error;
        const reason = err?.details?.find((d) => d.reason)?.reason ?? err?.errors?.[0]?.reason ?? '';
        pvStatus = `error ${res.status} ${reason}`.trim();
        console.warn(`YouTube ${pvStatus}`);
        ok = false;
        break;
      }
      // 非公開・削除された動画は返ってこないので、そのまま一覧から外れる
      for (const x of (await res.json()).items ?? []) {
        if (!x.statistics?.viewCount) continue;
        views[x.id] = Number(x.statistics.viewCount);
        // 公開日（日本時間）。昔の期のPVを外すために使う
        if (x.snippet?.publishedAt) dates[x.id] = new Date(Date.parse(x.snippet.publishedAt) + 9 * 3600e3).toISOString().slice(0, 10);
      }
    } catch (e) {
      pvStatus = 'error network';
      console.warn(`YouTube: ${e.message}`);
      ok = false;
    }
  }
  if (ok && Object.keys(views).length) pv = { fetchedAt: new Date().toISOString(), views, dates };
}

await saveState('ranking.json', {
  fetchedAt: new Date().toISOString(),
  sources: ['Annict API', 'Wikimedia Pageviews API（日本語版Wikipedia）', 'AniList API', ...(pv ? ['YouTube Data API'] : [])],
  works,
  annict,
  anilist,
  pv,
  pvStatus,
});
console.log(`ランキング: 対象${targets.length}作品 / Annict ${ANNICT_TOKEN ? `${annictDone}作品` : 'トークン未設定のためスキップ'} / AniList ${anilistDone}作品 / Wikipedia ${wikiDone}件更新 / PV再生数 ${YT_KEY ? `${Object.keys(pv?.views ?? {}).length}本` : 'キー未設定のためスキップ'}`);
