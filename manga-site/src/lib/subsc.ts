// サブスクの月額と作品数の比べ方（/anime/subsc/ と /anime/<季節>/service/ で共通）。月額は vod.json、確認日と公表数は subsc.json。
import data from '../data/subsc.json';
import vod from '../data/vod.json';
import { vodInfo, isPaid, priceNow, priceSoon, priceChanged, type PriceNext } from './anime';
import { currentQuarter } from './season';
import { seasonVodPages, type VodStat } from './season-vod';

type Svc = { app: string | null; appNext?: string; official: { text: string; note: string; url: string } | null; price: string | null; source: string | null; checkedAt: string | null };
export const subscInfo = data.services as Record<string, Svc>;

/** 月額は vod.json をそのまま読む（vodInfo の price は、広告の条件で伏せていることがある） */
type VodPrice = { price: string | null; priceNext?: PriceNext };
const rawOf = (k: string) => (vod as Record<string, VodPrice>)[k];
const listPrice = (k: string) => (rawOf(k) ? priceNow(rawOf(k)) : null);
export const priceOf = (k: string) => listPrice(k) ?? subscInfo[k]?.price ?? null;
/** 「2/1から660円」。月額が変わる予定が無ければ null */
export const soonOf = (k: string) => (rawOf(k) ? priceSoon(rawOf(k)) : null);
/** アプリから申し込んだときの月額（「アプリ650円」） */
export const appOf = (k: string) => (rawOf(k) && priceChanged(rawOf(k)) && subscInfo[k]?.appNext) || (subscInfo[k]?.app ?? null);
/** 「月額1,180円（広告つき680円）」→ 1180。読めないときは null */
export const yenOf = (k: string) => {
  const m = priceOf(k)?.match(/月額([\d,]+)円/);
  return m ? Number(m[1].replace(/,/g, '')) : null;
};

export type CostRow = { k: string; name: string; yen: number; adOnly: boolean; works: number; per: number };
/** 月額 ÷ その季節に見られる作品数。1作品あたりが安い順（同じなら作品の多い順） */
export const costRows = (stats: VodStat[]): CostRow[] =>
  stats
    .flatMap((s) => {
      const yen = yenOf(s.k);
      return yen === null ? [] : [{ k: s.k, name: s.name, yen, adOnly: !listPrice(s.k), works: s.works.length, per: yen / s.works.length }];
    })
    .sort((a, b) => a.per - b.per || b.works - a.works);

/** 記事で使う季節：いま放送中の季節。まだ集計が少なくてページが無いときは、次に始まる季節 */
export const subscSeason = () => {
  const cur = currentQuarter();
  const at = (p: { y: number; q: number }) => p.y * 4 + p.q;
  const list = seasonVodPages().sort((a, b) => at(a) - at(b));
  return list.find((p) => at(p) >= at(cur)) ?? list[list.length - 1] ?? null;
};

/**
 * 月額を書くページのリンク。Hulu の広告は「価格の記載NG」が条件なので、月額と並べるときは報酬の出ない公式リンクにする
 */
export const subscLink = (k: string) =>
  k !== 'hulu' && isPaid(k)
    ? { href: vodInfo[k].url, rel: 'sponsored nofollow noopener' }
    : { href: vodInfo[k].officialUrl, rel: 'nofollow noopener' };
