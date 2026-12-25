// 配信が見つからない作品の、DVDの宅配レンタル（TSUTAYA DISCAS）の案内。
// availability/<key>.json に none と rental の両方がある作品だけに出す。
import rental from '../data/rental.json';
import affiliate from '../data/affiliate.json';
import { pickAffiliate } from './anime';
import { availability } from './catalog';
import { animeOf, type Franchise } from './franchise';

const pick = pickAffiliate((affiliate as { services: Record<string, Parameters<typeof pickAffiliate>[0]> }).services.discas);
/** url は提携が承認されていれば広告リンク、まだなら公式サイト */
export const discas = { ...rental.discas, url: pick?.url ?? rental.discas.url, paid: !!pick };

export type RentalWork = { id: string; title: string; label?: string; discs: string; checkedAt: string };
export const rentalsOf = (f: Franchise): RentalWork[] =>
  animeOf(f).flatMap((w) => {
    const av = availability[w.id];
    return av?.none && av.rental ? [{ id: w.id, title: w.title, ...av.rental, checkedAt: av.checkedAt }] : [];
  });
