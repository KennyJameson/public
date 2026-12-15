// 漫画賞の受賞・ランクイン歴を、日本語版Wikipediaの各賞の記事から集めて
// src/data/catalog/awards.json に保存する（候補・ノミネートは除外）。
// 作品との対応づけは「受賞作のリンク先の記事名」＝作品の日本語版Wikipedia記事名で行う。
import { readFile } from 'node:fs/promises';
import { DOMParser } from 'linkedom';
import { parseAwardDoc } from './lib/parse-awards.mjs';
import { loadState, saveState } from './persist.mjs';

const UA = 'anime-net-catalog/0.1 (https://anime-net.com/)';
const API = 'https://ja.wikipedia.org/w/api.php';
const AWARDS = [
  '次にくるマンガ大賞',
  'マンガ大賞',
  'このマンガがすごい!',
  '手塚治虫文化賞',
  '講談社漫画賞',
  '小学館漫画賞',
  '文化庁メディア芸術祭マンガ部門',
  '全国書店員が選んだおすすめコミック',
  'みんなが選ぶTSUTAYAコミック大賞',
  '日本漫画家協会賞',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = async (params) => {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok) return res.json();
    await sleep(2000 * (i + 1));
  }
  throw new Error(`Wikipedia API エラー: ${params.action}`);
};

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const prev = await loadState('awards.json', { fetchedAt: null, awards: {}, byTitle: {} });

try {
  const extra = await read('src/data/catalog/extra.json', { anime: {}, originals: {} });
  const wanted = new Set([
    ...Object.values(extra.originals).map((o) => o.wiki),
    ...Object.values(extra.anime).map((a) => a.wiki),
  ].filter(Boolean));

  const raw = [];
  const awards = {};
  for (const name of AWARDS) {
    try {
      const j = await api({ action: 'parse', page: name, prop: 'text', redirects: '1' });
      if (!j.parse) continue;
      const doc = new DOMParser().parseFromString(`<html><body>${j.parse.text}</body></html>`, 'text/html');
      const rows = parseAwardDoc(doc);
      awards[name] = { url: `https://ja.wikipedia.org/wiki/${encodeURIComponent(j.parse.title)}` };
      for (const r of rows) raw.push({ ...r, award: name });
      console.log(`受賞歴（${name}）: ${rows.length}件`);
    } catch (e) {
      console.warn(`受賞歴（${name}）の取得に失敗: ${e.message}`);
    }
    await sleep(500);
  }
  if (!raw.length) throw new Error('受賞歴が1件も取れませんでした');

  // リンク先がリダイレクトの場合に正式な記事名へ直す
  const titles = [...new Set(raw.map((r) => r.title))].filter((t) => !wanted.has(t));
  const canon = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const part = titles.slice(i, i + 50);
    try {
      const j = await api({ action: 'query', redirects: '1', titles: part.join('|') });
      const norm = new Map((j.query?.normalized ?? []).map((n) => [n.from, n.to]));
      const redir = new Map((j.query?.redirects ?? []).map((n) => [n.from, n.to]));
      for (const t of part) {
        const n = norm.get(t) ?? t;
        canon.set(t, redir.get(n) ?? n);
      }
    } catch (e) {
      console.warn(`記事名の確認に失敗: ${e.message}`);
    }
    await sleep(200);
  }

  const byTitle = {};
  for (const r of raw) {
    const t = wanted.has(r.title) ? r.title : canon.get(r.title);
    if (!t || !wanted.has(t)) continue;
    const list = (byTitle[t] ??= []);
    const detail = r.detail === r.award ? '' : r.detail;
    if (list.some(([a, y, d]) => a === r.award && y === r.year && d === detail)) continue;
    // 同じ賞・同じ年で「部門なし」と「部門あり」が両方取れたら部門ありを残す
    if (!detail && list.some(([a, y]) => a === r.award && y === r.year)) continue;
    list.push([r.award, r.year, detail]);
  }
  console.log(`受賞歴のある作品 ${Object.keys(byTitle).length}件`);
  await saveState('awards.json', {
    fetchedAt: new Date().toISOString(),
    source: '日本語版Wikipedia（各賞の記事）',
    awards,
    byTitle,
  });
} catch (e) {
  console.warn(`受賞歴の取得に失敗したので前回のデータを使います: ${e.message}`);
  await saveState('awards.json', prev);
}
