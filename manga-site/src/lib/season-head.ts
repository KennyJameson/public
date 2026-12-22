// 放送開始の前後だけ、作品ページのタイトルと冒頭に「第2期・1月18日放送開始」を出す。
// 使うのは公式サイトで確認した official.json の期だけ（未確認の日付は出さない）。
// 期間：放送開始の季節が「今の季節」か「次の季節」で、開始から4週間後まで。過ぎたら自動で通常のタイトルに戻る。
import { animeOf, type Franchise } from './franchise';
import { officialOf, isFuture, dateText, type Season } from './official';
import { availability, type CatalogWork } from './catalog';
import { currentQuarter, jstToday, makeRow } from './season';

const DAYS_AFTER = 28;
// 作品名にシリーズ名が入っていても、シリーズとは別物として探される作品（リメイクの『THE ONE PIECE』など）
const SEPARATE = new Set(['one-piece']);

export type SeasonHead = {
  /** 「SAKAMOTO DAYS 第2期」 */
  name: string;
  /** 「第2期」。期の名前がない新作は null */
  label: string | null;
  /** シリーズ名と別の題名の作品。ページのタイトル・シェア画像はシリーズ名を主役にする（例：モンスターストライクの『メラ×デス』） */
  derived: boolean;
  start: string;
  future: boolean;
  /** 放送・配信・公開 */
  verb: '放送' | '配信' | '公開' | '開始';
  /** 「1月18日」「2月」 */
  short: string;
  /** 「2027年1月18日（月）放送開始」 */
  when: string;
  broadcast?: string;
  /** 最速・独占・先行を先にした配信サービス名（最大3つ） */
  services: string[];
  /** 一覧に出ていない残りのサービス数 */
  more: number;
};

const verbOf = (w: CatalogWork, s: Season): SeasonHead['verb'] => {
  if (w.type === 'アニメ映画' || /劇場で公開/.test(s.broadcast ?? '')) return '公開';
  if (s.broadcast) return '放送';
  return s.streamStart ? '配信' : '開始';
};

const inWindow = (start?: string) => {
  if (!start || start.length < 7) return false;
  // quarterOf は「1月1日」を年だけの意味とみなすが、公式で確認した日付はそのまま使う（1月1日開始の作品がある）
  const [y, m] = start.split('-').map(Number);
  const c = currentQuarter();
  const diff = y * 4 + Math.floor((m - 1) / 3) - (c.y * 4 + c.q);
  if (isFuture(start)) return diff === 0 || diff === 1;
  return start.length >= 10 && start >= jstToday(-DAYS_AFTER);
};

export const seasonHeadOf = (f: Franchise): SeasonHead | null => {
  const hit = animeOf(f)
    .flatMap((w) => (officialOf(w)?.seasons ?? []).filter((s) => inWindow(s.start)).map((s) => ({ w, s })))
    .sort((a, b) => a.s.start!.localeCompare(b.s.start!))[0];
  if (!hit) return null;
  const { w, s } = hit;
  const row = makeRow(w, s, true);
  const verb = verbOf(w, s);
  const [, m, d] = s.start!.split('-').map(Number);
  const names = [...new Set([...row.slots.filter((x) => x.tag).map((x) => x.service), ...row.services.map((x) => x.name), ...row.others.map((x) => x.replace(/（.*）$/, ''))])];
  // 配信先のメモが別の期のもの（「第1期の配信先です」など）なら出さない。劇場公開も配信先は出さない
  const av = availability[w.id] ?? (w.officialKey ? availability[w.officialKey] : undefined);
  const noted = (av as { note?: string } | undefined)?.note?.match(/^(.+?)の配信先です/)?.[1];
  const other = !!noted && !!s.label && !s.label.includes(noted);
  const usable = other || verb === '公開' ? [] : names;
  const services = usable.slice(0, 3);
  return {
    name: row.title,
    label: s.label ?? null,
    derived: !row.title.includes(f.title) || SEPARATE.has(f.slug),
    start: s.start!,
    future: isFuture(s.start),
    verb,
    short: d ? `${m}月${d}日` : `${m}月`,
    when: `${dateText(s.start)}${verb === '開始' ? 'スタート' : verb === '公開' ? '公開' : `${verb}開始`}`,
    broadcast: s.broadcast,
    services,
    more: usable.length - services.length,
  };
};
