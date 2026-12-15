// 作品の人気の推移（日本語版Wikipediaの月間閲覧数、過去24か月）を Wikimedia の公開API から取得して
// src/data/catalog/pageviews.json に保存する。1回のビルドで全部は取れないので、
// 調べていない作品 → 調べたのが古い作品 の順に、時間の上限まで少しずつ更新する。
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const TIME_LIMIT_MIN = Number(process.env.PAGEVIEWS_TIME_LIMIT_MIN ?? 4);
const deadline = Date.now() + TIME_LIMIT_MIN * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const extra = await read('src/data/catalog/extra.json', { anime: {}, originals: {} });
const prev = await loadState('pageviews.json', { items: {} });
const items = { ...prev.items };

// 作品ごとに使う記事: 原作の記事 → アニメの記事（最初に見つかったもの）
const articleOf = (g) => {
  for (const o of g.originals ?? []) if (extra.originals[o.id]?.wiki) return extra.originals[o.id].wiki;
  if (extra.originals[g.key]?.wiki) return extra.originals[g.key].wiki;
  for (const id of g.anime) if (extra.anime[id]?.wiki) return extra.anime[id].wiki;
  return null;
};

const pad = (n) => String(n).padStart(2, '0');
const now = new Date();
const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)); // 先月末
const start = new Date(Date.UTC(end.getUTCFullYear() - 2, end.getUTCMonth() + 1, 1));
const fmt = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}00`;
const today = now.toISOString().slice(0, 10);

const todo = groups
  .map((g) => ({ g, wiki: articleOf(g) }))
  .filter((x) => x.wiki)
  .sort((a, b) => (items[a.g.key]?.checkedAt ?? '').localeCompare(items[b.g.key]?.checkedAt ?? ''));

let done = 0;
for (const { g, wiki } of todo) {
  if (Date.now() > deadline) break;
  if (items[g.key]?.checkedAt === today) continue;
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/ja.wikipedia/all-access/user/${encodeURIComponent(wiki.replace(/ /g, '_'))}/monthly/${fmt(start)}/${fmt(end)}`;
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429) { await sleep(5000); continue; }
    const months = res.ok ? ((await res.json()).items ?? []).map((i) => [i.timestamp.slice(0, 6), i.views]) : [];
    items[g.key] = { wiki, checkedAt: today, months };
    done++;
  } catch (e) {
    console.warn(`${wiki}: ${e.message}`);
  }
  await sleep(60);
}

await saveState('pageviews.json', { fetchedAt: new Date().toISOString(), source: 'Wikimedia Pageviews API（日本語版Wikipedia）', items });
console.log(`人気の推移 ${done}件を更新（累計 ${Object.keys(items).length}件 / 記事あり ${todo.length}件）`);
