// 作品ページのいちばん上に出す「全何話？」の答え（1行）。
// 確かめた話数だけを使い、わからない作品・期には何も出さない（推測で埋めない）。使うデータは次の順：
//   1. episode-count.json（手で確かめた1期だけの作品）
//   2. 見る順番の期のデータ（season-order/・sequels.json・official.json の episodes / cours、Wikidataの期で合計が合ったもの）
//   3. catalog/episodes-run.json（Wikidata。話数と放送期間のつじつまが合う作品だけ。scripts/fetch-episodes.mjs）
import { animeOf, type Franchise } from './franchise';
import { officialOf, isFuture, type Season } from './official';
import { watchOrderRows, type OrderRow } from './watch-order';
import runData from '../data/catalog/episodes-run.json';
import handData from '../data/episode-count.json';

type Run = { episodes: number; start?: string; end?: string; cours?: number; seasons?: { episodes: number; start: string; end: string; cours?: number }[]; more?: boolean };
const runs = (runData as { works: Record<string, Run> }).works ?? {};
const hand = (handData as unknown as { works: Record<string, Run & { split?: boolean; checkedAt: string; sources: { name: string; url: string }[] }> }).works;

type Item = { work: string; label: string | null; title: string; episodes: number | null; cours: number | null; split: boolean; start: string; end?: string; future: boolean };

export type EpisodeAnswer = {
  /** 「全何話？」。話数が未発表でクールだけわかるときは「何クール？」 */
  q: string;
  /** 「第1期は」「『◯◯』は」など。無ければ空 */
  lead: string;
  /** 「全12話」 */
  main: string;
  /** 「1クール」「分割2クール」 */
  cours: string;
  /** 期ごとの話数・放送された時期 */
  sub: string[];
  /** 答えに出した作品のID（話数を答えた順）。サムネイルのPVを選ぶのに使う */
  works: string[];
};

const Q = '全何話？';
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const ym = (d: string) => `${Number(d.slice(0, 4))}年${Number(d.slice(5, 7))}月`;
const period = (a?: string, b?: string) => {
  if (!a || !b || a.length < 7) return '';
  if (a.slice(0, 7) === b.slice(0, 7)) return `${ym(a)}放送`;
  return `${ym(a)}〜${a.slice(0, 4) === b.slice(0, 4) ? `${Number(b.slice(5, 7))}月` : ym(b)}放送`;
};
const coursText = (n: number | null, split: boolean) => (n ? `${split ? '分割' : ''}${n}クール` : '');
/** 期ごとに確かめた話数にクールの記録が無いとき。10〜14話なら1クールとわかる（それ以上は分割かどうか決められないので書かない） */
const guess = (eps: number | null) => (eps && eps >= 10 && eps <= 14 ? 1 : null);

const itemOf = (r: OrderRow, only: boolean, seasons: Season[]): Item => {
  const base = { work: r.work, label: r.label, title: r.full, start: r.start, future: r.state === 'future' };
  // 期に分けていない行、または「第1期」とみなした行は、作品全体の話数がその行の話数になる
  if (!r.checked && (!r.label || only)) {
    const h = hand[r.work];
    const x = h ?? (runs[r.work]?.seasons ? undefined : runs[r.work]);
    // 公式情報に話数・クールがあれば先に使う（放送中・放送予定の作品）
    const s = !r.label && seasons.length === 1 ? seasons[0] : undefined;
    if (s?.episodes || s?.cours) return { ...base, episodes: s.episodes ?? null, cours: s.cours ?? guess(s.episodes ?? null), split: false, end: s.end };
    // 続編がもう始まっているのに期に分かれていない作品は、どの期の話数か決められないので出さない
    if (x && !(!h && !r.label && seasons.some((q) => q.label && !isFuture(q.start)))) return { ...base, episodes: x.episodes, cours: x.cours ?? null, split: !!h?.split, end: x.end };
    return { ...base, episodes: null, cours: null, split: false };
  }
  return r.checked
    ? { ...base, episodes: r.episodes, cours: r.cours ?? guess(r.episodes), split: false, end: r.end }
    : { ...base, episodes: null, cours: null, split: false };
};

export const episodeAnswerOf = (f: Franchise): EpisodeAnswer | null => {
  const rows = watchOrderRows(f).main.filter((r) => (r.kind === 'TVアニメ' || r.kind === 'Webアニメ') && !/総集[編篇]/.test(r.full));
  if (!rows.length) return null;
  const works = new Map(animeOf(f).map((w) => [w.id, w]));
  const groups = [...new Set(rows.map((r) => r.work))].map((id) => {
    const mine = rows.filter((r) => r.work === id);
    const seasons = officialOf(works.get(id)!)?.seasons ?? [];
    const past = mine.filter((r) => r.state !== 'future');
    const out: Item[] = [];
    // 見る順番では1行でも、期ごとの話数がわかる作品（Wikidataに期の項目がある）は、期に分けて答える
    const split = !hand[id] && mine.length === 1 && !mine[0].label && !seasons.some((q) => q.episodes || q.cours) ? runs[id]?.seasons : undefined;
    if (split) {
      const title = works.get(id)!.title;
      const one = split.length === 1 && !runs[id].more && !seasons.some((q) => q.label);
      return { title, items: split.map((x, i): Item => ({ work: id, label: one ? null : `第${i + 1}期`, title, episodes: x.episodes, cours: x.cours ?? null, split: false, start: x.start, end: x.end, future: false })) };
    }
    for (const r of mine) {
      const x = itemOf(r, past.length === 1 && past[0] === r && r.label === '第1期', seasons);
      // 「第1期 第1クール」と「第1期 第2クール」は、1つの期（分割2クール）にまとめる
      const cour = /第\s*(\d+)\s*クール/.exec(r.name ?? '');
      const prev = out.at(-1);
      if (prev && prev.label && prev.label === r.label && prev.future === x.future) {
        prev.episodes = prev.episodes && x.episodes ? prev.episodes + x.episodes : null;
        prev.split = !!cour && Number(cour[1]) >= 2;
        prev.cours = prev.episodes && prev.split ? Number(cour![1]) : null;
        prev.end = x.end;
        continue;
      }
      out.push(x);
    }
    return { title: works.get(id)!.title, items: out };
  });
  // シリーズ名と同じ題名の作品を答えにする。無ければ最初の作品（題名をつけて出す）
  const same = groups.filter((x) => x.title === f.title);
  const g = same[0] ?? groups[0];
  const labelled = g.items.some((x) => x.label);
  const year = (x: { items: Item[] }) => (same.length > 1 && same.includes(x as (typeof groups)[number]) ? `（${x.items[0].start.slice(0, 4)}年）` : '');
  // 前に作られた別のTVアニメがある作り直しは、いつからのシリーズかを書く（「『ベルセルク』（2016年〜）第1期〜第2期で」）
  const remade = labelled && groups.some((x) => x !== g && x.items[0].start < g.items[0].start);
  // 同じ題名のTVアニメが2つ以上あるとき（作り直しなど）は、全部の話数がわかるときだけ出す
  // 同じ年に同じ題名がある（二重に登録されている）ときも出さない
  if (same.length > 1 && (same.some((x) => x.items.length > 1 || !x.items[0].episodes) || new Set(same.map((x) => x.items[0].start.slice(0, 4))).size < same.length)) return null;
  const lead = remade ? `『${g.title}』（${g.items[0].start.slice(0, 4)}年〜）` : g.title !== f.title || (groups.length > 1 && !labelled) ? `『${g.title}』${year(g)}は` : '';
  // ほかのTVアニメの話数も、わかるものを2つまで添える
  const others = groups.filter((x) => x !== g && x.items.length === 1 && x.items[0].episodes && !x.items[0].future && x.title.length <= 24 && !(x.title.startsWith(`${f.title}・`)))
    .slice(0, 2).map((x) => `『${x.title}』${year(x)}全${x.items[0].episodes}話`);
  // これから始まるスピンオフなど（公式の話数・クールがわかるものだけ）
  const soon = groups.filter((x) => x !== g && x.items.length === 1 && x.items[0].future && (x.items[0].episodes || x.items[0].cours))
    .slice(0, 1).map((x) => `『${x.title}』は${x.items[0].episodes ? `全${x.items[0].episodes}話` : coursText(x.items[0].cours, false)}の予定`);

  const past = g.items.filter((x) => !x.future);
  const ids = [...new Set(g.items.map((x) => x.work))];
  if (g.items.length === 1) {
    const x = g.items[0];
    if (!x.episodes && !x.cours) return null;
    const c = coursText(x.cours, x.split);
    const airing = !x.future && (!x.end || x.end >= today()) && x.start.slice(0, 4) >= String(Number(today().slice(0, 4)) - 1);
    const sub = x.future ? '放送予定' : airing ? '放送中' : period(x.start, x.end);
    return { q: x.episodes ? Q : '何クール？', lead: x.label ? `${lead.replace(/は$/, '')}${x.label}は` : lead, main: x.episodes ? `全${x.episodes}話` : c, cours: x.episodes ? c : '', sub: [...(sub ? [sub] : []), ...others, ...soon], works: ids };
  }
  const name = (x: Item) => x.label ?? x.title;
  const next = g.items.filter((x) => x.future && (x.episodes || x.cours))
    .map((x) => ({ name: name(x), text: [x.episodes ? `全${x.episodes}話` : '', coursText(x.cours, x.split)].filter(Boolean).join('・') }));
  const known = past.filter((x) => x.episodes);
  if (!known.length) return next.length ? { q: /話/.test(next[0].text) ? Q : '何クール？', lead: `${lead}${next[0].name}は`, main: next[0].text, cours: '', sub: ['放送予定'], works: ids } : null;
  const sub2 = [...next.map((x) => `${x.name}は${x.text}の予定`), ...soon];
  const count = (x: Item) => (/クール/.test(name(x)) ? `${x.episodes}話` : `全${x.episodes}話`);
  const each = (x: Item) => `${name(x)} ${x.episodes}話${x.cours && !/クール/.test(name(x)) ? `（${coursText(x.cours, x.split)}）` : ''}`;
  // 最初の期から続けてわかる分は、合計を出す（「第1期〜第3期で全48話」）。作り直しなど、続きものではない名前のときは合計しない
  const until = past.findIndex((x) => !x.episodes);
  const run = until < 0 ? past : past.slice(0, until);
  if (run.length > 1 && !run.some((x) => /年版|クール/.test(name(x)))) {
    const sum = run.reduce((n, x) => n + x.episodes!, 0);
    // 期が多いときは、期ごとの話数は「見る順番」にまかせる
    return { q: Q, lead: `${lead}${name(run[0])}〜${name(run.at(-1)!)}で`, main: `全${sum}話`, cours: '', sub: [...(run.length <= 4 ? run.map(each) : []), ...sub2], works: ids };
  }
  const x = known.at(-1)!;
  return { q: Q, lead: `${lead.replace(/は$/, '')}${name(x)}は`, main: count(x), cours: /クール/.test(name(x)) ? '' : coursText(x.cours, x.split), sub: [...known.slice(0, -1).slice(-3).map(each), ...sub2], works: [...new Set([x.work, ...ids])] };
};

/** 季節の一覧に出す、その期の話数・クール（公式や信頼できる記事で確かめたものだけ）。「全12話（1クール）」「2クール」 */
export const seasonCountText = (s: { episodes?: number; cours?: number }): string => {
  const c = coursText(s.cours ?? guess(s.episodes ?? null), false);
  return s.episodes ? `全${s.episodes}話${c ? `（${c}）` : ''}` : c;
};
