// 英語版（/en/）の定期実行が読む作業リスト。EN_GUIDE.md 1節
// 列: rank key slug en ja todo start us（write=英文がまだ／recheck=米国配信の再確認の時期）
// 並び: いま優先する季節の作品（始まる日の順。start に日本での開始日）→ ほかの作品（人気順）
// us: 米国配信がどこまで分かっているか（announced=サービスの公式発表あり／us／none／unknown）
// recheck の間隔: 季節の作品は配信先が開幕前後に決まるので、未発表なら3日・配信ありなら14日。ほかは30日
// /data/* は _headers で noindex
import type { APIRoute } from 'astro';
import indexFreeze from '../../data/index-freeze.json';
import { enWorks, enSeasonWorks, enStartOf, enLineupOf, enLastUsCheck } from '../../lib/en';

const DAY = 864e5;
export const GET: APIRoute = () => {
  const before = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);
  const first = new Set(enSeasonWorks.map((x) => x.w.key));
  const rows = [...enSeasonWorks.map((x) => x.w), ...enWorks.filter((w) => !first.has(w.key))]
    .map((w) => {
      const s = enStartOf(w);
      // 発表だけの作品は、日本で始まった翌日から作品ページで確認する
      const l = enLineupOf(w);
      const interval = !s ? 30 : w.c?.us?.length ? 14 : 3;
      const due = l && s?.future ? false : enLastUsCheck(w) <= before(interval);
      // 新しい作品のページを増やさない間は、季節の作品だけを新しく書く（src/data/index-freeze.json）
      const todo = !w.c?.sections?.length ? (indexFreeze.newWorks || first.has(w.key) ? 'write' : null) : due ? 'recheck' : null;
      return todo ? [w.rank, w.key, w.slug, w.en, w.f.title, todo, s?.start ?? '', l ? 'announced' : w.c?.us?.length ? 'us' : w.c?.usNoneCheckedAt ? 'none' : 'unknown'].join('\t') : null;
    })
    .filter(Boolean);
  return new Response(['rank\tkey\tslug\ten\tja\ttodo\tstart\tus', ...rows].join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
