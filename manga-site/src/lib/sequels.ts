// 続編（次の期）の発表状況（sequels.json）。/<slug>/next/「◯◯ 3期はいつ？」ページに使う
import sequelData from '../data/sequels.json';
import { franchises, type Franchise } from './franchise';

export type Sequel = {
  /** 次の期の番号（3期なら 3） */
  next: number;
  /** 続編の呼び方を変えたいとき（「最終章」「第2部」など）。無ければ「{next}期」 */
  label?: string;
  status: 'unannounced' | 'announced' | 'dated';
  /** 制作決定などが発表された日 "2026-09-28" */
  announcedAt?: string;
  /** 放送・公開時期 "2027-04" / "2027-04-06" / "2027"（dated のとき） */
  start?: string;
  /** 放送局・配信など一言（公式どおりの事実だけ） */
  broadcast?: string;
  /** アニメが原作のどこまでか（わかるときだけ）。例 { volume: 7, note: "第60話まで" } */
  coveredTo?: { volume: number; note?: string };
  /** これまでの期（放送順）。Wikidata で期が別作品になっていない作品のために手で書く */
  seasons?: { label: string; start: string; episodes?: number }[];
  checkedAt: string;
  sources: { name: string; url: string }[];
};

const works = (sequelData as { works: Record<string, Sequel> }).works;
// キーは作品の親ページのキー（原作のWikidata ID）か、その作品のアニメのどれかのWikidata ID（/<slug>/anime/ の #Q数字）
export const sequelOf = (f: Franchise): Sequel | null => works[f.key] ?? f.anime.map((id) => works[id]).find(Boolean) ?? null;
export const hasSequelPage = (f: Franchise) => !!sequelOf(f);
export const sequelHref = (f: Franchise) => `/${f.slug}/next/`;
export const sequelLabel = (s: Sequel) => s.label ?? `${s.next}期`;
export const sequelFranchises = () => franchises.filter(hasSequelPage);

/** "2027-04-06" → 2027年4月6日、"2027-04" → 2027年4月、"2027" → 2027年 */
export const ymdLabel = (d?: string | null) => {
  if (!d) return '未発表';
  const [y, m, day] = d.split('-').map(Number);
  return day ? `${y}年${m}月${day}日` : m ? `${y}年${m}月` : `${y}年`;
};

/** 結論の1文 */
export const sequelAnswer = (s: Sequel) =>
  s.status === 'dated'
    ? `${sequelLabel(s)}は${ymdLabel(s.start)}から放送・配信予定です。`
    : s.status === 'announced'
    ? `${sequelLabel(s)}は制作決定。放送時期はまだ発表されていません。`
    : `${sequelLabel(s)}はまだ発表されていません。`;
export const statusText = (s: Sequel) =>
  s.status === 'dated' ? `放送時期が決定` : s.status === 'announced' ? '制作決定（時期は未発表）' : '未発表';
