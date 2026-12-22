// 今期アニメランキング（/anime/ranking/）の点数の計算。元データは scripts/fetch-ranking.mjs が毎日集める ranking.json。
// 点数：6つの数字それぞれ「いちばん多い作品＝満点」で、ほかの作品はその割合。合計100点満点。
// どの数字も「累計」ではなく「直近7日でどれだけ増えたか・見られたか」で比べる（秋から放送中の作品と放送前の新作を同じ条件で比べるため）。
// まだ取れていない数字（APIキー未設定・記録が2日分たまる前など）があるときは、取れている数字だけで100点になるように配点を広げる。
import rankingData from '../data/catalog/ranking.json';
import { seasonPages, jstToday, quarterOf, type SeasonRow } from './season';

type Days = [string, number][];
type RankingWork = { wiki?: string; wikiDays?: Days; ytDays?: Days };
type SeasonEntry = { title?: string; season: string; workId?: string; days?: Days };
const data = rankingData as {
  fetchedAt: string | null;
  works: Record<string, RankingWork>;
  annict?: Record<string, SeasonEntry>;
  anilist?: Record<string, SeasonEntry>;
  site?: Record<string, number>;
  search?: Record<string, number>;
};

/** an: Annict視聴者数の増加 / wiki: Wikipedia閲覧数（普段より減っていたら割り引く）/ yt: 公式PV再生数の増加 / sc: Google検索での表示回数 / al: AniListの増加 / site: サイト内の閲覧数 */
export const WEIGHTS = { an: 30, wiki: 25, yt: 20, sc: 15, al: 5, site: 5 } as const;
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
  /** ここ1か月の普段の7日分（15〜44日前の中央値×7）。データが足りなければ null */
  wikiBase7: number | null;
  /** 点数に使うWikipediaの値（普段より減っていたらその割合で割り引いたもの） */
  wikiAdj: number;
  wikiTitle?: string;
  an7: number;
  al7: number;
  yt7: number;
  site7: number;
  sc7: number;
  /** Wikipedia閲覧数の前の7日からの伸び（0.5 = +50%）。数が少ない作品は null */
  growth: number | null;
};

const sum = (d: Days) => d.reduce((s, [, v]) => s + v, 0);
/** 毎日の累計の記録 → 直近7日あたりの増加（記録が2日分以上あれば、その間の増え方を7日分に換算） */
const growth7 = (d?: Days) => {
  if (!d || d.length < 2) return 0;
  const last = d[d.length - 1];
  const first = d.slice(-8)[0];
  const span = (Date.parse(last[0]) - Date.parse(first[0])) / 86400e3;
  return span > 0 ? Math.max(0, ((last[1] - first[1]) / span) * 7) : 0;
};
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const slugOf = (r: SeasonRow) => r.href?.split('/')[1] ?? '';
const seasonIdx = (slug: string) => {
  const m = slug.match(/^(\d{4})-(winter|spring|summer|autumn)$/);
  return m ? Number(m[1]) * 4 + ['winter', 'spring', 'summer', 'autumn'].indexOf(m[2]) : -1;
};
const indexBy = (rec?: Record<string, SeasonEntry>) => {
  const m = new Map<string, SeasonEntry[]>();
  for (const e of Object.values(rec ?? {})) if (e.workId) m.set(e.workId, [...(m.get(e.workId) ?? []), e]);
  return m;
};
const annictBy = indexBy(data.annict);
const anilistBy = indexBy(data.anilist);
/** その行の季節の記録。無ければ、その前の季節から続いている記録（第2クールなど） */
const entryFor = (m: Map<string, SeasonEntry[]>, row: SeasonRow) => {
  const list = m.get(row.work.id) ?? (row.work.officialKey ? m.get(row.work.officialKey) : undefined) ?? [];
  const q = quarterOf(row.start);
  const idx = q ? q.y * 4 + q.q : Infinity;
  const sorted = [...list].sort((a, b) => seasonIdx(b.season) - seasonIdx(a.season));
  // 12月末に始まる冬アニメのように、放送開始日より1つ後の季節に入っている作品は、その記録を使う
  return sorted.find((e) => seasonIdx(e.season) <= idx) ?? sorted.find((e) => seasonIdx(e.season) === idx + 1);
};

export const rankRows = (rows: SeasonRow[]): Ranked[] => {
  const seen = new Set<string>();
  const base = rows
    .filter((r) => (seen.has(r.work.id + r.title) ? false : (seen.add(r.work.id + r.title), true)))
    .map((row) => {
      const w = data.works[row.work.id] ?? (row.work.officialKey ? data.works[row.work.officialKey] : undefined) ?? {};
      const days = w.wikiDays ?? [];
      const wiki7 = sum(days.slice(-7));
      const wikiPrev7 = sum(days.slice(-14, -7));
      const baseDays = days.slice(-44, -14).map(([, v]) => v);
      const wikiBase7 = baseDays.length >= 14 ? median(baseDays) * 7 : null;
      // 普段より減っている作品（放送が終わって落ち着いてきた作品・昔からの人気作）は、その割合で割り引く。増えている作品はそのまま
      const wikiAdj = wikiBase7 && wikiBase7 > 0 ? wiki7 * Math.min(1, wiki7 / wikiBase7) : wiki7;
      return {
        row,
        wiki7,
        wikiPrev7,
        wikiBase7,
        wikiAdj,
        wikiTitle: w.wiki,
        an7: growth7(entryFor(annictBy, row)?.days),
        al7: growth7(entryFor(anilistBy, row)?.days),
        yt7: growth7(w.ytDays),
        site7: data.site?.[slugOf(row)] ?? 0,
        sc7: data.search?.[slugOf(row)] ?? 0,
        growth: wiki7 >= 300 && wikiPrev7 >= 100 ? wiki7 / wikiPrev7 - 1 : null,
      };
    });
  const val = (b: (typeof base)[number], k: K) => ({ an: b.an7, wiki: b.wikiAdj, yt: b.yt7, sc: b.sc7, al: b.al7, site: b.site7 })[k];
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
  const has: Record<K, boolean> = { an: list.some((x) => x.an7 > 0), wiki: list.some((x) => x.wikiAdj > 0), yt: list.some((x) => x.yt7 > 0), sc: list.some((x) => x.sc7 > 0), al: list.some((x) => x.al7 > 0), site: list.some((x) => x.site7 > 0) };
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
