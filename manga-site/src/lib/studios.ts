// 制作会社ページ（/studio/<名前>/）：Wikidata のアニメ制作会社（P272）から自動で作る
import { catalog, availability, type CatalogWork } from './catalog';
import indexRules from '../data/index-rules.json';
import { franchises, franchiseOfAnime, workHref, indexableParent, indexableAnime, isUpcoming, animeOf, introOf, type Franchise } from './franchise';
import { officialOf } from './official';

export type StudioWork = { w: CatalogWork; f: Franchise | undefined };
export type Studio = { name: string; slug: string; works: StudioWork[]; readyCount: number; indexableCount: number };

/** URLに使う名前（空白はハイフン、/ は取る） */
export const studioSlug = (name: string) => name.trim().replace(/\s+/g, '-').replace(/[\/?#%]/g, '');

// Wikidata の「制作会社」には出版社・テレビ局・広告会社・メーカーも入っているので、アニメ制作スタジオ以外は除く
const NOT_STUDIO = new Set([
  'テレビ朝日', 'テレビ東京', '東宝', 'NHK放送センター', '小学館', 'アニプレックス', 'フジテレビジョン', '日本テレビ動画',
  '読売広告社', '読売テレビ放送', '電通', '小学館集英社プロダクション', 'MBS', 'ポニーキャニオン', 'NBCユニバーサル・エンターテイメントジャパン',
  '松竹', '角川書店', '大沢事務所', 'ニトロプラス', '小学館ミュージック&デジタル エンタテイメント', 'スクウェア・エニックス', '講談社',
  '日本テレビ放送網', '日本アドシステムズ', 'バンダイ', 'TBSテレビ', 'フジテレビ・エンタプライズ', 'NHKエンタープライズ', 'イマジカインフォス',
  '朝日放送テレビ', '日本放送協会', '集英社', 'セガ', 'ADKホールディングス', 'キッズステーション', '任天堂', 'ツインエンジン', 'Pink Pineapple', 'TOHO animation',
  '株式会社サムザップ', '芳文社', '双葉社', 'クリーチャーズ', 'ゲームフリーク', 'カプコン', 'テレビ東京メディアネット', 'ジェイアール東日本企画', 'ディー・エヌ・エー', '英国映画協会', 'スクウェア', 'ギャガ', '毎日放送',
]);

// 公式の表記（英字が多い）と Wikidata の表記（カタカナが多い）が違う会社の読みかえ
const ALIAS: Record<string, string> = {
  'WIT STUDIO': 'ウィットスタジオ', 'Cypic': 'サイピク', 'ufotable': 'ユーフォーテーブル', 'TRIGGER': 'トリガー',
  'P.A.WORKS': 'ピーエーワークス', 'Studio Bind': 'スタジオバインド', 'David Production': 'デイヴィッドプロダクション', 'davidproduction': 'デイヴィッドプロダクション',
  '8bit': 'エイトビット', 'J.C.STAFF': 'ジェー・シー・スタッフ', 'OLM': 'オー・エル・エム', 'Kinema Citrus': 'キネマシトラス', 'LIDENFILMS': 'ライデンフィルム',
  'ライデンフィルム京都スタジオ': 'ライデンフィルム', 'TMS': 'トムス・エンタテインメント', 'ぴえろ': 'スタジオぴえろ', 'Pierrot': 'スタジオぴえろ', 'Madhouse': 'マッドハウス',
  'Kyoto Animation': '京都アニメーション', '京アニ': '京都アニメーション', 'SHAFT': 'シャフト', 'Toei Animation': '東映アニメーション', 'BONES': 'ボンズ',
  'Science SARU': 'サイエンスSARU', 'Doga Kobo': '動画工房', 'Studio Deen': 'スタジオディーン', 'Satelight': 'サテライト', 'khara': 'カラー',
  'CoMix Wave Films': 'コミックス・ウェーブ・フィルム', 'Studio Ghibli': 'スタジオジブリ', 'Shin-Ei Animation': 'シンエイ動画', 'Polygon Pictures': 'ポリゴン・ピクチュアズ',
  'Bibury Animation Studios': 'バイブリーアニメーションスタジオ', 'GoHands': 'GoHands', 'Studio Kai': 'スタジオKAI', 'Telecom Animation Film': 'テレコム・アニメーションフィルム',
  '東映動画': '東映アニメーション', '日本サンライズ': 'サンライズ', 'BN Pictures': 'バンダイナムコピクチャーズ', '東京ムービー新社': 'トムス・エンタテインメント', '東京ムービー': 'トムス・エンタテインメント',
  'studioぴえろ': 'スタジオぴえろ', 'C-Station': 'シーステイション', 'GONZO': 'ゴンゾ', 'XEBEC': 'ジーベック', 'ラルケ': 'Lerche', 'スタジオカラー': 'カラー', 'TROYCA': 'トロイカ',
};
const norm = (x: string) => x.normalize('NFKC').toLowerCase().replace(/[\s.\-・_]/g, '');
const aliasNorm = new Map(Object.entries(ALIAS).map(([k, v]) => [norm(k), v]));

const map = new Map<string, Studio>();
const byNorm = new Map<string, Studio>();
const lookup = (name: string): Studio | null =>
  map.get(studioSlug(name)) ?? byNorm.get(norm(name)) ?? byNorm.get(norm(aliasNorm.get(norm(name)) ?? '')) ?? null;
const addWork = (s: Studio, w: CatalogWork) => {
  if (!s.works.some((x) => x.w.id === w.id)) s.works.push({ w, f: franchiseOfAnime.get(w.id) });
};
const getOrCreate = (name: string): Studio | null => {
  const hit = lookup(name);
  if (hit) return hit;
  const slug = studioSlug(name);
  if (!slug) return null;
  const s: Studio = { name, slug, works: [], readyCount: 0, indexableCount: 0 };
  map.set(slug, s);
  byNorm.set(norm(name), s);
  return s;
};
for (const w of catalog) {
  if (w.manual) continue; // 新作の制作会社は公式の表記（OLM など）なので、下で読みかえてから足す
  for (const name of w.studios ?? []) {
    if (NOT_STUDIO.has(name)) continue;
    const slug = studioSlug(name);
    if (!slug) continue;
    const s = map.get(slug) ?? (map.set(slug, { name, slug, works: [], readyCount: 0, indexableCount: 0 }), map.get(slug)!);
    if (!byNorm.has(norm(name))) byNorm.set(norm(name), s);
    addWork(s, w);
  }
}

// ---- Wikidata に制作会社が無い作品を、公式情報（official.json）と紹介文のスタッフ表で補う（2026-12-22 追加） ----
/** 「WIT STUDIO（1〜3期）／MAPPA（Final）」→ [WIT STUDIO, MAPPA] */
const splitNames = (v: string): string[] =>
  v.replace(/（[^）]*）|\([^)]*\)/g, '').split(/\s*[／/×、,＆]\s*/)
    .flatMap((x) => (lookup(x) || !x.includes('・') || !x.split('・').every((y) => lookup(y)) ? [x] : x.split('・')))
    .map((x) => x.trim()).filter((x) => x && !NOT_STUDIO.has(x));
const STUDIO_ROLE = /^(TV)?(アニメ|アニメーション)?制作(（.*）)?$/;
const officialStudios = (w: CatalogWork) =>
  (officialOf(w)?.staff ?? []).filter((x) => STUDIO_ROLE.test(x.role)).flatMap((x) => splitNames(x.name));
const introStudios = (f: Franchise) =>
  [...new Set((introOf(f)?.sections ?? []).flatMap((x) => x.visuals ?? [])
    .flatMap((v) => (v.kind === 'staff' ? v.rows.filter((r) => STUDIO_ROLE.test(r.role)).flatMap((r) => splitNames(r.name)) : [])))];
{
  const known = new Set([...map.values()].flatMap((s) => s.works.map((x) => x.w.id)));
  const fill = (w: CatalogWork, names: string[]) => {
    if (known.has(w.id) || !names.length) return;
    for (const n of names) { const s = getOrCreate(n); if (s) addWork(s, w); }
    known.add(w.id);
  };
  for (const w of catalog) fill(w, [...officialStudios(w), ...(w.manual ? (w.studios ?? []).flatMap(splitNames) : [])]);
  // 紹介文の「制作」はシリーズ全体の表で、どの作品の会社かはわからない。取り違え（1979年のTV版に2025年の映画の会社など）を防ぐため、
  // 会社が1社で、シリーズのどの作品にも会社が無く、TVアニメが1つだけ（無ければ全部で1作品）のときだけ使う
  for (const f of franchises) {
    const names = introStudios(f);
    const ws = animeOf(f);
    if (names.length !== 1 || ws.some((w) => known.has(w.id))) continue;
    const tv = ws.filter((w) => w.type === 'TVアニメ');
    const first = tv.length === 1 ? tv[0] : ws.length === 1 ? ws[0] : null;
    if (first) fill(first, names);
  }
}
const namesByWork = new Map<string, string[]>();
for (const s of map.values()) for (const x of s.works) namesByWork.set(x.w.id, [...(namesByWork.get(x.w.id) ?? []), s.name]);

for (const s of map.values()) {
  s.works.sort((a, b) => (b.w.start ?? '').localeCompare(a.w.start ?? ''));
  s.readyCount = new Set(s.works.filter((x) => x.f && indexableParent(x.f)).map((x) => x.f!.key)).size;
  s.indexableCount = new Set(s.works.filter((x) => x.f && indexableAnime(x.f)).map((x) => x.f!.key)).size;
}
/** ページを作る制作会社（3作品以上） */
export const studios = [...map.values()].filter((s) => s.works.length >= 3).sort((a, b) => b.works.length - a.works.length);
/** サイトの中の一覧に出す制作会社：情報のそろった作品が3つ以上 */
export const listedStudio = (s: Studio) => s.readyCount >= 3;
/** 検索エンジンに出す制作会社：検索に出している作品が studioMin 以上（src/data/index-rules.json） */
export const indexableStudio = (s: Studio) => listedStudio(s) && (!indexRules.on || s.indexableCount >= indexRules.studioMin);
export const studioOf = (name: string) => lookup(name);
/** 制作会社名（公式の表記・Wikidataの表記どちらでも）→ 制作会社ページ（無ければ null） */
export const findStudio = (name: string): Studio | null => {
  const s = lookup(name);
  return s && s.works.length >= 3 ? s : null;
};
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
import { pvOfFranchise } from './pv';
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

/**
 * 作品（シリーズ）の主な制作会社。最大2社。
 * TVアニメを重く数え、いちばん多く作った会社を先頭に。2社目は1社目の半分以上かかわっているときだけ
 * （例：ワンピース＝東映アニメーションだけ／進撃の巨人＝ウィットスタジオとMAPPA）。
 */
const mainCache = new Map<string, string[]>();
export const mainStudioNamesOf = (f: Franchise): string[] => {
  const hit = mainCache.get(f.key);
  if (hit) return hit;
  const score = new Map<string, number>();
  const add = (name: string, n: number) => score.set(name, (score.get(name) ?? 0) + n);
  for (const w of animeOf(f)) {
    const pt = w.type === 'TVアニメ' ? 3 + Math.min(w.episodes ?? 0, 100) / 50 : w.type === 'アニメ映画' ? 1 : 0.5;
    for (const name of namesByWork.get(w.id) ?? []) add(name, pt);
  }
  // 紹介文を書くときに確認した制作会社は、確かさが高いので上乗せする
  for (const n of introStudios(f)) add(lookup(n)?.name ?? n, 3);
  const list = [...score.entries()].sort((a, b) => b[1] - a[1]);
  const names = list.filter(([, v]) => v >= list[0][1] / 2).slice(0, 2).map(([n]) => n);
  mainCache.set(f.key, names);
  return names;
};

/** 作品ページ用：この作品の主な制作会社ごとの「ほかの作品」 */
export const sameStudioOf = (f: Franchise, n = 6) =>
  mainStudioNamesOf(f)
    .map((name) => findStudio(name))
    .filter((s): s is Studio => !!s)
    .map((s) => {
      const all = studioPicks(s);
      // 公式PVのある作品を先に（サムネイルが並ぶほうが選びやすい）。それ以外は人気順のまま
      // その会社が主な制作会社の作品だけ（ワンピースのリメイクだけを作る会社の欄に、ワンピース全体が出ないように）
      const picks = all.filter((p) => p.f.key !== f.key && mainStudioNamesOf(p.f).includes(s.name)).slice(0, n * 2)
        .map((p, i) => ({ p, i, pv: pvOfFranchise(p.f) ? 0 : 1 })).sort((a, b) => a.pv - b.pv || a.i - b.i).slice(0, n).map((x) => x.p);
      return { s, picks, total: all.length };
    })
    .filter((x) => x.picks.length > 0);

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
    .filter((o) => o.slug !== s.slug && listedStudio(o))
    .map((o) => ({ o, score: cos(v, vecOf(o)) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.o);
};
/** 一覧ページ用：情報のそろった作品の人気の合計 */
export const studioScore = (s: Studio) => studioPicks(s).slice(0, 10).reduce((sum, p) => sum + recentViewsOf(p.f) + popularityOf(p.f) / 10, 0);
export { startLabel };
