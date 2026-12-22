// 一気見アニメ紹介（1日1作品）のデータ。季節アニメの紹介（season-intro.ts）が全部終わってから、次の季節の紹介が始まるまでの17:19に出す。
// どの作品をいつ出すかは使う側が決める（Bluesky・Threads は cloudflare/social-post-worker.js の pickBinge、X は x-post.astro の pickBinge）
import { animeFranchises, animeOf, introOf, workHref } from './franchise';
import { availability } from './catalog';
import { vodInfo, vodOrder } from './anime';
import { officialOf } from './official';
import { recentViewsOf, watchTimeOf } from './extras';
import { watchOrderRows, seasonNo } from './watch-order';
import { sequelOf } from './sequels';
import { annictLabeled, jstToday } from './season';
import { ogPath } from './og-cards';

const site = 'https://anime-net.com';
const DAY = 86400e3;

/** 紹介文に2期以降の話が出てくるか（Wikidata の話数が、全部の期の合計になっていることがあるため） */
const LATER = /第?\s*[2-9２-９二三四五六七八九]\s*(?:期|シーズン|クール目)|(?:season|シーズン)\s*[2-9]|[2-9](?:nd|rd|th)\s*season|セカンドシーズン|最終章|続編/i;

/**
 * 紹介するのは、シリーズの最初の期（あらすじが「始まり」の話なので）。放送が終わっていて、話数がわかり、公式で見放題を確認できたものだけ。
 * next は続編の放送日（100日以内に始まるとき。月だけのこともある）。single は、その1期だけで全部見終わる作品
 */
export const bingeWorks = () => {
  const today = jstToday();
  return animeFranchises.flatMap((f) => {
    const story = introOf(f)?.sections?.find((x) => x.type === 'story');
    if (!story) return [];
    const main = watchOrderRows(f).main;
    const r = main[0];
    if (!r?.id || r.kind !== 'TVアニメ' || r.state || !r.episodes || r.episodes < 6 || r.episodes > 26) return [];
    const n = seasonNo(r.label)?.n;
    if (r.label && n !== 1) return [];
    // 1期の途中（第1クール）だけの行は、全話数にならないので使わない
    if (main.slice(1).some((x) => n && seasonNo(x.label)?.n === n)) return [];
    const s = sequelOf(f);
    // 期に分かれていないのに2期以降がありそうな作品は、話数が合計かもしれないので使わない
    if (!r.label && ((s && s.next > 2) || annictLabeled(r.id) || introOf(f)!.sections!.some((x) => LATER.test(x.text)))) return [];
    // 最終回が済んでいること：毎週1話として、話数ぶんの週に1か月の余裕を足す
    if (r.start.length < 7 || Date.parse(r.start.length === 7 ? `${r.start}-28` : r.start) + (r.episodes * 7 + 30) * DAY > Date.parse(today)) return [];
    const w = animeOf(f).find((x) => x.id === r.id)!;
    if (/\bif\b|Episode of|外伝|スピンオフ|劇場|総集編/i.test(w.title)) return [];
    if ((officialOf(w)?.seasons ?? []).some((s) => s.start === r.start && s.end && s.end >= today)) return [];
    // 配信先のメモが「第2期の配信先です」のように別の期のものなら使わない
    const a = availability[w.id];
    if (!a || (a.note && seasonNo(a.note) && seasonNo(a.note)!.n !== 1)) return [];
    const services = vodOrder.filter((k) => /見放題/.test(a.services[k] ?? '')).map((k) => vodInfo[k].name);
    if (!services.length) return [];
    const next = animeOf(f).flatMap((x) => officialOf(x)?.seasons ?? [])
      .filter((x) => x.label && (seasonNo(x.label)?.n ?? 0) >= 2 && x.start && x.start.length >= 7 && x.start > today && Date.parse(x.start) - Date.parse(today) <= 100 * DAY)
      .map((x) => ({ label: x.label!, start: x.start! })).sort((x, y) => x.start.localeCompare(y.start))[0] ?? null;
    const per = watchTimeOf(f).rows.find((x) => x.w.id === w.id)?.note.match(/×(\d+)分/);
    const img = ogPath(f.slug);
    return [{
      title: w.title, year: Number(r.start.slice(0, 4)), label: main.length > 1 && r.label ? r.label.replace(/([\w])$/, '$1 ') : '', episodes: r.episodes, minutes: r.episodes * (per ? Number(per[1]) : 24),
      single: main.length === 1 && !s, next, views: recentViewsOf(f),
      heading: story.heading, story: story.text, services, checkedAt: a.checkedAt,
      // #where は作品ページの「どこで見れる」。季節アニメの紹介（# なし）と見分けて、春に続編を紹介するときに飛ばされないようにする
      url: `${site}${workHref(f)}#where`, image: img ? `${site}${img}` : undefined,
    }];
  }).sort((a, b) => b.views - a.views);
};
