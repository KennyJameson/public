import vod from '../data/vod.json';
import affiliate from '../data/affiliate.json';
import { amazonSearch } from './amazon';

export type Arc = { season: string; name: string; episodes: string; chapterFrom: number; chapterTo: number };
export type Vol = { no: number; chapters: { no: number; title: string }[] };

export type Campaign = { title: string; detail: string; validUntil: string | null; source: string | null };
/** priceNext: 公式が発表した値上げ・値下げ。from の日のビルドから price に切り替わり、それまでは月額のうしろに「2/1から660円」と添える */
export type PriceNext = { from: string; price: string; source: string };
type VodEntry = { name: string; url: string; officialUrl: string; affiliate: { asp: string; reward: number; buttonText?: string; ngWords?: string[]; banner?: AffBanner } | null; price: string | null; priceNext?: PriceNext; trial: string | null; trialNote?: string; campaigns: Campaign[] };
/** buttonText: 案件で指定されたボタン文言（あればこれを使う） / ngWords: 案件で使ってはいけない言葉（「無料」など） / ngWorks: 案件のルールで紹介できない作品（題名に含まれる言葉で指定。その作品だけ次に高いリンクを使う） */
/** banner: ASPの公式バナー素材（画像URL・サイズ・計測用の1x1画像）。あるときだけアニメページの「結論」にバナーを出す */
export type AffBanner = { img: string; width: number; height: number; alt?: string; pixel?: string };
type AffCandidate = { asp: string; program?: string; reward: number; status: string; url: string | null; buttonText?: string; ngWords?: string[]; ngWorks?: string[]; banner?: AffBanner; pixel?: string };
type AffService = { lock?: boolean; confirmedOnly?: boolean; hidePrice?: boolean; candidates: AffCandidate[] };

/**
 * affiliate.json から「承認済みで一番単価が高いリンク」を選ぶ。無ければ null（公式URLのまま）。
 * title を渡すと、その作品の紹介が案件のルールで禁止されているリンク（ngWorks）を外して選ぶ
 */
export const pickAffiliate = (svc: AffService | undefined, title?: string | null): AffCandidate | null => {
  if (!svc || svc.lock) return null;
  const ok = svc.candidates.filter((c) => c.status === '承認済' && c.url && !(title && c.ngWorks?.some((w) => title.includes(w))));
  return ok.sort((a, b) => b.reward - a.reward)[0] ?? null;
};

const affServices = (affiliate as { services: Record<string, AffService> }).services;

/** 広告のルールで「配信中の作品だけ紹介できる」サービス（affiliate.json の confirmedOnly） */
export const confirmedOnly = (k: string) => !!affServices[k]?.confirmedOnly;

const todayJst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
/** 値段が変わる日を過ぎたか */
export const priceChanged = (v: { priceNext?: PriceNext }) => !!v.priceNext && todayJst >= v.priceNext.from;
/** 今日の月額（公式発表の変更日を過ぎたら新しい月額） */
export const priceNow = (v: { price: string | null; priceNext?: PriceNext }) => (priceChanged(v) ? v.priceNext!.price : v.price);
/** 「2/1から660円」。変更の予定が無い・もう変わったときは null */
export const priceSoon = (v: { priceNext?: PriceNext }) => {
  if (!v.priceNext || priceChanged(v)) return null;
  const [, m, d] = v.priceNext.from.split('-').map(Number);
  return `${m}/${d}から${v.priceNext.price.replace('月額', '')}`;
};
const priceText = (v: { price: string | null; priceNext?: PriceNext }) => {
  const soon = priceSoon(v);
  return v.price && soon ? `${v.price}（${soon}）` : priceNow(v);
};

/** 配信サービス情報。url はアフィリエイトリンクがあればそれ、無ければ公式URL（サイト全体の配信ボタンはこの url を使う） */
export const vodInfo: Record<string, VodEntry> = Object.fromEntries(
  Object.entries(vod as Record<string, Omit<VodEntry, 'officialUrl' | 'affiliate'>>).map(([k, v]) => {
    const pick = pickAffiliate(affServices[k]);
    // 広告の条件で価格を書けないサービス（affiliate.json の hidePrice）は、広告を出している間だけ月額を出さない
    const price = pick && affServices[k].hidePrice ? '月額は公式で確認' : priceText(v);
    return [k, { ...v, price, url: pick?.url ?? v.url, officialUrl: v.url, affiliate: pick ? { asp: pick.asp, reward: pick.reward, buttonText: pick.buttonText, ngWords: pick.ngWords, banner: pick.banner } : null }];
  }),
);
export const campaignsCheckedAt = '2026-12-07';
export const campaignSources = [
  { name: 'DMM TV', url: 'https://premium.dmm.com/welcome/' },
  { name: 'U-NEXT', url: 'https://www.video.unext.jp/lp/welcome' },
  { name: 'dアニメストア', url: 'https://www.docomo.ne.jp/service/dmarket/anime_store/index.html' },
  { name: 'Lemino', url: 'https://www.docomo.ne.jp/service/lemino/index.html' },
  { name: 'ドコモ×Netflixキャンペーン', url: 'https://www.docomo.ne.jp/binary/pdf/info/news_release/topics_261130_s1.pdf' },
  { name: 'Hulu', url: 'https://www.hulu.jp/' },
  { name: 'ABEMAプレミアム', url: 'https://abema.tv/about/premium' },
];

/**
 * 配信ボタンの文言。使っているアフィリエイト案件に「指定の文言」があればそれ、
 * 「使ってはいけない言葉」が入っていれば「〇〇の公式サイトへ」に置き換える。それ以外はふだんの文言のまま
 */
export const ctaLabel = (k: string, label: string) => {
  const a = vodInfo[k]?.affiliate;
  if (!a) return label;
  if (a.buttonText) return a.buttonText;
  if (a.ngWords?.some((w) => label.includes(w))) return `${vodInfo[k].name}の公式サイトへ`;
  return label;
};

/**
 * 作品ごとのリンク先。サービスのトップではなく、その作品が出るページへ飛ばしたいときに使う。
 * 報酬がつくまま作品ページへ飛ばせるサービスだけここに書く（今は Prime Video＝Amazonアソシエイトの検索ページ）。
 * 書いていないサービスや作品名が無いときは、ふだんの url（アフィリエイトリンク or 公式トップ）
 */
const workUrlOf: Record<string, (title: string) => string> = {
  prime: (t) => amazonSearch(t, 'instant-video'),
};
export const vodUrl = (k: string, title?: string | null) =>
  (title && workUrlOf[k] && !(affServices[k]?.candidates ?? []).some((c) => c.status === '承認済' && c.url && !affServices[k]?.lock)
    ? workUrlOf[k](title)
    : title && vodInfo[k].affiliate
      ? pickAffiliate(affServices[k], title)?.url ?? vodInfo[k].officialUrl
      : vodInfo[k].url);

/** 報酬がつくリンクのあるサービスか（承認済みのASPリンク、または Prime Video＝Amazonアソシエイト）。配信先の先頭に出す・rel=sponsored をつけるかの判断に使う */
export const isPaid = (k: string) => !!vodInfo[k]?.affiliate || !!workUrlOf[k];

/** 無料体験があるサービスを先頭にした表示順 */
export const vodOrder = Object.keys(vodInfo).sort(
  (a, b) => Number(!!vodInfo[b].trial) - Number(!!vodInfo[a].trial),
);

/** 巻の収録話とアニメの区切りが重なるかどうか */
export const arcsForVolume = (vol: Vol, arcs: Arc[]) => {
  const nums = vol.chapters.map((c) => c.no);
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  return arcs.filter((a) => a.chapterFrom <= hi && a.chapterTo >= lo);
};

/** アニメの区切りが、どの巻からどの巻までにあたるか */
export const volumesForArc = (arc: Arc, vols: Vol[]) => {
  const hit = vols.filter((v) => arcsForVolume(v, [arc]).length > 0).map((v) => v.no);
  return hit.length ? `${hit[0]}〜${hit[hit.length - 1]}巻` : '―';
};

/** アニメ化されている最後の話数 */
export const lastAnimatedChapter = (arcs: Arc[]) => Math.max(...arcs.map((a) => a.chapterTo));
