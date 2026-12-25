// アニメのニュース記事。/news/ 一覧・/news/<slug>/ 記事・作品ページの「最新ニュース」枠で使う。
// - src/data/news.json … 手で書いた記事（items にまとめて入っている）
// - src/data/news/<slug>.json … 1記事1ファイル。定期実行（NEWS_GUIDE.md）はこちらに足す（同時に書いてもぶつからないように）
// 同じ slug が両方にあるときは news/<slug>.json を使う
import newsData from '../data/news.json';
import type { Pv } from './pv';

export type NewsItem = {
  slug: string;
  date: string;
  tag: string;
  franchise?: string;
  title: string;
  /** 検索結果に出す題名。title が長くて切れるときだけ書く（ページの見出しは title のまま） */
  searchTitle?: string;
  headline: string;
  /** 何の作品の話か（「劇場版 僕のヒーローアカデミア」） */
  subject: string;
  /** 20字前後の一言（「完全新作の制作が決定」） */
  short: string;
  description: string;
  video?: Pv;
  /** 公式Xの発表ポスト（本文の下に埋め込み） */
  officialPost?: string;
  officialTop?: boolean; // 12/22から未使用（公式Xは常に本文の下）。古い記事のデータに残っているので型だけ残す
  /** サイトに出した日時（例 2026-12-22T20:30+09:00）。Xの反応なしで先に出した記事に、約3時間後から反応を探して足すために使う */
  publishedAt?: string;
  /** Xの反応（公式埋め込み、最大6件）。まだ無い記事では欄ごと出ない */
  xPosts?: string[];
  /** プレスリリース（PR TIMES）で配られた公式画像。最大2枚、切り抜かずに出す。credit は権利表記、from は配信元の会社、release はリリースのURL。credits はランキング画像だけ（1枚に複数作品の画像を入れたとき、作品ごとの権利表記とリリース。NEWS_GUIDE.md 5-3） */
  images?: { src: string; width: number; height: number; alt: string; credit: string; from?: string; release?: string; credits?: { work: string; credit: string; release: string }[] }[];
  /** SNSに流すかの点数 [知名度, 話題の大きさ, 意外さ]（各0〜2点。NEWS_GUIDE.md 5-5）。無い記事は流さない */
  sns?: [number, number, number];
  lead: string[];
  factsTitle?: string;
  facts?: [string, string][];
  /** 公式発表のアニメーション制作会社（サイトの制作会社ページと同じ表記。例 ["サイエンスSARU"]）。記事の下の制作会社欄・制作会社ページのニュース欄に使う */
  studios?: string[];
  links?: { name: string; url: string }[];
  sections: { h: string; p?: string[]; ol?: string[]; cta?: { name: string; href: string } }[];
  checkedAt: string;
  sources: { name: string; url: string }[];
  credit?: string;
};

const newsFiles = import.meta.glob<{ default: NewsItem }>('../data/news/*.json', { eager: true });
const fileItems = Object.values(newsFiles).map((m) => m.default).filter((n) => n && n.slug);
const fileSlugs = new Set(fileItems.map((n) => n.slug));
export const newsItems = [
  ...fileItems,
  ...((newsData as { items: NewsItem[] }).items ?? []).filter((n) => !fileSlugs.has(n.slug)),
]
  .sort((a, b) => b.date.localeCompare(a.date));
/** SNSに流す記事か：点数が合計4点以上で知名度1点以上（強いニュース）。毎週日曜の「今週のランキング」は点数なしでも流す */
export const isSnsNews = (n: NewsItem) =>
  n.slug.endsWith('-weekly-anime-ranking') || (!!n.sns && n.sns[0] >= 1 && n.sns[0] + n.sns[1] + n.sns[2] >= 4);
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
