import animeData from '../data/catalog/anime.json';
import mangaData from '../data/catalog/manga.json';
import availData from '../data/availability.json';
import officialData from '../data/official.json';
import rankingData from '../data/catalog/ranking.json';
import { mergeAvailability } from '../../scripts/lib/merge-availability.mjs';

export type CatalogWork = {
  id: string;
  slug: string;
  title: string;
  /** 英語名（Wikidata） */
  en?: string | null;
  kana: string | null;
  type: string;
  start: string | null;
  episodes: number | null;
  officialSite: string | null;
  basedOn: { id: string; title: string }[];
  studios: string[];
  /** 公式情報（official.json）を手入力の新作キーで書いたあと、Wikidataに登録されて合流した場合の元のキー */
  officialKey?: string;
  /** official.json から作った作品（Wikidataにまだ無い新作） */
  manual?: boolean;
};
export type Availability = {
  checkedAt: string;
  services: Record<string, string>; // vod.json のキー → 「見放題」など
  sources: { name: string; url: string }[];
  /** vod.json に無い配信先の名前（「ほか12サービス」と表示） */
  others?: string[];
  note?: string;
  /** 主な配信サービスを確認したが、どこにも配信が見つからなかった */
  none?: boolean;
  /** none のとき、検索して確かめたサービスの名前（書いてあれば、ページの説明にこの名前を並べる） */
  checked?: string[];
  /** DVDの宅配レンタル（TSUTAYA DISCAS）で借りられることを確認した作品。label はどの版か（同じ題名の作品が複数あるとき）、discs は「DVD全42巻」など */
  rental?: { label?: string; discs: string };
};
export type MangaInfo = {
  title: string;
  checkedAt: string;
  count: number;
  latest: { title: string; author: string; publisher: string; salesDate: string; price: number; image: string; url: string } | null;
};

export const catalog = (animeData as { works: CatalogWork[] }).works;
export const catalogFetchedAt = (animeData as { fetchedAt: string | null }).fetchedAt;
export const availability: Record<string, Availability> = { ...(availData as { works: Record<string, Availability> }).works };
// 配信チェックの定期実行が書く1作品1ファイル（src/data/availability/<Q数字>.json）。同じ作品が両方にあるときは mergeAvailability の決まり
// 作品ごとのページ（U-NEXTなど）で確かめた配信先なので、確認した日より後に始まる期（第2期・第2クールなど）の配信先ではない。
// そのままだと「春アニメの第2期がU-NEXTで見られる」ように読めるため、どの期の配信先かのメモを自動で付ける
const seasonStart = (slug: string) => { const [y, q] = slug.split('-'); return `${y}-${{ winter: '01', spring: '04', summer: '07', autumn: '10' }[q] ?? '01'}`; };
const officialSeasons = (officialData as { works: Record<string, { seasons?: { label?: string; start?: string }[] }> }).works;
const annictSeasons = Object.values(((rankingData as { annict?: Record<string, { workId?: string; label?: string; season: string }> }).annict ?? {}));
const hasLaterSeason = (key: string, checkedAt: string) =>
  (officialSeasons[key]?.seasons ?? []).some((s) => s.label && s.start && s.start > checkedAt.slice(0, s.start.length)) ||
  annictSeasons.some((a) => a.workId === key && a.label && seasonStart(a.season) > checkedAt.slice(0, 7));
const availFiles = import.meta.glob<{ default: Availability }>('../data/availability/*.json', { eager: true });
for (const [path, mod] of Object.entries(availFiles)) {
  const key = path.split('/').pop()!.replace(/\.json$/, '');
  const d = mod.default;
  if (!d?.checkedAt) continue;
  const note = d.note ?? (!availability[key] && !d.none && hasLaterSeason(key, d.checkedAt) ? 'これまでの期の配信先です。' : undefined);
  availability[key] = mergeAvailability(availability[key], { ...d, services: d.services ?? {}, ...(note ? { note } : {}) });
}
// 新作キーで書いた配信情報を、Wikidataに合流した作品のIDでも引けるようにする
for (const w of catalog) if (w.officialKey && !availability[w.id] && availability[w.officialKey]) availability[w.id] = availability[w.officialKey];
export const manga = (mangaData as { items: Record<string, MangaInfo> }).items;

/** 公式で配信状況を確認した作品だけ検索エンジンに出す（薄いページ対策） */
export const isIndexable = (w: CatalogWork) => !!availability[w.id];

/** 「独占」を含む配信がある作品 */
export const exclusiveService = (w: CatalogWork) =>
  Object.entries(availability[w.id]?.services ?? {}).find(([, v]) => v.includes('独占'))?.[0] ?? null;

export const yearOf = (w: CatalogWork) => (w.start ? Number(w.start.slice(0, 4)) : null);
export const years = [...new Set(catalog.map(yearOf).filter((y): y is number => !!y))].sort((a, b) => b - a);
/** 年代一覧に出す年：来年まで。それより先（公開年だけ発表された劇場版など）は放送予定ページ /anime/upcoming/ にまとめる */
export const lastListedYear = new Date(Date.now() + 9 * 3600e3).getUTCFullYear() + 1;
export const listedYears = years.filter((y) => y <= lastListedYear);
