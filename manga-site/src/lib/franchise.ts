import franchiseData from '../data/catalog/franchises.json';
import mangaWorksData from '../data/catalog/manga-works.json';
import { intros, type Intro } from './intros';
import latestVolumesData from '../data/latest-volumes.json';
import pageviewsData from '../data/catalog/pageviews.json';
import { catalog, availability, manga, type CatalogWork, type MangaInfo } from './catalog';
import { vodInfo } from './anime';
import { officialOf } from './official';
import indexFreeze from '../data/index-freeze.json';
import indexRules from '../data/index-rules.json';
import jk from '../data/jujutsu-kaisen.json';
import jkOffers from '../data/jujutsu-kaisen.offers.json';
import jkVols from '../data/jujutsu-kaisen.volumes.json';
import jkAnime from '../data/jujutsu-kaisen.anime.json';
const latestWorks = (latestVolumesData as { works: Record<string, unknown> }).works;

export type Franchise = {
  key: string;
  slug: string;
  title: string;
  en: string | null;
  originals: { id: string; title: string }[];
  anime: string[];
  /** アニメ化されていない漫画（親ページだけ作る） */
  mangaOnly?: boolean;
};

/** アニメ化されていない漫画の情報（Wikidata） */
export type MangaWork = {
  id: string;
  title: string;
  en: string | null;
  kana: string | null;
  authors: string[];
  publishers: string[];
  magazines: string[];
  genres: string[];
  start: string | null;
  end: string | null;
  links: number;
};
const mangaWorkById = new Map(((mangaWorksData as { works: MangaWork[] }).works ?? []).map((m) => [m.id, m]));
export const mangaWorkOf = (f: Franchise) => (f.mangaOnly ? mangaWorkById.get(f.key) ?? null : null);

const byId = new Map(catalog.map((w) => [w.id, w]));
export const franchises = ((franchiseData as { groups: Franchise[] }).groups ?? []).filter((f) =>
  f.mangaOnly ? mangaWorkById.has(f.key) : f.anime.some((id) => byId.has(id)),
);
/** アニメのある作品（/<slug>/anime/ を作る） */
export const animeFranchises = franchises.filter((f) => !f.mangaOnly);

/** 手作業でくわしく作った作品（巻ごとの対応表など） */
export const richData: Record<string, { work: any; offers: any[]; volumes: any[]; anime: any }> = {
  [jk.slug]: { work: jk, offers: jkOffers as any[], volumes: jkVols as any[], anime: jkAnime },
};
export const richOf = (f: Franchise) => richData[f.slug]?.work ?? null;

/** 紹介文（オリジナル文章、定期実行で追加） */
export type { Intro };
export const introOf = (f: Franchise): Intro | null => intros[f.key] ?? null;

export const animeOf = (f: Franchise) => f.anime.map((id) => byId.get(id)).filter((w): w is CatalogWork => !!w);
export const kanaOf = (f: Franchise) =>
  richOf(f)?.titleKana ?? animeOf(f).find((w) => w.kana)?.kana ?? mangaWorkOf(f)?.kana ?? null;

/** 原作漫画の最新刊情報（楽天ブックス）。最初に見つかったもの */
export const mangaOf = (f: Franchise): (MangaInfo & { id: string }) | null => {
  for (const o of f.originals) {
    const m = manga[o.id];
    if (m?.latest) return { ...m, id: o.id };
  }
  return null;
};

/** 漫画ページを作るか（データが無いのに作ると中身の薄いページになる） */
// 漫画だけの作品は親ページに漫画の情報を載せるので、/manga/ は作らない（ファイル数の節約）
export const hasMangaPage = (f: Franchise) => !f.mangaOnly && (!!richOf(f) || !!mangaOf(f));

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

/** 配信状況（期・作品ごと）。手作り作品は期ごと、それ以外は確認済みの作品ごと */
export const vodGroupsOf = (f: Franchise): Record<string, string | undefined>[] => {
  const rich = richData[f.slug];
  return rich
    ? rich.anime.seasons.map((s: any) => s.availability)
    : verifiedAnime(f).filter((w) => !availability[w.id].none).map((w) => availability[w.id].services);
};
/** 主な配信サービスを確認したが、どの作品も配信が見つからなかった（いつ確認したか）。確認済みの配信がある作品は null */
export const noVodCheckedAt = (f: Franchise): string | null => {
  if (richData[f.slug] || vodGroupsOf(f).length) return null;
  const ws = verifiedAnime(f).filter((w) => availability[w.id].none);
  return ws.length ? ws.map((w) => availability[w.id].checkedAt).sort().pop()! : null;
};
/** 結論：すべての作品（期）を見放題で配信していて、無料体験があるサービス（上から2つ） */
export const bestVodOf = (f: Franchise, order: string[]) => {
  const groups = vodGroupsOf(f);
  return groups.length
    ? order.filter((k) => vodInfo[k]?.trial && groups.every((g) => g[k]?.includes('見放題'))).slice(0, 2)
    : [];
};

/** 検索エンジンに出すか（確認済みの情報があるページだけ） */
// 漫画だけの作品は、楽天で最新刊が確認できたら出す。最新刊ページ（公式で確認済み）がある作品も出す
// 紹介文だけの作品は、日本語版Wikipediaの月間閲覧数が過去2年でいちばん多い月でも3,000回未満なら出さない（需要が小さく中身も薄いため）
// 閲覧数のデータが無い・6か月分そろっていない作品は判断できないので、今までどおり出す
const LOW_DEMAND_PEAK = 3000;
const pvItems = ((pageviewsData as any).items ?? {}) as Record<string, { months: [string, number][] }>;
export const isLowDemand = (f: Franchise) => {
  const m = pvItems[f.key]?.months ?? [];
  return m.length >= 6 && Math.max(...m.map((x) => x[1])) < LOW_DEMAND_PEAK;
};
// 似たページを増やさないため、新しい作品のページは検索の対象にしない（2026-12-25決定。設定と戻し方は src/data/index-freeze.json）
// もう検索の対象だった作品・公式情報がある作品・2027年からの作品は、今までどおり下の条件で決める
const publishedWorks = new Set<string>(indexFreeze.works);
const mayIndex = (f: Franchise) =>
  indexFreeze.newWorks || publishedWorks.has(f.key) || !!richOf(f) || !!latestWorks[f.key] ||
  animeOf(f).some((w) => officialOf(w) || (w.start ?? '') >= indexFreeze.newWorksFrom);
export const indexableParent = (f: Franchise) => mayIndex(f) && (
  !!latestWorks[f.key] || !!richOf(f) || verifiedAnime(f).length > 0 || animeOf(f).some((w) => officialOf(w)) ||
  (!!introOf(f) && !isLowDemand(f)) || (!!f.mangaOnly && !!mangaOf(f)));
// 12/19 作品ページの中身（紹介文・人気の推移・受賞歴・感想など）をアニメページへ集めたので、
// 紹介文がある作品もアニメページを検索エンジンに出す（親ページと同じく、需要がとても低い作品は除く）
/** 情報がある程度そろった作品か。サイトの中の並び順や一覧だけに使う（検索に出すかは indexableAnime） */
export const readyAnime = (f: Franchise) => mayIndex(f) && (
  (!f.mangaOnly && !!latestWorks[f.key]) || !!richOf(f) || verifiedAnime(f).length > 0 || animeOf(f).some((w) => officialOf(w)) ||
  (!!introOf(f) && !isLowDemand(f)));
// 2026-12-26〜 検索エンジンに出すのは中身が厚い作品だけ（ケニーさん決定。条件と戻し方は src/data/index-rules.json）
const deepSlugs = new Set(Object.keys(import.meta.glob('../data/deep/*.json')).map((p) => p.split('/').pop()!.replace(/\.json$/, '')));
const isFresh = (f: Franchise) => animeOf(f).some((w) =>
  [w.start, ...(officialOf(w)?.seasons ?? []).map((s: { start?: string }) => s.start)].some((s) => (s ?? '') >= indexRules.freshFrom));
const isThick = (f: Franchise) =>
  !!richOf(f) || !!latestWorks[f.key] || deepSlugs.has(f.slug) || f.key in indexRules.keep ||
  (!!introOf(f)?.sections && verifiedAnime(f).length > 0) || (!!introOf(f) && isFresh(f));
/** 作品のアニメページを検索エンジンに出すか */
export const indexableAnime = (f: Franchise) => readyAnime(f) && (!indexRules.on || isThick(f));
export const indexableManga = (f: Franchise) => !!richOf(f);

export const franchiseOfAnime = new Map<string, Franchise>();
for (const f of franchises) for (const id of f.anime) franchiseOfAnime.set(id, f);

/** 年別アニメ一覧を検索エンジンに出すか：検索に出している作品が yearMin 以上（index-rules.json を切った時は前の決まり） */
export const indexableYearList = (list: CatalogWork[]) => indexRules.on
  ? new Set(list.map((w) => franchiseOfAnime.get(w.id)).filter((f) => f && indexableAnime(f))).size >= indexRules.yearMin
  :   list.some((w) => availability[w.id]) ||
  new Set(list.map((w) => franchiseOfAnime.get(w.id)).filter((f) => f && introOf(f))).size >= 10;

export const ym = (d: Date = new Date()) => {
  const j = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${j.getUTCFullYear()}年${j.getUTCMonth() + 1}月`;
};

const todayStr = () => new Date().toISOString().slice(0, 10);
/** これから放送・公開されるアニメか */
export const isUpcoming = (w: CatalogWork) => !!w.start && w.start > todayStr();
/** 「2027年4月」。1月1日だけの日付は年しかわかっていないことが多いので「2027年」。未来は「（予定）」をつける */
export const startLabel = (w: CatalogWork) => {
  if (!w.start) return '時期不明';
  const y = Number(w.start.slice(0, 4));
  const base = w.start.endsWith('-01-01') ? `${y}年` : `${y}年${Number(w.start.slice(5, 7))}月`;
  return isUpcoming(w) ? `${base}（予定）` : base;
};

/**
 * 中身のある作品か：紹介文・配信先の確認・公式情報・最新刊ページ・くわしい解説のどれかがある（2026-12-31 ケニーさん決定）。
 * 無い作品のページは残すが、来た人が「中身が無い」とがっかりしないよう、サイトの中から入口を作らない。
 * 検索（search-index）・漫画一覧・診断は、ある作品だけを出す。ほかのページのリンクは middleware.ts がまとめて外し、作品名の文字だけ残す。
 * 中身が入ると、次のビルドで自動で入口に戻る。
 */
export const hasContent = (f: Franchise) =>
  !!richOf(f) || !!introOf(f) || verifiedAnime(f).length > 0 || animeOf(f).some((w) => officialOf(w)) ||
  !!latestWorks[f.key] || deepSlugs.has(f.slug) || !!mangaOf(f);
/** 中身の無い作品の slug（リンクを外す相手） */
export const emptySlugs = new Set(franchises.filter((f) => !hasContent(f)).map((f) => f.slug));

/** 漫画の一覧に出す作品（原作が漫画のアニメ作品＋漫画だけの作品）。中身のある作品だけ */
export const mangaFranchises = franchises.filter((f) => (f.mangaOnly || hasMangaPage(f)) && hasContent(f));
/** 作品ページの正式なURL。アニメがある作品は /<slug>/anime/、漫画だけの作品は /<slug>/（12/22 1つに統一。/<slug>/ は /anime/ へ移動するだけ） */
export const workHref = (f: Franchise) => (f.mangaOnly ? `/${f.slug}/` : `/${f.slug}/anime/`);
export const mangaHref = (f: Franchise) => (hasMangaPage(f) ? `/${f.slug}/manga/` : workHref(f));

/** 五十音の行（読みがわからない漢字の作品は「その他」） */
export const kanaRows = [
  { key: 'a', label: 'あ行', chars: 'あいうえおぁぃぅぇぉゔ' },
  { key: 'ka', label: 'か行', chars: 'かきくけこがぎぐげご' },
  { key: 'sa', label: 'さ行', chars: 'さしすせそざじずぜぞ' },
  { key: 'ta', label: 'た行', chars: 'たちつてとだぢづでどっ' },
  { key: 'na', label: 'な行', chars: 'なにぬねの' },
  { key: 'ha', label: 'は行', chars: 'はひふへほばびぶべぼぱぴぷぺぽ' },
  { key: 'ma', label: 'ま行', chars: 'まみむめも' },
  { key: 'ya', label: 'や行', chars: 'やゆよゃゅょ' },
  { key: 'ra', label: 'ら行', chars: 'らりるれろ' },
  { key: 'wa', label: 'わ行', chars: 'わをん' },
  { key: 'en', label: '英数字', chars: '' },
  { key: 'other', label: '漢字ほか', chars: '' },
];
const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
export const readingOf = (f: Franchise) => toHira((kanaOf(f) ?? f.title).normalize('NFKC').replace(/^[\s「『【（(]+/, ''));
export const rowOf = (f: Franchise) => {
  const c = readingOf(f).charAt(0);
  if (/[0-9a-z]/i.test(c)) return 'en';
  return kanaRows.find((r) => r.chars && r.chars.includes(c))?.key ?? 'other';
};
