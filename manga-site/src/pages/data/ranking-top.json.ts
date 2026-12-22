// 毎週日曜の「今週のランキング」記事・画像（WEEKLY_RANKING_GUIDE.md）用のデータ。/anime/ranking/ の総合順位と同じ計算の上位30作品。
// /data/* は _headers で noindex
import type { APIRoute } from 'astro';
import { rankRows, rankingSeason, rankingUpdatedAt } from '../../lib/ranking';
import { seasonLabel } from '../../lib/season';
import { pvOf } from '../../lib/pv';

export const GET: APIRoute = () => {
  const s = rankingSeason();
  const items = s
    ? rankRows(s.rows).slice(0, 30).map((x) => {
        const pv = pvOf(x.row.work)?.[0];
        return {
          rank: x.rank,
          score: Math.round(x.score),
          id: x.row.work.id,
          title: x.row.title,
          name: x.row.work.title,
          kind: x.row.remake ? 'リメイク' : x.row.sequel ? '続編' : '新作',
          start: x.row.start ?? null,
          streamFirst: x.row.streamFirst ?? false,
          href: x.row.href ?? null,
          services: x.row.services.map((v) => v.name),
          exclusive: x.row.exclusive,
          kwUp: x.kwUp,
          wikiGrowth: x.growth === null ? null : Math.round(x.growth * 100),
          annictUp: x.anUp,
          annictDays: x.anSpan,
          pv: pv ? { id: pv.id, title: pv.title, channel: pv.channel } : null,
        };
      })
    : [];
  return new Response(
    JSON.stringify({ updatedAt: rankingUpdatedAt, season: s?.slug ?? null, label: s ? `${seasonLabel(s.y, s.q)}アニメ` : null, preview: s?.preview ?? false, items }, null, 1),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
};
