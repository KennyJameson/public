// 最新刊ページ（/<slug>/saishinkan/）のデータ。
// 手で入れたデータ（latest-volumes.json）を基本に、楽天APIで新しい巻が見つかったらそちらを使う。
import latestData from '../data/latest-volumes.json';
import mangaData from '../data/catalog/manga.json';
import type { Franchise } from './franchise';

export type Vol = { vol: number; date: string | null; price?: number; edition?: string; url?: string; isbn?: string; auto?: boolean };
export type Series = {
  id: string;
  name: string;
  bookTitle: string;
  creator: string;
  publisher: string;
  label: string;
  magazine?: string;
  kind: string;
  latest: Vol;
  next: Vol | null;
  /** 最終巻の巻数（完結が公式に発表されているときだけ）。最新刊がこの巻になると「完結」と表示する */
  finalVol?: number;
  extra?: string;
  officialUrl: string;
  rakuten?: { title: string; publisher?: string; exclude?: string[] };
};
export type LatestWork = {
  titleSuffix: string;
  lead: string;
  checkedAt: string;
  series: Series[];
  notes: string[];
  sources: { name: string; url: string }[];
};

/** 楽天APIで取った巻（fetch-manga.mjs が catalog/manga.json の series に保存する） */
type RakutenVol = { vol: number; date: string | null; price: number; url: string };
const rakutenSeries =
  ((mangaData as any).series ?? {}) as Record<string, { checkedAt: string; released: RakutenVol | null; upcoming: RakutenVol | null }>;

const works = (latestData as { works: Record<string, LatestWork> }).works;

const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

/** 発売日を過ぎていたら「最新刊」に繰り上げる（手で入れた次巻も、日付が来たら自動で最新刊になる） */
const settle = (s: Series): Series => {
  let latest = s.latest;
  let next = s.next;
  const r = rakutenSeries[`${worksKeyOf(s)}:${s.id}`];
  if (r?.released && r.released.vol > latest.vol) latest = { ...r.released, auto: true };
  if (r?.upcoming && r.upcoming.vol > latest.vol && (!next || r.upcoming.vol >= next.vol)) next = { ...r.upcoming, auto: true };
  if (next && next.vol <= latest.vol) next = null;
  if (next?.date && next.date <= today()) {
    latest = next;
    next = null;
  }
  return { ...s, latest, next };
};
// series → 作品キー（楽天データのキーに使う）
const seriesKey = new Map<Series, string>();
for (const [k, w] of Object.entries(works)) for (const s of w.series) seriesKey.set(s, k);
const worksKeyOf = (s: Series) => seriesKey.get(s) ?? '';

export const latestOf = (f: Franchise): LatestWork | null => {
  const w = works[f.key];
  return w ? { ...w, series: w.series.map(settle) } : null;
};
/** 最終巻まで発売済みか（最終巻の発売日が来るまでは、今までどおり次の巻の予定を出す） */
export const isCompleted = (s: Series) => !!s.finalVol && !s.next && s.latest.vol >= s.finalVol;
export const hasLatestPage = (f: Franchise) => !!works[f.key];
export const latestHref = (f: Franchise) => `/${f.slug}/saishinkan/`;

/** 「2026-12-09」→「2026年12月9日」 */
export const jpDate = (d: string | null) => {
  if (!d) return '未発表';
  const [y, m, day] = d.split('-').map(Number);
  return day ? `${y}年${m}月${day}日` : `${y}年${m}月`;
};
/** 曜日つき「2026年12月9日（水）」 */
export const jpDateW = (d: string | null) => {
  if (!d || d.length < 10) return jpDate(d);
  const w = '日月火水木金土'[new Date(`${d}T00:00:00Z`).getUTCDay()];
  return `${jpDate(d)}（${w}）`;
};
