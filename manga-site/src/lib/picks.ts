// 「〇〇なアニメ」をまとめたページ（/anime/nakeru/・hajimete/・kanketsu/）で使う、作品ページ・公式PV・配信先の読み込み。
import { availability } from './catalog';
import { vodInfo, vodUrl, isPaid } from './anime';
import { franchises, workHref } from './franchise';
import { pvOfFranchise, type Pv } from './pv';

/** slug は作品ページ、work は配信先（availability）のID。pv を書くと作品ページのPVより優先する */
export type PickItem = { title: string; slug: string; work: string; pv?: Pv };
export type PickService = { k: string; status: string; paid: boolean; url: string };

export const serviceName = (k: string) => vodInfo[k]?.name ?? k;

/** サイト内の作品ページのURL。まだページが無い作品は null */
export const pickHref = (slug: string) => {
  const f = franchises.find((g) => g.slug === slug);
  return f ? workHref(f) : null;
};

/** 配信先は公式ページで確認できたサービスだけを返す */
export const pickLook = (x: PickItem) => {
  const f = franchises.find((g) => g.slug === x.slug);
  const av = availability[x.work];
  return {
    href: f ? workHref(f) : null,
    pv: x.pv ?? (f ? pvOfFranchise(f) : null),
    checkedAt: av?.checkedAt ?? null,
    services: av && !av.none ? Object.entries(av.services).map(([k, status]): PickService => ({ k, status: status as string, paid: isPaid(k), url: vodUrl(k, x.title) })) : [],
  };
};
