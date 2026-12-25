// トップの大きいニュース1本の選び方（2026-12-25 ケニーさん「前の日一番PVが多かったやつにしようか」）
// 1. サイトに出して14日以内の記事のうち、昨日いちばん読まれたもの（functions/api/news-pv.js の集計）
// 2. 同じ回数で並んだら、ニュースの点数（sns の合計。NEWS_GUIDE.md 5-5）が高いもの → 新しいもの
// 3. 昨日だれも読んでいない・集計が読めないときは、7日以内の記事から点数 → 新しさで選ぶ
import type { NewsItem } from './news';

export const shownOn = (n: NewsItem) => (n.publishedAt ?? n.date).slice(0, 10);
const score = (n: NewsItem) => (n.sns ?? []).reduce((a, b) => a + b, 0);
const byNew = (a: NewsItem, b: NewsItem) => shownOn(b).localeCompare(shownOn(a)) || b.date.localeCompare(a.date);
const byScore = (a: NewsItem, b: NewsItem) => score(b) - score(a) || byNew(a, b);

export function pickLead(items: NewsItem[], tiers: string[][], today: string): NewsItem | undefined {
  const within = (days: number) => items.filter((n) => Date.parse(today) - Date.parse(shownOn(n)) <= days * 86400000);
  const recent = within(14);
  for (const tier of tiers) {
    const hit = recent.filter((n) => tier.includes(n.slug)).sort(byScore)[0];
    if (hit) return hit;
  }
  return within(7).sort(byScore)[0] ?? [...items].sort(byNew)[0];
}

/** 大きい1本と、その下に並べる新しい順の6本 */
export function homeNewsOf(items: NewsItem[], tiers: string[][], today: string) {
  const lead = pickLead(items, tiers, today);
  return { lead, rest: items.filter((n) => n !== lead).sort(byNew).slice(0, 6) };
}
