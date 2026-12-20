// アニメのニュース記事（src/data/news.json）。/news/ 一覧・/news/<slug>/ 記事・作品ページの「最新ニュース」枠で使う。
import newsData from '../data/news.json';
import type { Pv } from './pv';

export type NewsItem = {
  slug: string;
  date: string;
  tag: string;
  franchise?: string;
  title: string;
  headline: string;
  /** 何の作品の話か（「劇場版 僕のヒーローアカデミア」） */
  subject: string;
  /** 20字前後の一言（「完全新作の制作が決定」） */
  short: string;
  description: string;
  video?: Pv;
  /** 公式Xの発表ポスト（記事の上の方に埋め込み） */
  officialPost?: string;
  /** true なら公式Xのポストを記事のいちばん上（題名のすぐ下・リード文の前）に出す */
  officialTop?: boolean;
  /** Xの反応（公式埋め込み、最大6件） */
  xPosts?: string[];
  lead: string[];
  factsTitle?: string;
  facts?: [string, string][];
  links?: { name: string; url: string }[];
  sections: { h: string; p?: string[]; ol?: string[]; cta?: { name: string; href: string } }[];
  checkedAt: string;
  sources: { name: string; url: string }[];
  credit?: string;
};

export const newsItems = ((newsData as { items: NewsItem[] }).items ?? [])
  .slice()
  .sort((a, b) => b.date.localeCompare(a.date));
export const newsHref = (n: NewsItem) => `/news/${n.slug}/`;

const todayJst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const daysAgo = (date: string) => Math.floor((Date.parse(todayJst()) - Date.parse(date)) / 86400000);
/** 「NEW」を付ける（7日以内） */
export const isNewNews = (n: NewsItem) => daysAgo(n.date) <= 7;
/** 作品ページの上に出す最新ニュース（30日以内のいちばん新しい1本） */
export const latestNewsOf = (slug: string): NewsItem | null =>
  newsItems.find((n) => n.franchise === slug && daysAgo(n.date) <= 30) ?? null;
/** 「12月19日」 */
export const mdLabel = (date: string) => `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`;
/** 「2026年12月19日」 */
export const ymdLabel = (date: string) => `${date.slice(0, 4)}年${mdLabel(date)}`;
/** 公式の埋め込みコードと同じ形（twitter.com/…/status/ID）にそろえる */
export const toTweetEmbed = (u: string) => {
  const m = u.match(/(?:x|twitter)\.com\/([^/]+)\/status\/(\d+)/);
  return m ? `https://twitter.com/${m[1]}/status/${m[2]}` : null;
};
