// 「次の放送まで」カウントダウン用：公式情報（official.json）の放送開始日と「毎週◯曜◯時」から、
// 第1話の放送日時（日本時間）と毎週の曜日・時刻を作る。曜日や時刻が読み取れない作品は出さない。
import { animeOf, type Franchise } from './franchise';
import { officialOf, type Season } from './official';

const DAYS = ['日', '月', '火', '水', '木', '金', '土'];
export type OnAir = {
  work: string;
  label: string | null;
  /** 第1話の放送日時（日本時間 ISO） */
  first: string;
  /** これより後は出さない（日本時間 ISO）。放送終了日がわからなければ第1話から13週 */
  until: string;
  /** 「毎週金曜 23:00」 */
  weekly: string;
  /** 放送局（「日本テレビ系」など、最初の放送局だけ） */
  station: string | null;
  /** 深夜の番組で、公式の放送開始日が暦の日付の前の日（1月9日24:00＝10日0:00）の時だけ、「24:00」「深夜0:26」。日付は前の日で出す */
  late: string | null;
};

const pad = (n: number) => String(n).padStart(2, '0');

/** "毎週木曜深夜0時26分" → { day: 5(金), h: 0, m: 26 }。24時以降・深夜は翌日に直す */
export const parseWeekly = (text: string) => {
  const m = text.match(/毎週(月|火|水|木|金|土|日)曜(?:日)?\s*(深夜|よる|夜|午後|夕方|午前|朝)?\s*(\d{1,2})時(?:(\d{1,2})分|(半))?/);
  if (!m) return null;
  let day = DAYS.indexOf(m[1]);
  let h = Number(m[3]);
  const min = m[4] ? Number(m[4]) : m[5] ? 30 : 0;
  // 「夜11時」「午後5時」は24時間の表し方に直す（夜0〜4時は深夜＝翌日）
  if (/夜|よる/.test(m[2] ?? '') && m[2] !== '深夜' && h < 12) h += h < 5 ? 24 : 12;
  if (/午後|夕方/.test(m[2] ?? '') && h < 12) h += 12;
  const label = `毎週${m[1]}曜 ${m[2] === '深夜' ? '深夜' : ''}${h}:${pad(min)}`;
  if (h >= 24) { h -= 24; day = (day + 1) % 7; }
  else if (m[2] === '深夜' && h < 6) day = (day + 1) % 7;
  return { day, h, m: min, label, index: m.index ?? 0 };
};

export const seasonOnAir = (work: string, s: Season): OnAir | null => {
  if (!s.start || !/^\d{4}-\d{2}-\d{2}$/.test(s.start) || !s.broadcast) return null;
  const w = parseWeekly(s.broadcast);
  if (!w) return null;
  // 放送開始日の曜日と「毎週◯曜」が合っているか（深夜で翌日になる場合も含めて）
  const d0 = new Date(`${s.start}T00:00:00+09:00`);
  const dow = new Date(d0.getTime() + 9 * 3600e3).getUTCDay();
  let first: Date;
  let late: string | null = null;
  if (dow === w.day) first = new Date(`${s.start}T${pad(w.h)}:${pad(w.m)}:00+09:00`);
  else if ((dow + 1) % 7 === w.day) {
    first = new Date(d0.getTime() + 24 * 3600e3 + (w.h * 60 + w.m) * 60e3);
    late = w.label.split(' ')[1];
  } else return null;
  const until = s.end && /^\d{4}-\d{2}-\d{2}$/.test(s.end)
    ? new Date(`${s.end}T23:59:59+09:00`)
    : new Date(first.getTime() + 13 * 7 * 24 * 3600e3);
  const station = s.broadcast.slice(0, w.index).replace(/「[^」]*」|枠|全国\d+局(ネット)?|ほか|、.*$/g, '').trim() || null;
  return { work, label: s.label ?? null, first: first.toISOString(), until: until.toISOString(), weekly: w.label, station, late };
};

/** 作品（シリーズ）の放送予定・放送中のシーズン。古い順 */
export const onAirOf = (f: Franchise): OnAir[] =>
  animeOf(f).flatMap((w) => (officialOf(w)?.seasons ?? []).map((s) => seasonOnAir(w.title, s)).filter((x): x is OnAir => !!x));
