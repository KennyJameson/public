import franchiseData from '../data/catalog/franchises.json';
import { catalog, availability, manga, type CatalogWork, type MangaInfo } from './catalog';
import { vodInfo } from './anime';
import jk from '../data/jujutsu-kaisen.json';
import jkOffers from '../data/jujutsu-kaisen.offers.json';
import jkVols from '../data/jujutsu-kaisen.volumes.json';
import jkAnime from '../data/jujutsu-kaisen.anime.json';

export type Franchise = {
  key: string;
  slug: string;
  title: string;
  en: string | null;
  originals: { id: string; title: string }[];
  anime: string[];
};

const byId = new Map(catalog.map((w) => [w.id, w]));
export const franchises = ((franchiseData as { groups: Franchise[] }).groups ?? []).filter((f) =>
  f.anime.some((id) => byId.has(id)),
);

/** 手作業でくわしく作った作品（巻ごとの対応表など） */
export const richData: Record<string, { work: any; offers: any[]; volumes: any[]; anime: any }> = {
  [jk.slug]: { work: jk, offers: jkOffers as any[], volumes: jkVols as any[], anime: jkAnime },
};
export const richOf = (f: Franchise) => richData[f.slug]?.work ?? null;

export const animeOf = (f: Franchise) => f.anime.map((id) => byId.get(id)).filter((w): w is CatalogWork => !!w);
export const kanaOf = (f: Franchise) => richOf(f)?.titleKana ?? animeOf(f).find((w) => w.kana)?.kana ?? null;

/** 原作漫画の最新刊情報（楽天ブックス）。最初に見つかったもの */
export const mangaOf = (f: Franchise): (MangaInfo & { id: string }) | null => {
  for (const o of f.originals) {
    const m = manga[o.id];
    if (m?.latest) return { ...m, id: o.id };
  }
  return null;
};

/** 漫画ページを作るか（データが無いのに作ると中身の薄いページになる） */
export const hasMangaPage = (f: Franchise) => !!richOf(f) || !!mangaOf(f);

/** 最新刊の巻数（「呪術廻戦 30」→ 30） */
export const latestVolumeNo = (f: Franchise): number | null => {
  const rich = richOf(f);
  if (rich) return rich.totalVolumes;
  const t = mangaOf(f)?.latest?.title ?? '';
  const m = t.normalize('NFKC').match(/(\d{1,3})\s*(巻)?\s*(\(|（|$)/);
  return m ? Number(m[1]) : null;
};

/** 配信状況を公式で確認済みのアニメがあるか */
export const verifiedAnime = (f: Franchise) => animeOf(f).filter((w) => availability[w.id]);
/** 確認済みの配信先に無料体験のあるサービスがあるか */
export const hasTrial = (f: Franchise) =>
  verifiedAnime(f).some((w) => Object.keys(availability[w.id].services).some((k) => vodInfo[k]?.trial));

/** 検索エンジンに出すか（確認済みの情報があるページだけ） */
export const indexableParent = (f: Franchise) => !!richOf(f) || verifiedAnime(f).length > 0;
export const indexableAnime = (f: Franchise) => !!richOf(f) || verifiedAnime(f).length > 0;
export const indexableManga = (f: Franchise) => !!richOf(f);

export const franchiseOfAnime = new Map<string, Franchise>();
for (const f of franchises) for (const id of f.anime) franchiseOfAnime.set(id, f);

export const ym = (d: Date = new Date()) => {
  const j = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${j.getUTCFullYear()}年${j.getUTCMonth() + 1}月`;
};

export const startLabel = (w: CatalogWork) =>
  w.start ? `${Number(w.start.slice(0, 4))}年${Number(w.start.slice(5, 7))}月` : '時期不明';
