// 楽天ブックス書籍検索APIで、アニメの原作漫画の巻数・最新刊を取得して
// src/data/catalog/manga.json に保存する。
// 必要な環境変数: RAKUTEN_APP_ID, RAKUTEN_ACCESS_KEY（任意: RAKUTEN_AFFILIATE_ID）
import { readFile } from 'node:fs/promises';
import { loadAvailability } from './lib/availability.mjs';
import { loadState, saveState } from './persist.mjs';

const { RAKUTEN_APP_ID, RAKUTEN_ACCESS_KEY, RAKUTEN_AFFILIATE_ID } = process.env;
if (!RAKUTEN_APP_ID || !RAKUTEN_ACCESS_KEY) {
  console.log('楽天のアプリID・アクセスキーが未設定のため、原作漫画の取得はスキップしました');
  await saveState('manga.json', await loadState('manga.json', { fetchedAt: null, source: '楽天ブックス', items: {} }));
  process.exit(0);
}

const ENDPOINT = 'https://openapi.rakuten.co.jp/services/api/BooksBook/Search/20170404';
// Cloudflare Pagesのビルドは20分まで。取得にかける時間の上限（分）
const TIME_LIMIT_MIN = Number(process.env.MANGA_TIME_LIMIT_MIN ?? 8);
const deadline = Date.now() + TIME_LIMIT_MIN * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const anime = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8'));
const avail = await loadAvailability();
const prev = await loadState('manga.json', { items: {} });

// 原作タイトルの一覧（重複なし）。配信確認済みの作品 → 新しい作品 の順に調べる
// （anime.json は新しい順に並んでいる）
const works = [...anime.works.filter((w) => avail[w.id]), ...anime.works.filter((w) => !avail[w.id])];
// 一度も調べていないもの → 調べたのが古いもの の順
// アニメ化されていない漫画（manga-works.json）はアニメ原作のあとに
const mangaWorks = JSON.parse(await readFile('src/data/catalog/manga-works.json', 'utf8').catch(() => '{"works":[]}')).works;
const titles = [...new Map([...works.flatMap((w) => w.basedOn), ...mangaWorks.map((m) => ({ id: m.id, title: m.title }))].map((b) => [b.id, b])).values()]
  .map((b, i) => ({ b, i, at: prev.items[b.id]?.checkedAt ?? '' }))
  .sort((x, y) => x.at.localeCompare(y.at) || x.i - y.i)
  .map((x) => x.b);

const items = { ...prev.items };
let done = 0;
for (const b of titles) {
  if (Date.now() > deadline) break;
  done++;
  const params = new URLSearchParams({
    applicationId: RAKUTEN_APP_ID,
    accessKey: RAKUTEN_ACCESS_KEY,
    title: b.title,
    size: '9', // コミック
    sort: '-releaseDate',
    hits: '30',
    formatVersion: '2',
  });
  if (RAKUTEN_AFFILIATE_ID) params.set('affiliateId', RAKUTEN_AFFILIATE_ID);
  const res = await fetch(`${ENDPOINT}?${params}`);
  if (res.status === 429) { await sleep(5000); continue; }
  if (!res.ok) { console.warn(`${b.title}: HTTP ${res.status}`); await sleep(1100); continue; }
  const data = await res.json();
  // 書名が原作タイトルで始まるものだけ（別作品の混入を防ぐ）
  const hits = (data.Items ?? []).filter((i) => i.title?.startsWith(b.title));
  const latest = hits[0];
  items[b.id] = {
    title: b.title,
    checkedAt: new Date().toISOString().slice(0, 10),
    count: data.count ?? 0,
    latest: latest
      ? {
          title: latest.title,
          author: latest.author,
          publisher: latest.publisherName,
          salesDate: latest.salesDate,
          price: latest.itemPrice,
          image: latest.largeImageUrl,
          url: latest.affiliateUrl || latest.itemUrl,
        }
      : null,
  };
  await sleep(1100); // 1秒1回まで
}

// 最新刊ページ（latest-volumes.json）のシリーズごとに、発売済みの最新巻と予約受付中の次巻を取る
const series = { ...(prev.series ?? {}) };
const latestWorks = JSON.parse(await readFile('src/data/latest-volumes.json', 'utf8')).works;
const volNo = (t) => {
  const m = t.normalize('NFKC').replace(/[(（][^)）]*[)）]/g, ' ').match(/(\d{1,3})\s*巻?\s*$/);
  return m ? Number(m[1]) : null;
};
// 楽天の発売日「2027年02月25日頃」「2027年02月下旬」→「2027-02-25」「2027-02」
const isoDate = (s) => {
  const m = (s ?? '').match(/(\d{4})年(\d{1,2})月(?:(\d{1,2})日)?/);
  return m ? [m[1], m[2].padStart(2, '0'), m[3]?.padStart(2, '0')].filter(Boolean).join('-') : null;
};
const todayJst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
for (const [key, w] of Object.entries(latestWorks)) {
  for (const s of w.series) {
    if (!s.rakuten) continue;
    const params = new URLSearchParams({
      applicationId: RAKUTEN_APP_ID,
      accessKey: RAKUTEN_ACCESS_KEY,
      title: s.rakuten.title,
      sort: '-releaseDate',
      hits: '30',
      formatVersion: '2',
    });
    if (RAKUTEN_AFFILIATE_ID) params.set('affiliateId', RAKUTEN_AFFILIATE_ID);
    const res = await fetch(`${ENDPOINT}?${params}`);
    await sleep(1100);
    if (!res.ok) { console.warn(`${s.rakuten.title}: HTTP ${res.status}`); continue; }
    const data = await res.json();
    const vols = (data.Items ?? [])
      .filter((i) => i.title?.startsWith(s.rakuten.title))
      .filter((i) => !s.rakuten.publisher || i.publisherName?.includes(s.rakuten.publisher))
      .filter((i) => !(s.rakuten.exclude ?? []).some((x) => i.title.includes(x)))
      .map((i) => ({ vol: volNo(i.title), date: isoDate(i.salesDate), price: i.itemPrice, url: i.affiliateUrl || i.itemUrl }))
      .filter((v) => v.vol && v.date)
      .sort((a, b) => b.vol - a.vol);
    series[`${key}:${s.id}`] = {
      checkedAt: todayJst,
      released: vols.find((v) => v.date.length === 10 && v.date <= todayJst) ?? null,
      upcoming: vols.find((v) => !(v.date.length === 10 && v.date <= todayJst)) ?? null,
    };
  }
}

await saveState('manga.json', { fetchedAt: new Date().toISOString(), source: '楽天ブックス', items, series });
console.log(`原作漫画 ${done}/${titles.length}件を更新しました（累計 ${Object.keys(items).length}件）`);
