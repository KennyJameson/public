// アニメが原作の何巻までか（src/data/source-range/<作品キー>.json）。作品ページの「アニメは原作の何巻まで？」に使う。
// 毎日の定期実行が RANGE_GUIDE.md の手順で1作品1ファイルずつ足す。書いてよいのは出典で確認できたことだけ。
import { animeOf, richData, type Franchise } from './franchise';
import { officialOf, isFuture, type Season } from './official';

export type RangeItem = {
  /** 「第1期」 */
  label: string;
  /** 何巻まで */
  volume: number;
  /** その巻の途中まで（続きも同じ巻から） */
  partial?: boolean;
  /** 「第74話まで」など */
  chapter?: string;
};
export type SourceRange = {
  title: string;
  /** known=確認できた / unaired=放送前・初放送中でまだ決まっていない / pending=根拠が足りない / none=巻で数えられない（ゲーム原作など） */
  status: 'known' | 'unaired' | 'pending' | 'none';
  /** 原作の種類 */
  book?: '漫画' | '小説';
  /** 続きを探すときの本の題名（作品名と違うときだけ） */
  bookTitle?: string;
  /** 続きが別の題名の本に移るときだけ：その本の題名と巻（「魔法騎士レイアース2」の1巻から など） */
  nextBook?: { title: string; volume: number };
  aired?: RangeItem[];
  basis?: 'official' | 'titles' | 'media';
  /** 公式が発表した、次の期で描く範囲（「前座修業篇」など） */
  upcomingScope?: string;
  /** 次に始まるアニメが、いまのアニメの続きではないとき（作り直しなど）の説明。「この期の前に◯巻から」の案内の代わりに出す */
  upcomingNote?: string;
  reason?: string;
  checkedAt: string;
  /** 次に確認する日（2クールなど、作業リストの自動計算より後に見たいときだけ） */
  recheckAt?: string;
  sources?: { name: string; url: string }[];
};

const files = import.meta.glob<{ default: SourceRange }>('../data/source-range/*.json', { eager: true });
const ranges = new Map(Object.entries(files).map(([p, m]) => [p.split('/').pop()!.replace(/\.json$/, ''), m.default]));

/** キーは作品の親ページのキー（原作のWikidata ID）。Wikidataで原作が足されてキーが変わったときのため、アニメのIDでも探す */
export const rangeOf = (f: Franchise): SourceRange | null => ranges.get(f.key) ?? f.anime.map((id) => ranges.get(id)).find(Boolean) ?? null;

/** いちばん新しい放送済みの期。確認できた作品だけ */
export const lastRangeOf = (f: Franchise): RangeItem | null => {
  const r = rangeOf(f);
  return r?.status === 'known' ? r.aired?.at(-1) ?? null : null;
};
/** 続きを読み始める巻 */
export const nextVolumeOf = (x: RangeItem) => (x.partial ? x.volume : x.volume + 1);
/** 続きの本（題名が変わるときだけ title が入る）と巻 */
export const nextReadOf = (r: SourceRange, x: RangeItem) => r.nextBook ?? { title: null, volume: nextVolumeOf(x) };
/** 「9巻の途中」「8巻」 */
export const volumeText = (x: RangeItem) => `${x.volume}巻${x.partial ? 'の途中' : ''}`;

/** ページに「何巻まで」の答えがあるか（タイトルに出してよいか） */
export const hasRangeAnswer = (f: Franchise) => !!richData[f.slug] || !!lastRangeOf(f);

/** これから始まる期（公式で確認済み） */
export const upcomingSeasonOf = (f: Franchise): Season | null =>
  animeOf(f)
    .flatMap((w) => officialOf(w)?.seasons ?? [])
    .filter((s) => isFuture(s.start))
    .sort((a, b) => a.start!.localeCompare(b.start!))[0] ?? null;

export const basisText = {
  official: '公式・出版社の発表で確認',
  titles: 'アニメ各話の題名と、原作の収録話の題名を照らし合わせて確認',
  media: 'ニュースサイトなどの記事で確認',
} as const;
