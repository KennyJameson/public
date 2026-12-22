// 放送時間をスマホのカレンダーに入れる（/calendar/<作品>.ics・/calendar/<季節>.ics）。
// 元データは「次の放送まで」と同じ（official.json の放送開始日と「毎週◯曜◯時」）。毎日のビルドで作り直すので、登録（購読）した人には時間の変更も届く。
import { franchises, franchiseOfAnime, workHref, type Franchise } from './franchise';
import { officialOf } from './official';
import { onAirOf, seasonOnAir, type OnAir } from './onair';
import { seasonPages, seasonLabel } from './season';

const SITE = 'https://anime-net.com';
export type CalEvent = OnAir & { title: string; url: string; uid: string };
export type Cal = { id: string; name: string; events: CalEvent[] };

const live = (x: OnAir) => Date.parse(x.until) > Date.now();
const uidOf = (slug: string, x: OnAir) => `${slug}-${x.first.slice(0, 10)}@anime-net.com`;

export const workCalendar = (f: Franchise): Cal | null => {
  const url = `${SITE}${workHref(f)}`;
  const events = onAirOf(f).filter(live).map((x) => ({
    ...x, url, uid: uidOf(f.slug, x),
    title: x.label && !x.work.includes(x.label) ? `${x.work} ${x.label}` : x.work,
  }));
  return events.length ? { id: f.slug, name: `${f.title}（アニメネット）`, events } : null;
};

export const seasonCalendar = (p: ReturnType<typeof seasonPages>[number]): Cal | null => {
  const events = p.rows.flatMap((r) => {
    const s = r.confirmed ? officialOf(r.work)?.seasons?.find((x) => x.start === r.start) : null;
    const x = s ? seasonOnAir(r.title, s) : null;
    if (!x || !live(x)) return [];
    const f = franchiseOfAnime.get(r.work.id);
    return [{ ...x, title: r.title, url: `${SITE}${r.href ?? `/anime/${p.slug}/`}`, uid: uidOf(f?.slug ?? r.work.id, x) }];
  });
  return events.length >= 3 ? { id: p.slug, name: `${seasonLabel(p.y, p.q)}アニメ（アニメネット）`, events } : null;
};

export const allCalendars = (): Cal[] =>
  [...franchises.map(workCalendar), ...seasonPages().map(seasonCalendar)].filter((c): c is Cal => !!c);

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** iCalendar の決まり：1行は75バイトまで。日本語の途中で切らないように折り返す */
const fold = (line: string) => {
  const out: string[] = [];
  let cur = '', n = 0;
  for (const c of line) {
    const b = Buffer.byteLength(c);
    if (n + b > 73) { out.push(cur); cur = ' '; n = 1; }
    cur += c; n += b;
  }
  return [...out, cur].join('\r\n');
};
const MIN = 60e3;
/** くり返しの終わり。放送終了日がわからない作品は13回で止める（until は第1話の13週後ちょうどなので1分手前にする） */
const untilOf = (e: CalEvent) => stamp(new Date(Date.parse(e.until) - MIN));
const details = (e: CalEvent) => `${e.weekly}〜${e.station ? `（${e.station}）` : ''}\n配信先・あらすじ：${e.url}\n放送休止・時間変更があることがあります。`;

export const toIcs = (c: Cal) => {
  const now = stamp(new Date());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//anime-net.com//calendar//JA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(c.name)}`, 'X-WR-TIMEZONE:Asia/Tokyo', 'REFRESH-INTERVAL;VALUE=DURATION:P1D', 'X-PUBLISHED-TTL:P1D'];
  for (const e of c.events) {
    const st = new Date(e.first);
    lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${now}`, `DTSTART:${stamp(st)}`, `DTEND:${stamp(new Date(st.getTime() + 30 * MIN))}`, `RRULE:FREQ=WEEKLY;UNTIL=${untilOf(e)}`, `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(details(e))}`, `URL:${e.url}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
};

/** iPhone・Mac：カレンダーアプリで登録（購読） */
export const webcalUrl = (c: Cal) => `webcal://anime-net.com/calendar/${c.id}.ics`;
/** Googleカレンダー：1作品なら予定の追加画面、まとめなら登録（購読）画面 */
export const googleUrl = (c: Cal) => {
  if (c.events.length !== 1) return `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(c))}`;
  const e = c.events[0];
  const st = new Date(e.first);
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE', text: e.title, dates: `${stamp(st)}/${stamp(new Date(st.getTime() + 30 * MIN))}`, ctz: 'Asia/Tokyo',
    recur: `RRULE:FREQ=WEEKLY;UNTIL=${untilOf(e)}`, details: details(e),
  })}`;
};
