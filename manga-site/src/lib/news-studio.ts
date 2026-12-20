// ニュースと制作会社ページをつなぐ（2026-12-20 追加）
// - ニュース記事の下に「この作品を作った制作会社」と、その会社のほかの作品
// - 制作会社ページに「この会社の作品のニュース」
// 制作会社の決め方：
//   1) news の studios（公式発表の制作会社。定期実行が NEWS_GUIDE.md に沿って入れる）
//   2) 無ければ facts の「アニメーション制作」などの行
//   3) それでも制作会社ページが無ければ、その作品のTVアニメ等の制作会社（「TVアニメの制作会社」と書き分ける）
import { newsItems, type NewsItem } from './news';
import { studios, studioOf, studioPicks, studioIntroOf, type Studio } from './studios';
import { franchises, animeOf, type Franchise } from './franchise';
import { pvOfFranchise } from './pv';

export type NewsStudio = { s: Studio; basis: 'news' | 'series' };

const NA = /まだ|未発表|未定|不明/;
/** 記事に書かれた制作会社名（studios → facts の順） */
export const studioNamesInNews = (n: NewsItem): string[] => {
  if (n.studios?.length) return n.studios;
  const rows = (n.facts ?? []).filter(([k, v]) => /制作/.test(k) && !/製作委員会/.test(k) && !NA.test(v));
  return rows.flatMap(([, v]) => v.split(/\s*[×、,／/＆&]\s*/)).map((x) => x.trim()).filter(Boolean);
};
const hasPage = (s: Studio | null): s is Studio => !!s && s.works.length >= 3;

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
};
const norm = (x: string) => x.toLowerCase().replace(/[\s.\-・_]/g, '');
const byNorm = new Map(studios.map((s) => [norm(s.name), s]));
const aliasNorm = new Map(Object.entries(ALIAS).map(([k, v]) => [norm(k), v]));
/** 記事の制作会社名 → 制作会社ページ（無ければ null） */
export const findStudio = (name: string): Studio | null => {
  const a = studioOf(name);
  if (hasPage(a)) return a;
  const k = norm(name);
  const b = byNorm.get(k) ?? byNorm.get(norm(aliasNorm.get(k) ?? ''));
  return hasPage(b ?? null) ? b! : null;
};
const franchiseOf = (n: NewsItem): Franchise | null => (n.franchise ? franchises.find((x) => x.slug === n.franchise) ?? null : null);

const cache = new Map<string, NewsStudio[]>();
/** この記事の制作会社（制作会社ページがあるものだけ、最大2社） */
export const studiosOfNews = (n: NewsItem): NewsStudio[] => {
  const hit = cache.get(n.slug);
  if (hit) return hit;
  let list: NewsStudio[] = studioNamesInNews(n).map(findStudio).filter(hasPage).map((s) => ({ s, basis: 'news' as const }));
  const f = franchiseOf(n);
  if (!list.length && f) {
    // 記事に制作会社が無い/ページが無い → その作品のアニメをいちばん多く作った制作会社（1社だけ。リメイク等の別会社に引っぱられないように）
    const count = new Map<string, number>();
    for (const w of animeOf(f)) for (const name of new Set(w.studios ?? [])) count.set(name, (count.get(name) ?? 0) + 1);
    const best = [...count.entries()].map(([name, c]) => ({ s: studioOf(name), c })).filter((x) => hasPage(x.s)).sort((a, b) => b.c - a.c)[0];
    list = best ? [{ s: best.s!, basis: 'series' as const }] : [];
  }
  list = list.filter((x, i, a) => a.findIndex((y) => y.s.slug === x.s.slug) === i).slice(0, 2);
  cache.set(n.slug, list);
  return list;
};

/** 制作会社ページ用：この会社の作品のニュース（新しい順） */
export const newsOfStudio = (s: Studio, n = 3): NewsItem[] =>
  newsItems.filter((x) => studiosOfNews(x).some((y) => y.s.slug === s.slug)).slice(0, n);

/** 記事の下の箱：会社のほかの作品（この作品を除く）とほかのニュース */
export const newsStudioBox = (n: NewsItem, max = 6) => {
  const f = franchiseOf(n);
  return studiosOfNews(n).map(({ s, basis }) => ({
    s,
    basis,
    intro: studioIntroOf(s),
    // 公式PVのある作品を先に（サムネが並ぶほうがタップされやすい）。それ以外は人気順のまま
    picks: studioPicks(s).filter((p) => !f || p.f.key !== f.key).slice(0, max * 2)
      .map((p, i) => ({ p, i, pv: pvOfFranchise(p.f) ? 0 : 1 })).sort((a, b) => a.pv - b.pv || a.i - b.i).slice(0, max).map((x) => x.p),
    total: studioPicks(s).length,
    otherNews: newsOfStudio(s, 4).filter((x) => x.slug !== n.slug).slice(0, 3),
  })).filter((x) => x.picks.length > 0);
};

/** 制作会社一覧用：最近ニュースのあった制作会社（新しい順） */
export const studiosWithNews = (days = 60): Studio[] => {
  const seen = new Map<string, Studio>();
  const cutoff = new Date(Date.now() + 9 * 3600 * 1000 - days * 86400000).toISOString().slice(0, 10);
  for (const x of newsItems) {
    if (x.date < cutoff) continue;
    for (const { s } of studiosOfNews(x)) if (!seen.has(s.slug)) seen.set(s.slug, s);
  }
  return [...seen.values()];
};
