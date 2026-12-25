// 公式サイトを確認する作業リスト（新作・放送予定・今期放送中のアニメ）を public/data/official-queue.txt に書き出す。
// 毎日2回の定期実行（OFFICIAL_GUIDE.md）がこれを読み、上から順に公式サイトを確認して official.json を更新する。
// 並び順: もうすぐ始まる季節 → その次の季節 のうち、その季節の放送をまだ公式で確認していない作品（7日以内に確認した作品は除く）
//   → まだ一度も確認していない作品 → 確認が古い作品。同じなら放送が近い順。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { loadAvailability } from './lib/availability.mjs';
import { focusSeason, nextFocusSeason, seasonAnimeIds, inSeasonOf } from './lib/season.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const anime = (await read('src/data/catalog/anime.json', { works: [] })).works;
const fr = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const official = (await read('src/data/official.json', { works: {} })).works;
const avail = await loadAvailability();
const N = Number(process.env.OFFICIAL_QUEUE_SIZE ?? 150);

const slugOf = new Map(fr.flatMap((g) => g.anime.map((id) => [id, g.slug])));
const jst = new Date(Date.now() + 9 * 3600 * 1000);
const today = jst.toISOString().slice(0, 10);
const from = new Date(jst.getTime() - 120 * 86400 * 1000).toISOString().slice(0, 10);

const keyOf = (w) => (official[w.id] ? w.id : w.officialKey && official[w.officialKey] ? w.officialKey : w.id);
const seasons = [focusSeason(), nextFocusSeason()].filter(Boolean);
const seasonIds = await Promise.all(seasons.map((s) => seasonAnimeIds(s, anime)));
const week = new Date(jst.getTime() - 7 * 86400 * 1000).toISOString().slice(0, 10);
/** その季節の放送がまだ official.json に無い作品なら、季節の順番（0が先）。それ以外は最後 */
const tierOf = (w, o) => {
  const i = seasons.findIndex((s, n) => seasonIds[n].has(w.id) && !(o?.seasons ?? []).some((x) => inSeasonOf(s, x.start)));
  return i < 0 || (o?.checkedAt ?? '') > week ? seasons.length : i;
};
const rows = [];
for (const w of anime) {
  const o = official[keyOf(w)];
  const tier = tierOf(w, o);
  const starts = [w.start, ...(o?.seasons ?? []).map((s) => s.start)].filter(Boolean);
  // 放送予定・最近始まった作品、または公式情報で放送予定・放送中の期があるもの
  const near = starts.some((s) => s >= from.slice(0, s.length)) || (o?.seasons ?? []).some((s) => !s.start);
  if (!near && tier === seasons.length) continue;
  const next = starts.filter((s) => s >= today.slice(0, s.length)).sort()[0] ?? starts.sort().pop() ?? '';
  rows.push({ key: keyOf(w), slug: slugOf.get(w.id) ?? '', title: w.title, type: w.type, start: next, site: o?.officialSite ?? w.officialSite ?? '', checkedAt: o?.checkedAt ?? '', tier });
}
rows.sort((a, b) => a.tier - b.tier || a.checkedAt.localeCompare(b.checkedAt) || a.start.localeCompare(b.start) || a.key.localeCompare(b.key));

// 公式情報がある作品は、配信サービスの確認から30日たったら後ろに足す（配信は変わるので再確認）
// それ以外の旧作は、配信チェックの定期実行（build-availability-queue.mjs / AVAILABILITY_GUIDE.md）が担当する
const old = new Date(jst.getTime() - 30 * 86400 * 1000).toISOString().slice(0, 10);
const inRows = new Set(rows.map((r) => r.key));
for (const w of anime) {
  const key = keyOf(w);
  const a = avail[key];
  if (!a || !official[key] || inRows.has(key) || a.checkedAt > old) continue;
  rows.push({ key, slug: slugOf.get(w.id) ?? '', title: w.title, type: w.type, start: w.start ?? '', site: official[key]?.officialSite ?? w.officialSite ?? '', checkedAt: a.checkedAt });
}

const clean = (s) => String(s ?? '').replace(/[\t\n]/g, ' ');
const head = `# 公式サイトを確認するアニメ（新作・放送予定・今期）。${seasons.map((s) => s.label).join('・')}の未確認→ほかの未確認→確認が古い順。列: key\tslug\ttitle\ttype\tstart\tofficialSite\tcheckedAt`;
const lines = rows.slice(0, N).map((r) => [r.key, r.slug, clean(r.title), r.type, r.start, r.site, r.checkedAt].join('\t'));
await mkdir('public/data', { recursive: true });
await writeFile('public/data/official-queue.txt', [head, ...lines].join('\n') + '\n');
console.log(`公式確認の作業リスト ${lines.length}件（対象 ${rows.length}件、確認済み ${Object.keys(official).length}件）`);
