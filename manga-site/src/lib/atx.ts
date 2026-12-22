// アニメ専門チャンネル「AT-X」で放送する作品を、official.json の放送欄（公式サイトで確認した事実）から探す。
// AT-X は スカパー！ で見られるので、その作品だけに スカパー！ の案内（AtxBox）を出す。
import { animeOf, type Franchise } from './franchise';
import { officialOf, type Season } from './official';
import { jstToday, type SeasonRow } from './season';

export type AtxRow = { title: string; href?: string | null; when: string | null };

/** 「TOKYO MX 毎週木曜22時、AT-X 毎週木曜21時ほか」→「毎週木曜21時」。局名だけで時間が無ければ null。AT-X が無ければ undefined */
export const atxTime = (broadcast?: string): string | null | undefined => {
  if (!broadcast?.includes('AT-X')) return undefined;
  const part = broadcast.split('、').find((p) => p.includes('AT-X'))!;
  const m = part.match(/^\s*AT-X\s+(.*\d.*)$/);
  return m ? m[1].replace(/ほか.*$/, '').trim() : null;
};

/** 放送中・これから放送の期だけ（終わった作品には出さない）。終了日が未発表なら開始から100日まで */
const live = (s: Pick<Season, 'start' | 'end'>) =>
  !!s.start && s.start.length >= 10 && (s.end ? s.end >= jstToday() : s.start >= jstToday(-100));

export const atxOf = (f: Franchise): AtxRow[] =>
  animeOf(f).flatMap((w) =>
    (officialOf(w)?.seasons ?? [])
      .filter((s) => live(s) && atxTime(s.broadcast) !== undefined)
      .map((s) => ({ title: s.label && !w.title.includes(s.label) ? `${w.title} ${s.label}` : w.title, when: atxTime(s.broadcast)! })),
  );

export const atxOfRows = (rows: SeasonRow[]): AtxRow[] =>
  rows
    .filter((r) => live(r) && atxTime(r.broadcast) !== undefined)
    .map((r) => ({ title: r.title, href: r.href, when: atxTime(r.broadcast)! }));
