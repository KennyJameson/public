// 季節アニメの作品紹介（1日1作品）のデータ。Bluesky・Threads の自動投稿（/data/social.json）と X用のページ（/x-post/）で使う。
// どの作品をいつ出すかは使う側が決める（紹介済みは飛ばす）
import { currentQuarter, jstToday, seasonLabel, seasonRows, vodAllOf } from './season';
import { franchiseOfAnime, introOf, workHref } from './franchise';
import { ogPath } from './og-cards';

const site = 'https://anime-net.com';

/** 次の季節の開幕3週間前から次の季節、それまでは今の季節。公式で放送日を確認した作品のうち、サイトに「あらすじ」があるものだけ（人気順） */
export function seasonIntro() {
  const c = currentQuarter();
  const [ny, nq] = c.q === 3 ? [c.y + 1, 0] : [c.y, c.q + 1];
  const dated = seasonRows(ny, nq).filter((r) => r.confirmed && r.start && r.start.length >= 10).map((r) => r.start!).sort();
  const open = dated[0];
  const ahead = open && Date.parse(open) - Date.parse(jstToday()) <= 21 * 86400e3;
  const [y, q] = ahead ? [ny, nq] : [c.y, c.q];
  return {
    label: seasonLabel(y, q).slice(4) + 'アニメ',
    /** 次の季節の開幕日。開幕カウントダウンを出す条件（social.json の next）と同じく、日付が3作品以上決まってから */
    open: dated.length >= 3 ? open : null,
    works: seasonRows(y, q).flatMap((r) => {
      const f = franchiseOfAnime.get(r.work.id);
      const story = f && introOf(f)?.sections?.find((x) => x.type === 'story');
      if (!f || !story || !r.confirmed || !r.start || r.start.length < 10) return [];
      // サイトのあらすじは「シリーズの始まり」の話。続編はそう断って使えるが、別の話（外伝・if・同じ原作の別作品）には使わない
      if (/\bif\b|Episode of|外伝|スピンオフ|劇場/i.test(r.title) || (f.anime.length > 1 && !r.sequel)) return [];
      const v = vodAllOf(r);
      const img = ogPath(f.slug);
      return [{
        title: r.title, start: r.start, views: r.views, sequel: r.sequel,
        heading: story.heading, story: story.text,
        services: v.scope ? [] : [...v.paid, ...v.free].filter((x) => !/レンタル|購入|都度課金/.test(x.label)).map((x) => x.name),
        url: `${site}${workHref(f)}`, image: img ? `${site}${img}` : undefined,
      }];
    }).sort((a, b) => b.views - a.views),
  };
}
