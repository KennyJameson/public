// 英語版ニュース（/en/news/・/en/news/<slug>/）。2026-12-20 ユーザー「翻訳もお願い、翻訳記事はnoindexではなく」
// - 英文は src/data/news-en/<日本語版と同じslug>.json（1記事1ファイル）。日本語版 src/data/news.json の項目とslugでつなぐ
// - 日付・公式PV・公式X・Xの反応・リンク先URL・出典URLは日本語版のものをそのまま使う（英文ファイルには文章だけ書く）
// - 直訳はしない。英語圏の人向けに、日本の人名・用語は英語で通じる書き方にする。日本語の文字は使わない（作品の日本語題名を除く）
import { isSnsNews, newsItems, type NewsItem } from './news';
import { enBySlug } from './en';

export type NewsEnFile = {
  slug: string;
  title: string;
  /** 検索結果に出す題名。title が長くて切れるときだけ書く（ページの見出しは title のまま） */
  searchTitle?: string;
  headline: string;
  description: string;
  tag: string;
  lead: string[];
  factsTitle?: string;
  facts?: [string, string][];
  /** 日本語版 links と同じ順番の英語のボタン名 */
  linkNames?: string[];
  /** 動画の英語名（日本語版 video.title の代わり） */
  videoTitle?: string;
  /** YouTubeチャンネルの英語名（日本語のチャンネル名のとき） */
  videoChannel?: string;
  /** 画像（images）の説明の英語。日本語版と同じ数・同じ順番 */
  imageAlts?: string[];
  /** 作品の英語名（「Dandadan」）。PVの説明などに使う */
  work: string;
  sections: { h: string; p?: string[]; ol?: string[]; cta?: { name: string; work?: string; href?: string } }[];
  /** 日本語版 sources と同じ順番の英語の出典名 */
  sourceNames?: string[];
  /** 英文を書いた日（確認日） */
  checkedAt: string;
};
export type NewsEnItem = NewsEnFile & { ja: NewsItem };

const files = import.meta.glob<{ default: NewsEnFile }>('../data/news-en/*.json', { eager: true });
const jaBySlug = new Map(newsItems.map((n) => [n.slug, n]));
export const newsEnItems: NewsEnItem[] = Object.values(files)
  .map((m) => m.default)
  .filter((e) => jaBySlug.has(e.slug))
  .map((e) => ({ ...e, ja: jaBySlug.get(e.slug)! }))
  .sort((a, b) => b.ja.date.localeCompare(a.ja.date));
export const newsEnBySlug = new Map(newsEnItems.map((e) => [e.slug, e]));
export const newsEnHref = (e: { slug: string }) => `/en/news/${e.slug}/`;
/** 英語の日付「Dec 20, 2026」 */
export const enDate = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
/** 本文のボタン：work（作品slug）があれば英語版の作品ページ、無ければ日本語版のアニメまとめ */
export const ctaOf = (c: { name: string; work?: string; href?: string }) => {
  if (c.href) return { name: c.name, href: c.href, ja: !c.href.startsWith('/en/') };
  if (c.work && enBySlug.has(c.work)) return { name: c.name, href: `/en/${c.work}/`, ja: false };
  return { name: `${c.name} (in Japanese)`, href: `/${c.work}/anime/`, ja: true };
};
/**
 * 記事の下の「Read next」4本。同じ作品（最大2本）→ 新しい強いニュース（最大2本）→ この記事のすぐ前の日付の記事、の順で埋める。
 * 最後の1本は必ず前の日付の記事から選ぶので、古い記事にもどこかからリンクが届く（Googleが見つけやすい）
 */
export const nextNewsOf = (e: NewsEnItem): NewsEnItem[] => {
  const i = newsEnItems.findIndex((x) => x.slug === e.slug);
  const rest = [...newsEnItems.slice(i + 1), ...newsEnItems.slice(0, i)];
  const same = e.ja.franchise ? newsEnItems.filter((x) => x.slug !== e.slug && x.ja.franchise === e.ja.franchise).slice(0, 2) : [];
  const strong = newsEnItems.filter((x) => x.slug !== e.slug && isSnsNews(x.ja)).slice(0, 2);
  const picked = [...new Set([...same, ...strong])].slice(0, 3);
  return [...picked, ...rest.filter((x) => !picked.includes(x)).slice(0, 4 - picked.length)];
};
