// 検索で「◯◯ 全話 何時間」「◯◯ 見る順番」と調べる人向けの記事（/guide/<slug>/）。
// 1記事1ファイル：src/data/guides/<slug>.json。書き方と検査は scripts/check-guides.mjs の先頭。
import { hm } from './extras';
import type { Franchise } from './franchise';
import type { Pv } from './pv';

export type GuideEntry = {
  /** アニメのQ数字。書くと、作品ページの「見る順番」の話数もこの数字になる */
  id?: string;
  /** 公式チャンネルのPV。書かなければ id の作品のいちばん新しいPV */
  pv?: Pv;
  /** 「第1期」など */
  label?: string;
  title: string;
  kind: 'TV' | '映画' | 'OVA' | '配信' | '特番';
  year: string;
  episodes?: number;
  /** 1話の長さ（分）。映画と1本だけの作品は全体の長さ */
  minutes?: number;
  /** 1話の長さを公式で確認できず、目安で計算したとき */
  approx?: boolean;
  /** main＝本編、extra＝見なくても話がつながる作品 */
  group: 'main' | 'extra';
  note?: string;
  /** これから放送・公開。合計時間には入れない */
  future?: boolean;
};
export type GuideTable = { head: string[]; rows: string[][] };
export type Guide = {
  type: 'nanjikan' | 'junban';
  slug: string;
  keyword: string;
  /** 検索で使われる呼び名（「ワンピース」） */
  name: string;
  /** 作品ページの slug。配信の箱とリンクに使う */
  work?: string;
  works?: string[];
  title: string;
  h1: string;
  description: string;
  answer: { big?: string; lead: string; points: { q: string; a: string }[] };
  /** シリーズ全体の公式PV。先頭の3本が記事のいちばん上に並び、PVの無い行のサムネイルにも順番に使う */
  pvs: Pv[];
  entries: GuideEntry[];
  /** extra の表の見出し。無ければ「見なくても本編の話はつながる作品」 */
  extraTitle?: string;
  latest?: { title: string; text: string[]; items?: { date: string; text: string; url: string }[] };
  /** 作品ページの配信情報が、記事で扱うシリーズと合わない時だけ書く（「見るなら」の箱の代わりに出す） */
  watch?: { title: string; text: string[]; items: { name: string; url: string; /** 配信サービスのキー。書くと、報酬の出るリンクがある間はそのリンクになる（公式で配信を確かめた作品だけ） */ service?: string }[] };
  /** 原作の漫画がある作品だけ。続きや1巻を読む人向けの箱（vol は公式で確かめた巻。わからなければ1） */
  manga?: { title: string; slug?: string; vol: number; h: string; text: string };
  sections: { h: string; body: string[]; table?: GuideTable; list?: string[] }[];
  faq: { q: string; a: string }[];
  /** 計算の仮定や、数え方の注意 */
  notes: string[];
  related?: { href: string; text: string }[];
  sources: { name: string; url: string }[];
  checkedAt: string;
  updatedAt: string;
};

const files = import.meta.glob<Guide>('../data/guides/*.json', { eager: true, import: 'default' });
export const guides: Guide[] = Object.values(files).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.slug.localeCompare(b.slug));
export const guideHref = (g: Guide) => `/guide/${g.slug}/`;
export const guideWorks = (g: Guide) => [...new Set([g.work, ...(g.works ?? [])].filter((x): x is string => !!x))];
/** 作品ページから記事へのリンク用 */
export const guidesOf = (f: Franchise) => guides.filter((g) => guideWorks(g).includes(f.slug));

export const minutesOf = (e: GuideEntry) => (e.future || !e.minutes ? 0 : e.minutes * (e.episodes ?? 1));
export const guideTotals = (g: Guide) => {
  const sum = (l: GuideEntry[]) => l.reduce((s, e) => s + minutesOf(e), 0);
  const main = g.entries.filter((e) => e.group === 'main');
  const now = main.filter((e) => !e.future);
  return {
    main: sum(main),
    all: sum(g.entries),
    /** 本編の話数（映画などの1本ものは数えない） */
    episodes: now.reduce((s, e) => s + (e.episodes ?? 0), 0),
    /** 長さのわからない作品があると、合計は「わかる分だけ」になる */
    complete: now.every((e) => e.minutes),
    allComplete: g.entries.filter((e) => !e.future).every((e) => e.minutes),
  };
};
/** 文章の中の {main} {all} {n} を、表から計算した数字に置きかえる */
export const fillGuide = (g: Guide) => {
  const t = guideTotals(g);
  return (s: string) => s.replaceAll('{main}', `約${hm(t.main)}`).replaceAll('{all}', `約${hm(t.all)}`).replaceAll('{n}', String(t.episodes));
};
