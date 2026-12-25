// 作品ページの「くわしい中身」（年表・編の表・新旧のちがい・近い作品・質問）。
// 1作品1ファイル：src/data/deep/<作品ページの slug>.json。手で調べて書いた作品だけに出る。
import type { GuideChart, GuideTable } from './guides';
import type { Faq } from './work-faq';
import { availability, type CatalogWork } from './catalog';
import { animeOf, animeFranchises, type Franchise } from './franchise';
import { vodInfo, vodOrder, isPaid } from './anime';

export type DeepSection = {
  h: string;
  body: string[];
  /** 年表。when は「1988年3月」のような短い言葉 */
  timeline?: { when: string; text: string }[];
  chart?: GuideChart;
  table?: GuideTable;
  after?: string[];
};
/** 期ごとの配信先（SeasonWhere.astro）。公式ページで確かめたサービスだけを書く */
export type SeasonWhere = {
  h: string;
  body: string[];
  /** flat=見放題 / only=見放題がそこだけ / pay=1話ごとの課金 / free=無料で見られる所と期限 */
  rows: { name: string; sub: string; flat: string[]; only?: boolean; pay?: string[]; free?: string }[];
  /** Prime Video での出方の説明。primeKind は確かめられた時だけ書く（3つの箱のうち、その箱に枠が付く） */
  prime: string;
  primeKind?: '会員だけで見られる' | '追加チャンネル' | '1話ごとの課金';
  /** ボタン。k は vod.json のキー、label は「第1期を」のように、サービス名の前に付ける言葉 */
  btns: { k: string; label: string }[];
  note?: string;
};
export type Deep = {
  where?: SeasonWhere;
  sections: DeepSection[];
  /** 配信ですぐ見られる近い作品。id はアニメのQ数字（配信を公式で確かめてある作品だけが表示される） */
  picks?: { h: string; lead: string; items: { slug: string; id: string; why: string }[] };
  faq?: Faq[];
  sources: { name: string; url: string }[];
  checkedAt: string;
};

const files = import.meta.glob<Deep>('../data/deep/*.json', { eager: true, import: 'default' });
export const deepOf = (f: Franchise): Deep | null => files[`../data/deep/${f.slug}.json`] ?? null;

export type DeepPick = { f: Franchise; work: CatalogWork; why: string; services: string[] };
/** 見放題を確認できているサービスを、報酬の出るリンクがあるものから並べる。1つも無い作品は出さない */
export const deepPicksOf = (d: Deep): DeepPick[] =>
  (d.picks?.items ?? []).flatMap((p) => {
    const f = animeFranchises.find((x) => x.slug === p.slug);
    const work = f && animeOf(f).find((w) => w.id === p.id);
    if (!f || !work) return [];
    const st = availability[p.id]?.services ?? {};
    const services = vodOrder.filter((k) => vodInfo[k] && st[k]?.includes('見放題')).sort((a, b) => Number(isPaid(b)) - Number(isPaid(a)));
    return services.length ? [{ f, work, why: p.why, services }] : [];
  });
