// 今期アニメランキング（/anime/ranking/）の点数の計算。元データは scripts/fetch-ranking.mjs が毎日集める ranking.json。
// 点数：4つの数字それぞれ「いちばん多い作品＝満点」で、ほかの作品はその割合。合計100点満点。
// まだ取れていない数字（APIキー未設定など）があるときは、取れている数字だけで100点になるように配点を広げる。
import rankingData from '../data/catalog/ranking.json';
import { seasonPages, jstToday, type SeasonRow } from './season';

type Days = [string, number][];
type RankingWork = { wiki?: string; wikiDays?: Days; ytDays?: Days };
const data = rankingData as { fetchedAt: string | null; works: Record<string, RankingWork>; site?: Record<string, number>; search?: Record<string, number> };

export const WEIGHTS = { wiki: 45, yt: 25, sc: 25, site: 5 } as const;
type K = keyof typeof WEIGHTS;
export const rankingUpdatedAt = data.fetchedAt;

export type Ranked = {
  row: SeasonRow;
  rank: number;
  score: number;
  /** 内訳（点） */
  parts: Record<K, number>;
  wiki7: number;
  wikiPrev7: number;
  wikiTitle?: string;
  yt7: number;
  site7: number;
  sc7: number;
  /** Wikipedia閲覧数の前の7日からの伸び（0.5 = +50%）。数が少ない作品は null */
  growth: number | null;
};

const sum = (d: Days) => d.reduce((s, [, v]) => s + v, 0);
const ytGrowth = (d?: Days) => {
  if (!d || d.length < 2) return 0;
  const last = d[d.length - 1];
  const first = d.slice(-8)[0];
  const span = (Date.parse(last[0]) - Date.parse(first[0])) / 86400e3;
  return span > 0 ? Math.max(0, ((last[1] - first[1]) / span) * 7) : 0;
};
const slugOf = (r: SeasonRow) => r.href?.split('/')[1] ?? '';

export const rankRows = (rows: SeasonRow[]): Ranked[] => {
  const seen = new Set<string>();
  const base = rows
    .filter((r) => (seen.has(r.work.id + r.title) ? false : (seen.add(r.work.id + r.title), true)))
    .map((row) => {
      const w = data.works[row.work.id] ?? (row.work.officialKey ? data.works[row.work.officialKey] : undefined) ?? {};
      const days = w.wikiDays ?? [];
      const wiki7 = sum(days.slice(-7));
      const wikiPrev7 = sum(days.slice(-14, -7));
      return {
        row,
        wiki7,
        wikiPrev7,
        wikiTitle: w.wiki,
        yt7: ytGrowth(w.ytDays),
        site7: data.site?.[slugOf(row)] ?? 0,
        sc7: data.search?.[slugOf(row)] ?? 0,
        growth: wiki7 >= 300 && wikiPrev7 >= 100 ? wiki7 / wikiPrev7 - 1 : null,
      };
    });
  const val = (b: (typeof base)[number], k: K) => ({ wiki: b.wiki7, yt: b.yt7, site: b.site7, sc: b.sc7 })[k];
  const keys = Object.keys(WEIGHTS) as K[];
  const max = Object.fromEntries(keys.map((k) => [k, Math.max(0, ...base.map((b) => val(b, k)))])) as Record<K, number>;
  const active = keys.filter((k) => max[k] > 0);
  const total = active.reduce((s, k) => s + WEIGHTS[k], 0) || 1;
  const pt = (k: K, v: number) => (active.includes(k) ? (WEIGHTS[k] * 100) / total * (v / max[k]) : 0);
  return base
    .map((b) => {
      const parts = Object.fromEntries(keys.map((k) => [k, pt(k, val(b, k))])) as Record<K, number>;
      return { ...b, parts, score: keys.reduce((s, k) => s + parts[k], 0), rank: 0 };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score || b.wiki7 - a.wiki7)
    .map((x, i) => ({ ...x, rank: i + 1 }));
};

/** いま使っている数字（APIキー未設定の数字は外れる）と、その配点 */
export const activeWeights = (list: Ranked[]) => {
  const has: Record<K, boolean> = { wiki: list.some((x) => x.wiki7 > 0), yt: list.some((x) => x.yt7 > 0), site: list.some((x) => x.site7 > 0), sc: list.some((x) => x.sc7 > 0) };
  const keys = (Object.keys(WEIGHTS) as K[]).filter((k) => has[k]);
  const total = keys.reduce((s, k) => s + WEIGHTS[k], 0) || 1;
  return keys.map((k) => ({ k, pt: Math.round((WEIGHTS[k] * 100) / total) }));
};

/** /anime/ranking/ で出す季節：その季節の最後の月（12・3・6・9月）は次の季節の「期待度」、それ以外は今の季節 */
export const rankingSeason = () => {
  const pages = seasonPages();
  const m = Number(jstToday().slice(5, 7));
  const lastMonth = m % 3 === 0;
  const now = pages.find((p) => p.y * 4 + p.q === Math.floor((Number(jstToday().slice(0, 4)) * 12 + m - 1) / 3));
  const curIdx = Number(jstToday().slice(0, 4)) * 4 + Math.floor((m - 1) / 3);
  const next = pages.find((p) => p.y * 4 + p.q === curIdx + 1);
  const pick = lastMonth ? next ?? now : now ?? next;
  return pick ? { ...pick, preview: pick === next } : null;
};

/** 作品ID → 今の順位（作品ページ・季節ページ用） */
let cache: { label: string; map: Map<string, number> } | null = null;
export const currentRankOf = (workId: string) => {
  if (!cache) {
    const s = rankingSeason();
    const map = new Map<string, number>();
    if (s) for (const r of rankRows(s.rows)) if (!map.has(r.row.work.id)) map.set(r.row.work.id, r.rank);
    cache = { label: s ? `${s.y}${['冬', '春', '夏', '秋'][s.q]}` : '', map };
  }
  const rank = cache.map.get(workId);
  return rank ? { rank, label: cache.label } : null;
};
