import stores from '../data/stores.json';

export type Offer = {
  store: keyof typeof stores;
  url: string;
  freeVolumes: number[];
  freeLabel: string | null;
  validUntil: string | null;
  trial: boolean;
  priceLabel: string;
  coupon: string | null;
  checkedAt: string;
  sourceUrl: string;
};

/** ビルド時点でキャンペーンが有効か（期限なしは常に有効） */
export const isActive = (o: Offer, now = new Date()) =>
  !o.validUntil || now < new Date(o.validUntil);

/** 有効な無料キャンペーンだけ */
export const activeFree = (offers: Offer[], vol?: number) =>
  offers.filter(
    (o) => o.freeVolumes.length > 0 && isActive(o) && (vol === undefined || o.freeVolumes.includes(vol)),
  );

export const storeName = (key: string) => (stores as Record<string, { name: string }>)[key]?.name ?? key;
export const storeInfo = (key: string) => (stores as Record<string, { name: string; kind: string; note: string }>)[key];

/** 「2026/12/20 0:00まで」→ 人が読む形「12月19日（土）まで」 */
export const untilLabel = (iso: string) => {
  const end = new Date(new Date(iso).getTime() - 1);
  const jst = new Date(end.getTime() + 9 * 3600 * 1000);
  const w = '日月火水木金土'[jst.getUTCDay()];
  return `${jst.getUTCFullYear()}年${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日（${w}）まで`;
};

export const dateLabel = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${y}年${m}月${d}日`;
};
