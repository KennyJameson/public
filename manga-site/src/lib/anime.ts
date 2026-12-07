import vod from '../data/vod.json';

export type Arc = { season: string; name: string; episodes: string; chapterFrom: number; chapterTo: number };
export type Vol = { no: number; chapters: { no: number; title: string }[] };

export type Campaign = { title: string; detail: string; validUntil: string | null; source: string | null };
export const vodInfo = vod as Record<
  string,
  { name: string; url: string; price: string | null; trial: string | null; trialNote?: string; campaigns: Campaign[] }
>;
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
