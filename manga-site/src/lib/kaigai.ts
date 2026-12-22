// 「海外の反応」：放送のあとに海外で投稿された英語の感想を、短く引用して日本語に訳したもの。
// データは src/data/kaigai/<slug>.json（1作品1ファイル）。足すとページ・一覧・作品ページ・アニメ一覧に自動で出る。
export type KaigaiVoice = {
  /** groups の id。'top' は使い分けのない1件 */
  group: string;
  ja: string;
  en: string;
  by: string;
  url: string;
  /** 投稿日時（UTC） */
  at: string;
  /** 確認した時点のいいね数 */
  likes: number;
};
export type Kaigai = {
  slug: string;
  /** どの期の感想か（アニメのWikidata ID）。一覧ではこの作品の行にだけ出す */
  anime: string[];
  title: string;
  short: string;
  /** ページを出す日 */
  date: string;
  /** 「最終回のあと」「第5話のあと」など、いつの感想か */
  scope: string;
  checkedAt: string;
  lead: string;
  image?: { src: string; width: number; height: number; alt: string; credit: string };
  groups: { id: string; title: string }[];
  voices: KaigaiVoice[];
};

const files = import.meta.glob<Kaigai>('../data/kaigai/*.json', { eager: true, import: 'default' });
export const kaigaiList: Kaigai[] = Object.values(files).sort((a, b) => b.date.localeCompare(a.date));
const bySlug = new Map(kaigaiList.map((k) => [k.slug, k]));
export const kaigaiOf = (slug: string) => bySlug.get(slug);
export const kaigaiOfAnime = (id: string) => kaigaiList.find((k) => k.anime.includes(id));
export const kaigaiHref = (k: { slug: string }) => `/${k.slug}/kaigai/`;

/** 紹介した声の中で、いいねがいちばん多い1件 */
export const topVoice = (k: Kaigai) => k.voices.reduce((a, b) => (b.likes > a.likes ? b : a));

/** 投稿日（日本時間の「12月15日」） */
export const voiceDay = (v: KaigaiVoice) => {
  const d = new Date(Date.parse(v.at) + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
};
