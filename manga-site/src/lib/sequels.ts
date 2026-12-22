// 続編（次の期）の発表状況（sequels.json）。/<slug>/next/「◯◯ 3期はいつ？」ページに使う
import sequelData from '../data/sequels.json';
import { animeOf, franchises, type Franchise } from './franchise';
import { availability } from './catalog';
import { vodInfo, vodOrder } from './anime';
import { officialOf, isFuture, dateText, type Season } from './official';

export type Sequel = {
  /** 次の期の番号（3期なら 3） */
  next: number;
  /** 続編の呼び方を変えたいとき（「最終章」「第2部」など）。無ければ「{next}期」 */
  label?: string;
  status: 'unannounced' | 'announced' | 'dated';
  /** 制作決定などが発表された日 "2026-09-28" */
  announcedAt?: string;
  /** 放送・公開時期 "2027-04" / "2027-04-06" / "2027"（dated のとき）。season を書いたら不要 */
  start?: string;
  /** 放送局・配信など一言（公式どおりの事実だけ）。season を書いたら不要 */
  broadcast?: string;
  /** official.json の期の label（「第2期」「Season2」など）。書くと放送日・放送局・配信先を official.json から読む */
  season?: string;
  /** 次の期でアニメになる編の名前（公式の呼び方） */
  arc?: string;
  /** 次の期の内容を1〜2文（自分の言葉で。公式の文章は写さない） */
  story?: string;
  /** 主題歌「歌手「曲名」」 */
  op?: string;
  ed?: string;
  /** 次の期から新しく登場する人物と声優（発表記事で「新キャスト」とわかるものだけ） */
  newCast?: { role: string; name: string }[];
  /** アニメが原作のどこまでか（わかるときだけ）。例 { volume: 7, note: "第60話まで" }。巻の途中で終わるときは midway: true */
  coveredTo?: { volume: number; note?: string; midway?: boolean };
  /** これまでの期（放送順）。Wikidata で期が別作品になっていない作品のために手で書く */
  seasons?: { label: string; start: string; episodes?: number }[];
  checkedAt: string;
  sources: { name: string; url: string }[];
};

/** official.json で見つけた次の期（放送局・配信先つき） */
export type SequelOnAir = {
  season: Season;
  site?: string;
  /** 配信サービス名（先行・最速・独占は tag つき） */
  services: { name: string; tag?: string }[];
  more: number;
  /** 配信先のうち、無料体験があるサービスのキー（ボタン用、上から2つ） */
  trialKeys: string[];
};

const raw = (sequelData as { works: Record<string, Sequel> }).works;

const onAirIn = (f: Franchise, s: Sequel): SequelOnAir | null => {
  if (!s.season) return null;
  for (const w of animeOf(f)) {
    const o = officialOf(w);
    const season = o?.seasons?.find((x) => x.label === s.season);
    if (!season) continue;
    const av = availability[w.id] as { services: Record<string, string>; others?: string[]; note?: string } | undefined;
    // 配信先のメモが次の期のものだと書いてあるときだけ使う（「第3期」のメモは「第3期 第2クール」でも使う）
    const noted = av?.note?.match(/^(.+?)の配信先です/)?.[1];
    const ok = !!noted && (s.season.includes(noted) || noted.includes(s.season));
    const tagOf = (k: string) => season.stream?.find((x) => x.service === k)?.tag ?? av?.services[k]?.match(/最速|独占|先行/)?.[0];
    const list = ok
      ? [
          ...vodOrder.filter((k) => av!.services[k] && !av!.services[k].includes('レンタル')).map((k) => ({ name: vodInfo[k].name, tag: tagOf(k) })),
          ...(av!.others ?? []).map((n) => ({ name: n.replace(/（.*）$/, ''), tag: undefined as string | undefined })),
        ].sort((a, b) => Number(!!b.tag) - Number(!!a.tag))
      : [];
    return { season, site: o!.officialSite, services: list.slice(0, 8), more: Math.max(0, list.length - 8), trialKeys: ok ? vodOrder.filter((k) => av!.services[k] && !av!.services[k].includes('レンタル') && vodInfo[k]?.trial).sort((a, b) => Number(!!tagOf(b)) - Number(!!tagOf(a))).slice(0, 2) : [] };
  }
  return null;
};

// キーは作品の親ページのキー（原作のWikidata ID）か、その作品のアニメのどれかのWikidata ID（/<slug>/anime/ の #Q数字）
const cache = new Map<string, Sequel | null>();
export const sequelOf = (f: Franchise): Sequel | null => {
  if (cache.has(f.key)) return cache.get(f.key)!;
  const s = raw[f.key] ?? f.anime.map((id) => raw[id]).find(Boolean) ?? null;
  const o = s ? onAirIn(f, s)?.season : null;
  // 放送日・放送局は official.json を優先（毎日2回の確認で直るので、ここに古い日付が残らない）
  const v = s && o ? { ...s, start: o.start ?? s.start, broadcast: o.broadcast ?? s.broadcast } : s;
  cache.set(f.key, v);
  return v;
};
export const sequelOnAir = (f: Franchise): SequelOnAir | null => { const s = sequelOf(f); return s ? onAirIn(f, s) : null; };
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
/** 「1月18日」「10月」「2027年」 */
export const shortDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return day ? `${m}月${day}日` : m ? `${y}年${m}月` : `${y}年`;
};
/** もう始まっているか */
export const hasStarted = (s: Sequel) => s.status === 'dated' && !!s.start && !isFuture(s.start);

/** 結論の1文 */
export const sequelAnswer = (s: Sequel) =>
  s.status === 'dated'
    ? hasStarted(s)
      ? `${sequelLabel(s)}は${dateText(s.start)}に放送が始まりました。`
      : `${sequelLabel(s)}は${dateText(s.start)}から放送・配信予定です。`
    : s.status === 'announced'
    ? `${sequelLabel(s)}は制作決定。放送時期はまだ発表されていません。`
    : `${sequelLabel(s)}はまだ発表されていません。`;
export const statusText = (s: Sequel) =>
  s.status === 'dated' ? (hasStarted(s) ? '放送が始まりました' : (s.start?.length ?? 0) >= 10 ? `${shortDate(s.start!)}放送開始` : '放送時期が決定') : s.status === 'announced' ? '制作決定（時期は未発表）' : '未発表';
