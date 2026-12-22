// 自動投稿（Threads・Bluesky）用のデータ。Cloudflare Worker（cloudflare/social-post-worker.js）が毎朝読む。
// /data/* は _headers で noindex。中身は x-post.astro と同じ「日付まで分かっている放送・配信」の一覧
import type { APIRoute } from 'astro';
import { franchiseOfAnime, workHref } from '../../lib/franchise';
import { schedule, officialOf } from '../../lib/official';
import { slotFromBroadcast, wdNames } from '../../lib/season';
import { vodInfo, vodOrder } from '../../lib/anime';

export const GET: APIRoute = () => {
  const site = 'https://anime-net.com';
  const href = (w: { id: string }) => {
    const f = franchiseOfAnime.get(w.id);
    return f ? `${site}${workHref(f)}` : `${site}/anime/upcoming/`;
  };
  const { upcoming, onAir } = schedule();
  const rows = [...onAir, ...upcoming]
    .filter((r) => r.start && r.start.length >= 10)
    .map((r) => {
      const season = officialOf(r.work)?.seasons?.find((s) => s.start === r.start);
      const st = season?.stream?.find((x) => x.tag) ?? season?.stream?.[0];
      const wd = st?.day ? wdNames.indexOf(st.day.replace(/曜.*/, '')) : slotFromBroadcast(r.broadcast)?.day ?? -1;
      const services = vodOrder.filter((k) => r.services.includes(k)).map((k) => vodInfo[k].name);
      return { title: r.title, start: r.start!, wd, services, url: href(r.work) };
    });
  return new Response(JSON.stringify({ builtAt: new Date().toISOString(), scheduleUrl: `${site}/anime/schedule/`, rows }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
