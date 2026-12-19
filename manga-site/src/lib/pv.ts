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
export const thumbWebp = (id: string) => `https://i.ytimg.com/vi_webp/${id}/hqdefault.webp`;
export const thumbJpg = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const embedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}`;
