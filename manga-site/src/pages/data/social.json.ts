// 自動投稿（Threads・Bluesky）用のデータ。Cloudflare Worker（cloudflare/social-post-worker.js）が毎朝読む。
// /data/* は _headers で noindex。中身は x-post.astro と同じ「日付まで分かっている放送・配信」の一覧
import type { APIRoute } from 'astro';
import { franchiseOfAnime, workHref } from '../../lib/franchise';
import { schedule, officialOf } from '../../lib/official';
import { slotFromBroadcast, wdNames, currentQuarter, seasonRows, seasonSlug, seasonLabel } from '../../lib/season';
import { seasonIntro } from '../../lib/season-intro';
import { bingeWorks } from '../../lib/binge';
import { newsItems, newsHref, isSnsNews } from '../../lib/news';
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
  // 次の季節の開幕カウントダウン用：公式で確認した放送日だけ。注目作品は人気順
  const c = currentQuarter();
  const n = c.y * 4 + c.q + 1;
  const [y, q] = [Math.floor(n / 4), n % 4];
  const dated = seasonRows(y, q).filter((r) => r.confirmed && r.start && r.start.length >= 10);
  const open = dated.map((r) => r.start!).sort()[0];
  // 注目作品は、開幕から1か月以内に始まるものだけ
  const soon = dated.filter((r) => Date.parse(r.start!) - Date.parse(open) <= 31 * 86400e3);
  const next = dated.length >= 3 ? {
    label: `${seasonLabel(y, q)}アニメ`,
    url: `${site}/anime/${seasonSlug(y, q)}/`,
    open,
    count: dated.length,
    picks: [...soon].sort((a, b) => b.views - a.views).slice(0, 30).map((r) => ({ title: r.title, start: r.start!, services: r.services.map((s) => s.name) })),
  } : null;
  // 新着ニュース用：強いニュースと「今週のランキング」だけ（isSnsNews）、新しい順に20本
  const news = newsItems.filter(isSnsNews).slice(0, 20).map((x) => ({ date: x.date, checkedAt: x.checkedAt, headline: x.headline, description: x.description, url: `${site}${newsHref(x)}` }));
  // 一気見アニメ紹介用：季節アニメの紹介が終わったあとに使う
  const binge = bingeWorks().slice(0, 90);
  return new Response(JSON.stringify({ builtAt: new Date().toISOString(), scheduleUrl: `${site}/anime/schedule/`, rows, next, intro: seasonIntro(), binge, news }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
