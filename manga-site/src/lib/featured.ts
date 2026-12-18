// 注目のアニメ：手作りの作品 → 紹介文がある作品 → 配信を確認した作品。それぞれの中は日本での今の人気順（Wikipediaの閲覧数）
// トップページと404ページで使う
import { recentViewsOf } from './extras';
import { franchises, richOf, introOf, verifiedAnime, type Franchise } from './franchise';

const seen = new Set<string>();
const picks: Franchise[] = [];
const push = (f: Franchise | undefined) => { if (f && !f.mangaOnly && !seen.has(f.key)) { seen.add(f.key); picks.push(f); } };
franchises.filter((f) => richOf(f)).forEach(push);
const byViews = (a: Franchise, b: Franchise) => recentViewsOf(b) - recentViewsOf(a);
franchises.filter((f) => introOf(f)).sort(byViews).forEach(push);
franchises.filter((f) => verifiedAnime(f).length > 0).sort(byViews).forEach(push);

export const featuredFranchises: Franchise[] = picks;
