// 配信状況を確認するアニメの作業リストを public/data/availability-queue.txt に書き出す。
// 毎日1:17の配信チェック定期実行（8本・各25作品、AVAILABILITY_GUIDE.md）がこれを読み、各配信サービスの公式ページで確認する。
// 並び順: まだ一度も見ていない作品（人気順） → 前に見てから30日たった作品（古い順。確認済みも、確認できず飛ばした作品も）
//         → 確認できず飛ばして30日たっていない作品（古い順）。
// 飛ばした作品は src/data/availability/skipped/<key>.json に記録がある。先頭に居座って新しい作品の枠を使わないように後ろへ回す。
// 人気の目安は build-intro-queue.mjs と同じ（日本語版Wikipediaの直近3か月の閲覧数、最近のアニメほど高く、ジブリは低く）。
// 放送前の作品は新作の公式情報の定期実行（OFFICIAL_GUIDE.md）が担当するので入れない。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { loadAvailability, loadSkipped } from './lib/availability.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const fr = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const anime = new Map((await read('src/data/catalog/anime.json', { works: [] })).works.map((w) => [w.id, w]));
const pageviews = (await read('src/data/catalog/pageviews.json', { items: {} })).items ?? {};
const avail = await loadAvailability();
const skipped = await loadSkipped();
const N = Number(process.env.AVAILABILITY_QUEUE_SIZE ?? 400);

const jst = new Date(Date.now() + 9 * 3600 * 1000);
const today = jst.toISOString().slice(0, 10);
const old = new Date(jst.getTime() - 30 * 86400 * 1000).toISOString().slice(0, 10);
const thisYear = jst.getUTCFullYear();

const recentViews = (key) => {
  const last = (pageviews[key]?.months ?? []).slice(-3);
  return last.length ? last.reduce((sum, [, v]) => sum + v, 0) / last.length : 0;
};
const score = (g, ws) => {
  const links = Math.max(0, ...ws.map((w) => w.links ?? 0));
  const latest = Math.max(0, ...ws.map((w) => (w.start ? Number(w.start.slice(0, 4)) : 0)));
  const ghibli = ws.length > 0 && ws.every((w) => (w.studios ?? []).some((s) => s.includes('ジブリ')));
  const k = ghibli ? 0.05 : latest >= thisYear - 3 ? 1.5 : latest >= thisYear - 10 ? 1 : 0.5;
  return Math.round(recentViews(g.key) * k) + links;
};

const fresh = [];
const stale = [];
const waiting = [];
const seen = new Set();
const groups = fr
  .filter((g) => !g.mangaOnly && g.anime.length)
  .map((g) => { const ws = g.anime.map((id) => anime.get(id)).filter(Boolean); return { g, ws, s: score(g, ws) }; })
  .sort((a, b) => b.s - a.s || a.g.key.localeCompare(b.g.key));
for (const { g, ws } of groups) {
  // シリーズの中は放送・公開順
  for (const w of [...ws].sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999'))) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    if (!w.start || w.start > today) continue; // 放送前・日付不明は対象外
    const a = avail[w.id] ?? (w.officialKey ? avail[w.officialKey] : undefined);
    const row = { key: w.id, slug: g.slug, title: w.title, type: w.type ?? '', start: w.start, series: g.title, site: w.officialSite ?? '', checkedAt: a?.checkedAt ?? '' };
    // 飛ばしたあとに確認できた作品は、飛ばした記録を無視する
    const skippedAt = skipped[w.id]?.skippedAt ?? '';
    const lastSeen = skippedAt > row.checkedAt ? skippedAt : row.checkedAt;
    if (!lastSeen) fresh.push(row);
    else if (lastSeen <= old) stale.push({ ...row, lastSeen });
    else if (lastSeen !== row.checkedAt) waiting.push({ ...row, lastSeen });
  }
}
for (const list of [stale, waiting]) list.sort((a, b) => a.lastSeen.localeCompare(b.lastSeen));

const clean = (s) => String(s ?? '').replace(/[\t\n]/g, ' ');
const head = '# 配信状況を確認するアニメ（未確認は人気順→30日たった作品→最近飛ばした作品）。列: key\tslug\ttitle\ttype\tstart\tseries\tofficialSite\tcheckedAt';
const lines = [...fresh, ...stale, ...waiting].slice(0, N).map((r) => [r.key, r.slug, clean(r.title), r.type, r.start, clean(r.series), r.site, r.checkedAt].join('\t'));
await mkdir('public/data', { recursive: true });
await writeFile('public/data/availability-queue.txt', [head, ...lines].join('\n') + '\n');
console.log(`配信チェックの作業リスト ${lines.length}件（未確認 ${fresh.length}件、30日たった作品 ${stale.length}件、最近飛ばした作品 ${waiting.length}件、確認済み ${Object.keys(avail).length}件）`);
