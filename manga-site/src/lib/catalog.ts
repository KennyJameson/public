import animeData from '../data/catalog/anime.json';
import mangaData from '../data/catalog/manga.json';
import availData from '../data/availability.json';

export type CatalogWork = {
  id: string;
  slug: string;
  title: string;
  kana: string | null;
  type: string;
  start: string | null;
  episodes: number | null;
  officialSite: string | null;
  basedOn: { id: string; title: string }[];
  studios: string[];
};
export type Availability = {
  checkedAt: string;
  services: Record<string, string>; // vod.json のキー → 「見放題」など
  sources: { name: string; url: string }[];
  note?: string;
};
export type MangaInfo = {
  title: string;
  checkedAt: string;
  count: number;
  latest: { title: string; author: string; publisher: string; salesDate: string; price: number; image: string; url: string } | null;
};

export const catalog = (animeData as { works: CatalogWork[] }).works;
export const catalogFetchedAt = (animeData as { fetchedAt: string | null }).fetchedAt;
export const availability = (availData as { works: Record<string, Availability> }).works;
export const manga = (mangaData as { items: Record<string, MangaInfo> }).items;

/** 公式で配信状況を確認した作品だけ検索エンジンに出す（薄いページ対策） */
export const isIndexable = (w: CatalogWork) => !!availability[w.id];

/** 「独占」を含む配信がある作品 */
export const exclusiveService = (w: CatalogWork) =>
  Object.entries(availability[w.id]?.services ?? {}).find(([, v]) => v.includes('独占'))?.[0] ?? null;

export const yearOf = (w: CatalogWork) => (w.start ? Number(w.start.slice(0, 4)) : null);
export const years = [...new Set(catalog.map(yearOf).filter((y): y is number => !!y))].sort((a, b) => b - a);
