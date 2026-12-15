// 楽天ブックス書籍検索APIで、アニメの原作漫画の巻数・最新刊を取得して
// src/data/catalog/manga.json に保存する。
// 必要な環境変数: RAKUTEN_APP_ID, RAKUTEN_ACCESS_KEY（任意: RAKUTEN_AFFILIATE_ID）
import { readFile, writeFile } from 'node:fs/promises';

const { RAKUTEN_APP_ID, RAKUTEN_ACCESS_KEY, RAKUTEN_AFFILIATE_ID } = process.env;
if (!RAKUTEN_APP_ID || !RAKUTEN_ACCESS_KEY) {
  console.log('楽天のアプリID・アクセスキーが未設定のため、原作漫画の取得はスキップしました');
  process.exit(0);
}

const ENDPOINT = 'https://openapi.rakuten.co.jp/services/api/BooksBook/Search/20170404';
const MAX_PER_RUN = Number(process.env.MANGA_MAX_PER_RUN ?? 300); // 1回の実行で調べる原作の数
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const anime = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8'));
let prev = { items: {} };
try { prev = JSON.parse(await readFile('src/data/catalog/manga.json', 'utf8')); } catch {}

// 原作タイトルの一覧（重複なし）。調べたのが古いものから順に更新する
const titles = [...new Map(anime.works.flatMap((w) => w.basedOn).map((b) => [b.id, b])).values()]
  .sort((a, b) => (prev.items[a.id]?.checkedAt ?? '').localeCompare(prev.items[b.id]?.checkedAt ?? ''))
  .slice(0, MAX_PER_RUN);

const items = { ...prev.items };
for (const b of titles) {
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

await writeFile(
  'src/data/catalog/manga.json',
  JSON.stringify({ fetchedAt: new Date().toISOString(), source: '楽天ブックス', items }, null, 1) + '\n',
);
console.log(`原作漫画 ${titles.length}件を更新しました（累計 ${Object.keys(items).length}件）`);
