// 制作会社ページ（/studio/<名前>/）：Wikidata のアニメ制作会社（P272）から自動で作る
import { catalog, availability, type CatalogWork } from './catalog';
import { franchiseOfAnime, workHref, indexableParent, isUpcoming, animeOf, type Franchise } from './franchise';

export type StudioWork = { w: CatalogWork; f: Franchise | undefined };
export type Studio = { name: string; slug: string; works: StudioWork[]; indexableCount: number };

/** URLに使う名前（空白はハイフン、/ は取る） */
export const studioSlug = (name: string) => name.trim().replace(/\s+/g, '-').replace(/[\/?#%]/g, '');

// Wikidata の「制作会社」には出版社・テレビ局・広告会社・メーカーも入っているので、アニメ制作スタジオ以外は除く
const NOT_STUDIO = new Set([
  'テレビ朝日', 'テレビ東京', '東宝', 'NHK放送センター', '小学館', 'アニプレックス', 'フジテレビジョン', '日本テレビ動画',
  '読売広告社', '読売テレビ放送', '電通', '小学館集英社プロダクション', 'MBS', 'ポニーキャニオン', 'NBCユニバーサル・エンターテイメントジャパン',
  '松竹', '角川書店', '大沢事務所', 'ニトロプラス', '小学館ミュージック&デジタル エンタテイメント', 'スクウェア・エニックス', '講談社',
  '日本テレビ放送網', '日本アドシステムズ', 'バンダイ', 'TBSテレビ', 'フジテレビ・エンタプライズ', 'NHKエンタープライズ', 'イマジカインフォス',
  '朝日放送テレビ', '日本放送協会', '集英社', 'セガ', 'ADKホールディングス', 'キッズステーション', '任天堂', 'ツインエンジン', 'Pink Pineapple', 'TOHO animation',
]);

const map = new Map<string, Studio>();
for (const w of catalog) {
  for (const name of w.studios ?? []) {
    if (NOT_STUDIO.has(name)) continue;
    const slug = studioSlug(name);
    if (!slug) continue;
    const s = map.get(slug) ?? (map.set(slug, { name, slug, works: [], indexableCount: 0 }), map.get(slug)!);
    s.works.push({ w, f: franchiseOfAnime.get(w.id) });
  }
}
for (const s of map.values()) {
  s.works.sort((a, b) => (b.w.start ?? '').localeCompare(a.w.start ?? ''));
  s.indexableCount = new Set(s.works.filter((x) => x.f && indexableParent(x.f)).map((x) => x.f!.key)).size;
}
/** ページを作る制作会社（3作品以上） */
export const studios = [...map.values()].filter((s) => s.works.length >= 3).sort((a, b) => b.works.length - a.works.length);
/** 検索エンジンに出す制作会社：情報のそろった（indexしている）作品が3つ以上 */
export const indexableStudio = (s: Studio) => s.indexableCount >= 3;
export const studioOf = (name: string) => map.get(studioSlug(name)) ?? null;
export const studioHref = (name: string) => {
  const s = studioOf(name);
  return s && s.works.length >= 3 ? `/studio/${s.slug}/` : null;
};
/** 放送予定（未来）と、最近始まった作品（4か月以内） */
export const recentCutoff = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000 - 120 * 86400 * 1000);
  return d.toISOString().slice(0, 10);
};
export const isVodChecked = (w: CatalogWork) => !!availability[w.id];
export { isUpcoming };

// ---- 制作会社から次の作品を見つける（2026-12-19 追加） ----
import { popularityOf, genresOf, recentViewsOf } from './extras';
import { vodGroupsOf, startLabel } from './franchise';
import { vodInfo, vodOrder } from './anime';
import introData from '../data/studio-intros.json';

export type StudioIntro = { text: string; sources: { name: string; url: string }[]; checkedAt: string };
const intros = (introData as { studios: Record<string, StudioIntro> }).studios;
export const studioIntroOf = (s: Studio): StudioIntro | null => intros[s.slug] ?? null;

/** 制作会社の作品を「シリーズ（親ページ）」単位にまとめて人気順に */
export type StudioPick = { f: Franchise; href: string; year: string | null; vod: string[]; upcoming: boolean };
const picksCache = new Map<string, StudioPick[]>();
export const studioPicks = (s: Studio): StudioPick[] => {
  const hit = picksCache.get(s.slug);
  if (hit) return hit;
  const seen = new Map<string, StudioPick>();
  for (const x of s.works) {
    if (!x.f) continue;
    const y = x.w.start ? `${x.w.start.slice(0, 4)}年` : null;
    const old = seen.get(x.f.key);
    if (old) { if (y && (!old.year || y < old.year)) old.year = y; if (!isUpcoming(x.w)) old.upcoming = false; continue; }
    seen.set(x.f.key, { f: x.f, href: workHref(x.f), year: y, vod: vodsOf(x.f), upcoming: isUpcoming(x.w) });
  }
  // 並び順：情報のそろったページ → 日本で今よく見られている → 知名度
  const score = (f: Franchise) => recentViewsOf(f) + popularityOf(f) / 10;
  const list = [...seen.values()].sort((a, b) =>
    Number(indexableParent(b.f)) - Number(indexableParent(a.f)) || score(b.f) - score(a.f));
  picksCache.set(s.slug, list);
  return list;
};
/** 見放題で見られる配信サービス（どれか1作品でも） */
export const vodsOf = (f: Franchise) => {
  const groups = vodGroupsOf(f);
  return vodOrder.filter((k) => groups.some((g) => g[k]?.includes('見放題')));
};
export const vodLabel = (keys: string[]) =>
  keys.length ? `見放題 ${keys.slice(0, 1).map((k) => vodInfo[k].name).join('')}${keys.length > 1 ? 'ほか' : ''}` : null;

/** この制作会社の作品がいちばん見れるサブスク（見放題のシリーズ数） */
export const studioVodRank = (s: Studio) => {
  const picks = studioPicks(s);
  return vodOrder
    .map((k) => ({ k, name: vodInfo[k].name, url: vodInfo[k].url, trial: !!vodInfo[k].trial, n: picks.filter((p) => p.vod.includes(k)).length }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || Number(b.trial) - Number(a.trial));
};

/** 作品ページ用：この作品の制作会社ごとの「ほかの作品」 */
export const sameStudioOf = (f: Franchise, n = 6) => {
  const names = [...new Set(animeOf(f).flatMap((w) => w.studios ?? []))];
  return names
    .map((name) => studioOf(name))
    .filter((s): s is Studio => !!s && s.works.length >= 3)
    .map((s) => ({ s, picks: studioPicks(s).filter((p) => p.f.key !== f.key).slice(0, n), total: studioPicks(s).length }))
    .filter((x, i) => x.picks.length >= (i === 0 ? 1 : 3))
    .slice(0, 2);
};

/** ジャンルの傾向が近い制作会社（作品のジャンル構成の近さ） */
const genreVec = new Map<string, Map<string, number>>();
const vecOf = (s: Studio) => {
  let v = genreVec.get(s.slug);
  if (!v) {
    v = new Map();
    for (const p of studioPicks(s)) for (const g of genresOf(p.f)) v.set(g, (v.get(g) ?? 0) + 1);
    genreVec.set(s.slug, v);
  }
  return v;
};
const cos = (a: Map<string, number>, b: Map<string, number>) => {
  let dot = 0, na = 0, nb = 0;
  for (const [k, x] of a) { na += x * x; dot += x * (b.get(k) ?? 0); }
  for (const x of b.values()) nb += x * x;
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
};
export const relatedStudios = (s: Studio, n = 6) => {
  const v = vecOf(s);
  return studios
    .filter((o) => o.slug !== s.slug && indexableStudio(o))
    .map((o) => ({ o, score: cos(v, vecOf(o)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.o);
};
/** 一覧ページ用：情報のそろった作品の人気の合計 */
export const studioScore = (s: Studio) => studioPicks(s).slice(0, 10).reduce((sum, p) => sum + recentViewsOf(p.f) + popularityOf(p.f) / 10, 0);
export { startLabel };
