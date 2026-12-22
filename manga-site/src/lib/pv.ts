// 公式YouTubeチャンネルのPV（pv.json）。作品ページの「公式PV」と「見る順番」のサムネイルに使う。
// 画像はYouTubeの公式埋め込み（サムネイル）だけ。動画や画像をサイトに保存しない。
import pvData from '../data/pv.json';
import type { CatalogWork } from './catalog';

export type Pv = {
  /** YouTubeの動画ID（watch?v= のあと） */
  id: string;
  /** 「第3期 本PV」など、何のPVかを短く */
  title: string;
  /** 公式チャンネル名 */
  channel: string;
  /** 公開日 "2026-10-01"（YouTubeの公開日・日本時間）。わからなければ書かない */
  date?: string;
};
export type PvEntry = { checkedAt: string; videos: Pv[] };

const works = (pvData as { works: Record<string, PvEntry> }).works;
/** その作品（アニメのQ ID）のPV。確認済みでPVが無い作品は []、未確認は null */
export const pvOf = (w: CatalogWork): Pv[] | null => {
  const e = works[w.id] ?? (w.officialKey ? works[w.officialKey] : undefined);
  return e ? e.videos.slice(0, 3) : null;
};
/** 確認済みのPVを全部（新しい順）。見る順番で期ごとのPVを探すときに使う */
export const allPvOf = (w: CatalogWork): Pv[] =>
  [...((works[w.id] ?? (w.officialKey ? works[w.officialKey] : undefined))?.videos ?? [])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
export const thumbWebp = (id: string) => `https://i.ytimg.com/vi_webp/${id}/hqdefault.webp`;
export const thumbJpg = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}`;
/** 構造化データ（VideoObject）の uploadDate。日付だけだとSearch Consoleで「タイムゾーンがありません」になるので日本時間を付ける */
export const uploadDate = (date: string) => `${date}T00:00:00+09:00`;

// ── サイト全体のサムネイル用（2026-12-19） ──
import { animeOf, bestVodOf, type Franchise } from './franchise';
import { vodInfo, vodOrder, vodUrl } from './anime';
/** 16:9 のサムネイル（一覧用・黒帯なし） */
export const thumbMqWebp = (id: string) => `https://i.ytimg.com/vi_webp/${id}/mqdefault.webp`;
export const thumbMqJpg = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const newest = (list: Pv[]) => [...list].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))[0] ?? null;
/** その作品（アニメ1作品）のいちばん新しいPV */
export const pvOfWork = (w: CatalogWork): Pv | null => newest(pvOf(w) ?? []);
/** 作品まとめ（シリーズ全体）でいちばん新しいPV */
export const pvOfFranchise = (f: Franchise): Pv | null => newest(animeOf(f).flatMap((w) => pvOf(w) ?? []));
/** PVを見たあとのボタン：全シリーズ見放題で無料体験があるサービス */
export const ctaOfFranchise = (f: Franchise): { name: string; url: string } | null => {
  const k = bestVodOf(f, vodOrder)[0];
  return k ? { name: vodInfo[k].name, url: vodUrl(k, f.title) } : null;
};
/** シリーズ全体のPV（作品名つき・新しい順）。PvBlock に渡す */
export const pvListOfFranchise = (f: Franchise) =>
  animeOf(f)
    .flatMap((w) => (pvOf(w) ?? []).map((x) => ({ ...x, work: w.title })))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
