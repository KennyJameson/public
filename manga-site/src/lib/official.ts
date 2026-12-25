// アニメ公式サイトで確認した事実（official.json）を引く。放送・配信情報、キャスト・スタッフ、放送予定一覧に使う。
import officialData from '../data/official.json';
import { catalog, availability, type CatalogWork } from './catalog';

/** 毎週の配信。service は vod.json のキー（dmmtv など）かサービス名。day は「土」など、time は「24:00」など */
export type Stream = { service: string; day?: string; time?: string; tag?: '最速' | '独占' | '先行'; start?: string };
export type Season = {
  label?: string;
  /** "2027-01-09" / "2027-01" / "2027"（わかっている細かさで） */
  start?: string;
  /** 月が未発表で「2027年夏」とだけ発表されているとき "2027-summer"（start は "2027"）。月が決まったら start に書いて消す */
  quarter?: string;
  /** "2027-03-27" など。放送終了が分かっていれば */
  end?: string;
  /** 初回だけ一挙放送などで曜日が違うとき、毎週の放送が始まる日 */
  weeklyFrom?: string;
  /** 全何話か・連続で何クールか（公式や信頼できる記事で確かめたときだけ） */
  episodes?: number;
  cours?: number;
  broadcast?: string;
  streamStart?: string;
  /** 最新話の期間限定無料配信（ABEMA・TVerなど） */
  free?: string[];
  /** 毎週の配信（最速・独占・先行の配信を優先して書く） */
  stream?: Stream[];
  notes?: string[];
};
export type Official = {
  title?: string;
  en?: string;
  kana?: string;
  type?: string;
  basedOn?: { id: string; title: string }[];
  officialSite?: string;
  officialX?: string;
  seasons?: Season[];
  cast?: { role: string; name: string }[];
  staff?: { role: string; name: string }[];
  updates?: { date: string; text: string }[];
  checkedAt: string;
  sources: { name: string; url: string }[];
};

const works = (officialData as { works: Record<string, Official> }).works;
export const officialOf = (w: CatalogWork): Official | null => works[w.id] ?? (w.officialKey ? works[w.officialKey] ?? null : null);

// 日本時間の今日
const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
/** 未来の放送か。月だけ・年だけの日付は、その月・年が終わるまで「予定」とみなす */
export const isFuture = (start?: string) => {
  if (!start) return false;
  const t = today();
  return start.length >= 10 ? start > t : start > t.slice(0, start.length) || start === t.slice(0, start.length);
};
export const isOnAir = (s: Season) => !!s.start && !isFuture(s.start) && (!s.end || s.end >= today());

const wd = ['日', '月', '火', '水', '木', '金', '土'];
/** "2026-10-02" → 2026年10月2日（金）、"2027-04" → 2027年4月、"2027" → 2027年 */
export const dateText = (s?: string) => {
  if (!s) return '未発表';
  const [y, m, d] = s.split('-').map(Number);
  if (!m) return `${y}年`;
  if (!d) return `${y}年${m}月`;
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y}年${m}月${d}日（${wd[day]}）`;
};
/** 放送の季節：1〜3月=冬、4〜6月=春、7〜9月=夏、10〜12月=秋 */
export const seasonKey = (s?: string) => {
  if (!s) return { key: '9999-9', label: '時期未定' };
  const [y, m] = s.split('-').map(Number);
  if (!m) return { key: `${y}-9`, label: `${y}年（時期未定）` };
  const q = Math.floor((m - 1) / 3);
  return { key: `${y}-${q}`, label: `${y}年${['冬', '春', '夏', '秋'][q]}（${q * 3 + 1}月〜）` };
};

export type ScheduleRow = {
  work: CatalogWork;
  title: string;
  start?: string;
  broadcast?: string;
  services: string[];
  isNew: boolean;
};

/** 放送予定・放送中の一覧（公式で確認した期＋Wikidataの未来の作品） */
export const schedule = () => {
  const upcoming: ScheduleRow[] = [];
  const onAir: ScheduleRow[] = [];
  const seen = new Set<string>();
  const recent = new Date(Date.now() - 14 * 86400 * 1000).toISOString().slice(0, 10);
  for (const w of catalog) {
    const o = officialOf(w);
    const av = availability[w.id];
    const services = av ? Object.keys(av.services) : [];
    const isNew = !!o?.updates?.some((u) => u.date >= recent);
    for (const s of o?.seasons ?? []) {
      const title = s.label && !w.title.includes(s.label) ? `${w.title} ${s.label}` : w.title;
      const row = { work: w, title, start: s.start, broadcast: s.broadcast, services, isNew };
      if (isFuture(s.start) || !s.start) upcoming.push(row);
      else if (isOnAir(s) && s.start >= new Date(Date.now() - 200 * 86400 * 1000).toISOString().slice(0, 10)) onAir.push(row);
      seen.add(w.id);
    }
    if (!seen.has(w.id) && w.start && isFuture(w.start)) {
      const start = w.start.endsWith('-01-01') ? w.start.slice(0, 4) : w.start.slice(0, 7);
      upcoming.push({ work: w, title: w.title, start, services, isNew });
    }
  }
  const byStart = (a: ScheduleRow, b: ScheduleRow) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.title.localeCompare(b.title, 'ja');
  return { upcoming: upcoming.sort(byStart), onAir: onAir.sort(byStart) };
};

/** 新着ニュース（公式で確認した更新、新しい順） */
export const news = (limit = 10) =>
  catalog
    .flatMap((w) => (officialOf(w)?.updates ?? []).map((u) => ({ ...u, work: w })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
