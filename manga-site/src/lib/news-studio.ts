// ニュースと制作会社ページをつなぐ（2026-12-20 追加）
// - ニュース記事の下に「この作品を作った制作会社」と、その会社のほかの作品
// - 制作会社ページに「この会社の作品のニュース」
// 制作会社の決め方：
//   1) news の studios（公式発表の制作会社。定期実行が NEWS_GUIDE.md に沿って入れる）
//   2) 無ければ facts の「アニメーション制作」などの行
//   3) それでも制作会社ページが無ければ、その作品のTVアニメ等の制作会社（「TVアニメの制作会社」と書き分ける）
import { newsItems, type NewsItem } from './news';
import { studioOf, studioPicks, studioIntroOf, findStudio, mainStudioNamesOf, type Studio } from './studios';
import { franchises, type Franchise } from './franchise';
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

const franchiseOf = (n: NewsItem): Franchise | null => (n.franchise ? franchises.find((x) => x.slug === n.franchise) ?? null : null);

const cache = new Map<string, NewsStudio[]>();
/** この記事の制作会社（制作会社ページがあるものだけ、最大2社） */
export const studiosOfNews = (n: NewsItem): NewsStudio[] => {
  const hit = cache.get(n.slug);
  if (hit) return hit;
  let list: NewsStudio[] = studioNamesInNews(n).map(findStudio).filter(hasPage).map((s) => ({ s, basis: 'news' as const }));
  const f = franchiseOf(n);
  if (!list.length && f) {
    // 記事に制作会社が無い/ページが無い → その作品の主な制作会社（1社だけ。リメイク等の別会社に引っぱられないように）
    const best = mainStudioNamesOf(f).map(studioOf).find(hasPage);
    list = best ? [{ s: best, basis: 'series' as const }] : [];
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
