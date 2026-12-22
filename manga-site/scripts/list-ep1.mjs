// 第1話の反応まとめ（EP1_GUIDE.md）の作業リスト。official.json の放送・配信開始日と、今ある記事から
// 「新しく記事を書く作品」と「感想を足す作品」を出す。ファイルは書き換えない。
// 使い方: node scripts/list-ep1.mjs [YYYY-MM-DD]   → 日付（日本時間の今日）を変えて試せる
import { readFile, readdir } from 'node:fs/promises';
import { loadState } from './persist.mjs';

const NEW_DAYS = 3; // 開始の翌日〜3日後まで新しく書く
const ADD_FROM = 3; // 感想を足し始める日（それより前はXの投稿が検索に出にくい）
const ADD_TO = 10; // ここまで探して無ければ終わり
const today = process.argv[2] ?? new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const days = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 86400000);

const official = JSON.parse(await readFile('src/data/official.json', 'utf8')).works;
const anime = new Map(((await loadState('anime.json', { works: [] })).works ?? []).map((w) => [w.id, w]));
const views = (await loadState('pageviews.json', { items: {} })).items ?? {};
// 作品まとめ（franchise）。書かない作品（intro-skip）と記事の franchise はこちらのキー・slug で持っている
const byAnime = new Map();
for (const f of (await loadState('franchises.json', { groups: [] })).groups ?? []) for (const a of f.anime ?? []) byAnime.set(a, f);
const skip = new Set();
for (const f of await readdir('src/data/intro-skip').catch(() => [])) if (f.endsWith('.json')) skip.add(f.replace(/\.json$/, '')); // ファイル名がキー
const articles = [];
for (const f of (await readdir('src/data/news')).filter((x) => x.endsWith('-ep1.json'))) articles.push(JSON.parse(await readFile(`src/data/news/${f}`, 'utf8')));

const rows = [];
for (const [id, w] of Object.entries(official)) {
  const f = byAnime.get(id);
  if (!f || [id, f.key, ...(f.originals ?? []).map((o) => o.id)].some((k) => skip.has(k))) continue; // 作品ページが無い作品・書かない作品
  for (const s of w.seasons ?? []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.start ?? '')) continue;
    if (/劇場で公開/.test(s.broadcast ?? '') || /クール/.test(s.label ?? '')) continue; // 劇場公開と、続きのクールは対象外
    const d = days(s.start);
    if (d < 1 || d > ADD_TO) continue;
    rows.push({ id, slug: f.slug, d, start: s.start, title: w.title ?? anime.get(id)?.title ?? id, label: s.label ?? '', site: w.officialSite ?? '', broadcast: s.broadcast ?? '' });
  }
}
const articleOf = (r) => articles.find((a) => a.date === r.start && a.franchise === r.slug);
/** 直近3か月の閲覧数（アニメ本体と原作の多い方） */
const recent = (id) => (views[id]?.months ?? []).slice(-3).reduce((n, [, v]) => n + v, 0);
const popularity = (r) => Math.max(recent(r.id), recent(byAnime.get(r.id)?.key));
const line = (r) => [r.id, r.slug, r.start, `${r.d}日前`, `${r.title}${r.label ? ` ${r.label}` : ''}`, r.site, r.broadcast].join('\t');

const fresh = rows.filter((r) => r.d <= NEW_DAYS && !articleOf(r)).sort((a, b) => popularity(b) - popularity(a) || a.start.localeCompare(b.start));
const add = rows.filter((r) => r.d >= ADD_FROM && articleOf(r) && !(articleOf(r).xPosts ?? []).length).sort((a, b) => b.d - a.d);
console.log(`# ${today} 新しく書く ${fresh.length}作品（人気順）`);
for (const r of fresh) console.log(line(r));
console.log(`# 感想を足す ${add.length}作品（古い順）`);
for (const r of add) console.log(line(r));
