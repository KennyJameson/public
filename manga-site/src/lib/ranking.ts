// 今期アニメランキング（/anime/ranking/）の点数の計算。元データは scripts/fetch-ranking.mjs が毎日集める ranking.json。
// 点数：それぞれの数字で「いちばん多い作品＝満点」、ほかの作品はその割合。合計100点満点。
// ・Annictの伸びは記録が7日分たまるまで配点を減らす（2日で2〜3人の差が順位を動かさないように）
// ・Wikipediaの記事がない／検索数を調べていない／AniListに見つからない作品は、0点ではなく「ほかの作品の真ん中の値」で補う
// ・第2クールなどで、前の季節の登録者数しかない作品も、合計は真ん中の値にする（放送済みの分の視聴者まで数えて、新作より大きく有利になるため）
// ・まだ取れていない数字（検索数を入れる前など）があるときは、取れている数字だけで100点になるように配点を広げる
// YouTubeの再生数は、ほかのデータと混ぜた独自の点数にすることが規約（Developer Policies III.E.4.h）で認められていないので入れない。
// 再生数だけで並べた「PV再生数」の順位（pvRows）を別に出す。
import rankingData from '../data/catalog/ranking.json';
import keywordData from '../data/ranking-keywords.json';
import { pvOf, type Pv } from './pv';
import { seasonPages, jstToday, quarterOf, type SeasonRow } from './season';

type Days = [string, number][];
type RankingWork = { wiki?: string; wikiDays?: Days };
type SeasonEntry = { title?: string; season: string; workId?: string; days?: Days };
const data = rankingData as {
  fetchedAt: string | null;
  works: Record<string, RankingWork>;
  annict?: Record<string, SeasonEntry>;
  anilist?: Record<string, SeasonEntry>;
  /** 公式PV（YouTube）の再生数と公開日。動画ID → 回数・日付 */
  pv?: { fetchedAt: string; views: Record<string, number>; dates?: Record<string, string> };
};
/** 月に1回、キーワードプランナーで調べた「作品名」の月間検索数（作品ID → 回数）と、3か月での増減（作品ID → %）。やり方は RANKING_KEYWORDS_GUIDE.md */
const keywords = keywordData as { month: string | null; works: Record<string, number>; growth?: Record<string, number> };

/** want: Annictの登録者数の合計 / an: その7日間の伸び / kw: 月間検索数 / up: 検索数の3か月の伸び / wiki: Wikipedia閲覧数（普段より減っていたら割り引く）/ al: AniListの登録者数の合計 */
export const WEIGHTS = { want: 30, an: 15, kw: 20, up: 5, wiki: 20, al: 10 } as const;
type K = keyof typeof WEIGHTS;
export const rankingUpdatedAt = data.fetchedAt;
export const keywordMonth = keywords.month;
/** 検索数 → 点の元。桁が1つ増えるごとに同じだけ増える（10回＝0、100回＝1、1万回＝3、100万回＝5）。シリーズ全体で検索される長寿作品だけが飛び抜けないように */
const kwStep = (v: number) => Math.max(0, Math.log10(Math.max(v, 1)) - 1);
/** 検索数の伸び（%）→ 0〜3。+300%（4倍）で満点。月1,000回未満は少しの差で大きく動くので数えない。減った作品は0 */
const upStep = (kw: number | null, g: number | null) => (kw === null || kw < 1000 || g === null ? 0 : Math.min(Math.max(g, 0), 300) / 100);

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
  hasWiki: boolean;
  /** Annictの登録者数の合計と、記録のある期間（最長7日）で増えた人数・その日数 */
  want: number | null;
  anUp: number;
  anSpan: number;
  al: number | null;
  kw: number | null;
  /** 検索数の3か月での増減（%） */
  kwGrowth: number | null;
  /** 検索数が3か月で2倍以上になった作品（「検索アップ」の印） */
  kwUp: boolean;
  /** Wikipedia閲覧数の前の7日からの伸び（0.5 = +50%）。数が少ない作品は null */
  growth: number | null;
};

const sum = (d: Days) => d.reduce((s, [, v]) => s + v, 0);
const latest = (d?: Days) => d?.[d.length - 1]?.[1] ?? 0;
/** 毎日の累計の記録 → 直近（最長7日）で増えた数と、その日数。推計で7日分にふくらませない */
const increase = (d?: Days) => {
  if (!d || d.length < 2) return { up: 0, span: 0 };
  const last = d[d.length - 1];
  const from = Date.parse(last[0]) - 7 * 86400e3;
  const first = d.find(([day]) => Date.parse(day) >= from) ?? last;
  return { up: Math.max(0, last[1] - first[1]), span: Math.round((Date.parse(last[0]) - Date.parse(first[0])) / 86400e3) };
};
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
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

/** 使える数字だけで100点になるように広げた配点。Annictの伸びは、記録が7日分たまるまで日数の割合で減らす */
const weightsNow = (active: K[], anSpan: number): Record<K, number> => {
  const raw = (k: K) => (active.includes(k) ? WEIGHTS[k] * (k === 'an' ? Math.min(1, anSpan / 7) : 1) : 0);
  const keys = Object.keys(WEIGHTS) as K[];
  const total = keys.reduce((s, k) => s + raw(k), 0) || 1;
  return Object.fromEntries(keys.map((k) => [k, (raw(k) * 100) / total])) as Record<K, number>;
};

/** 登録者数の合計。その季節の記録があるときだけ。前の季節の記録しか無ければ null */
const totalOf = (e: SeasonEntry | undefined, row: SeasonRow) => {
  const q = quarterOf(row.start);
  if (!e || (q && seasonIdx(e.season) < q.y * 4 + q.q)) return null;
  return latest(e.days);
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
      const an = entryFor(annictBy, row);
      const { up: anUp, span: anSpan } = increase(an?.days);
      const byId = (m?: Record<string, number>) => m?.[row.work.id] ?? (row.work.officialKey ? m?.[row.work.officialKey] : undefined) ?? null;
      const kw = byId(keywords.works);
      const kwGrowth = byId(keywords.growth);
      return {
        row,
        hasWiki: days.length > 0,
        // Annictに無い作品（映画など）は 0、前の季節の記録しかない作品は null
        want: an ? totalOf(an, row) : 0,
        anUp,
        anSpan,
        al: totalOf(entryFor(anilistBy, row), row),
        kw,
        kwGrowth,
        kwUp: upStep(kw, kwGrowth) >= 1,
        wiki7,
        wikiPrev7,
        wikiBase7,
        wikiAdj,
        wikiTitle: w.wiki,
        growth: wiki7 >= 300 && wikiPrev7 >= 100 ? wiki7 / wikiPrev7 - 1 : null,
      };
    });
  // 検索数は、その季節の作品の3割以上を調べてあるときだけ使う（季節が変わった直後に、前の季節の数字だけで決まらないように）
  const kwOn = base.filter((b) => b.kw !== null).length >= Math.max(1, base.length * 0.3);
  const midOf = (f: (b: (typeof base)[number]) => number | null) => median(base.map(f).filter((v): v is number => v !== null && v > 0));
  const mid = { want: midOf((b) => b.want), kw: midOf((b) => (b.kw === null ? null : kwStep(b.kw))), wiki: midOf((b) => (b.hasWiki ? b.wikiAdj : null)), al: midOf((b) => b.al) };
  const val = (b: (typeof base)[number], k: K) =>
    ({ want: b.want ?? mid.want, an: b.anUp, kw: !kwOn ? 0 : b.kw === null ? mid.kw : kwStep(b.kw), up: kwOn ? upStep(b.kw, b.kwGrowth) : 0, wiki: b.hasWiki ? b.wikiAdj : mid.wiki, al: b.al ?? mid.al })[k];
  const keys = Object.keys(WEIGHTS) as K[];
  const max = Object.fromEntries(keys.map((k) => [k, Math.max(0, ...base.map((b) => val(b, k)))])) as Record<K, number>;
  const weight = weightsNow(keys.filter((k) => max[k] > 0), Math.max(0, ...base.map((b) => b.anSpan)));
  const pt = (k: K, v: number) => (weight[k] ? weight[k] * (v / max[k]) : 0);
  return base
    .map((b) => {
      const parts = Object.fromEntries(keys.map((k) => [k, pt(k, val(b, k))])) as Record<K, number>;
      return { ...b, parts, score: keys.reduce((s, k) => s + parts[k], 0), rank: 0 };
    })
    // どの数字も取れていない作品（補った値だけの作品）は並べない
    .filter((x) => x.score >= 0.5 && (x.want || x.anUp > 0 || x.hasWiki || x.kw || x.al))
    .sort((a, b) => b.score - a.score || b.wiki7 - a.wiki7)
    .map((x, i) => ({ ...x, rank: i + 1 }));
};

export const pvUpdatedAt = data.pv?.fetchedAt ?? null;
/** 公式PVの再生数の多い順。昔の期のPVと比べないように、放送開始の1年前から後に出たPVのうち、いちばん再生されている1本で比べる */
export const pvRows = (list: Ranked[]): { x: Ranked; pv: Pv; views: number }[] => {
  const views = data.pv?.views ?? {};
  const dates = data.pv?.dates ?? {};
  const out = list.flatMap((x) => {
    const start = x.row.start ?? '';
    const from = /^\d{4}/.test(start) ? `${Number(start.slice(0, 4)) - 1}${(start + '-01-01').slice(4, 10)}` : '';
    const best = (pvOf(x.row.work) ?? [])
      .filter((v) => views[v.id] && (dates[v.id] ?? v.date ?? '') >= (from || '9999'))
      .sort((a, b) => views[b.id] - views[a.id])[0];
    return best ? [{ x, pv: best, views: views[best.id] }] : [];
  });
  // 同じPVが2行に出ないように（同じ作品の別の行）
  const seen = new Set<string>();
  return out.sort((a, b) => b.views - a.views).filter((o) => (seen.has(o.pv.id) ? false : (seen.add(o.pv.id), true)));
};

/** いま使っている数字と、その配点 */
export const activeWeights = (list: Ranked[]) => {
  const keys = (Object.keys(WEIGHTS) as K[]).filter((k) => list.some((x) => x.parts[k] > 0));
  const w = weightsNow(keys, Math.max(0, ...list.map((x) => x.anSpan)));
  // 四捨五入で合計が99や101にならないように、小数の大きい順に1点ずつ足して100にそろえる
  const out = keys.map((k) => ({ k, pt: Math.floor(w[k]), rest: w[k] % 1 }));
  let left = 100 - out.reduce((s, x) => s + x.pt, 0);
  for (const x of [...out].sort((a, b) => b.rest - a.rest)) if (left-- > 0) x.pt++;
  return out.map(({ k, pt }) => ({ k, pt }));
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
