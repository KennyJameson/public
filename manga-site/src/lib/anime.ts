import vod from '../data/vod.json';

export type Arc = { season: string; name: string; episodes: string; chapterFrom: number; chapterTo: number };
export type Vol = { no: number; chapters: { no: number; title: string }[] };

export const vodInfo = vod as Record<string, { name: string; url: string; price: string | null; trial: string | null }>;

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
