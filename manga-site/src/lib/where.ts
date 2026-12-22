// 作品ページのいちばん上に出す「どこで見れる？」の答え（1行）。
// 公式ページで確認した配信（availability）だけを使い、確認できていない作品では何も出さない。
import { animeOf, richData, type Franchise } from './franchise';
import { availability, type CatalogWork } from './catalog';
import { vodInfo, vodOrder } from './anime';
import { officialOf, isFuture } from './official';
import { seasonHeadOf } from './season-head';

/** 1行に並べるサービスの数。残りは「ほか◯サービス」 */
const MAX = 3;

export type WhereAnswer = {
  /** 「U-NEXT」など（最大3つ） */
  services: string[];
  /** ほかに配信しているサービスの数（見放題とは限らない） */
  more: number;
  /** 「で見放題」「で配信予定」など */
  verb: string;
  /** サービス名の前につける言葉（「第1期は」「一部の作品は」など） */
  lead: string;
  /** どの作品・期の話か、いつ確認したか */
  scope: string[];
  /** もうすぐ始まる期の配信先を答えにしたか（すぐ上の「放送開始」の行と重ねないため） */
  fromSeason: boolean;
};

type Group = { title: string; label: string | null; services: Record<string, string>; others: string[]; checkedAt: string; future: boolean };

const md = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;
/** 「第1期の配信先です。」→「第1期」。1つの作品に複数の期があり、その期だけ確認できているとき */
const labelOf = (note?: string) => note?.match(/^(.+?)の配信先です/)?.[1] ?? null;

/** 確認した配信先が、まだ始まっていない期・作品のものか */
const futureOf = (w: CatalogWork, label: string | null) => {
  const seasons = officialOf(w)?.seasons ?? [];
  const s = label ? seasons.find((x) => x.label?.includes(label)) : seasons.length === 1 ? seasons[0] : undefined;
  return isFuture(s?.start ?? w.start ?? undefined);
};

const groupsOf = (f: Franchise): Group[] => {
  const rich = richData[f.slug];
  if (rich) {
    return rich.anime.seasons.map((s: any) => ({ title: s.title, label: null, services: s.availability, others: [], checkedAt: rich.anime.checkedAt, future: false }));
  }
  return animeOf(f).flatMap((w) => {
    const av = availability[w.id];
    if (!av || av.none) return [];
    const label = labelOf(av.note);
    return [{ title: w.title, label, services: av.services, others: (av.others ?? []).map((x) => x.replace(/（.*）$/, '')), checkedAt: av.checkedAt, future: futureOf(w, label) }];
  });
};

export const whereAnswerOf = (f: Franchise): WhereAnswer | null => {
  const every = groupsOf(f);
  const now = every.filter((g) => !g.future);
  // もうすぐ始まる・始まったばかりの期は、その期の配信先を答えにする。
  // ただし、いま見られる作品を確認できていれば、放送前はそちらを答えにする（ONE PIECE など）
  const sh = seasonHeadOf(f);
  if (sh?.services.length && !(sh.future && now.length)) {
    return { services: sh.services, more: sh.more, verb: sh.future ? 'で配信予定' : 'で配信中', lead: sh.label ? `${sh.label}は` : '', scope: [], fromSeason: true };
  }
  // 劇場公開の作品など、放送開始の行でも配信先を出していないものは出さない
  if (sh && !now.length) return null;
  const groups = now.length ? now : every;
  if (!groups.length) return null;

  const flat = (k: string) => groups.filter((g) => g.services[k]?.includes('見放題')).length;
  const listed = vodOrder.filter((k) => groups.some((g) => /見放題|配信|レンタル|課金/.test(g.services[k] ?? '')));
  const full = listed.filter((k) => flat(k) === groups.length);
  // 全部は見放題でないときは、見放題の作品が多いサービスから
  const part = listed.filter((k) => flat(k) > 0).sort((a, b) => flat(b) - flat(a));
  const rentalOnly = (k: string) => groups.every((g) => !g.services[k] || /レンタル|課金/.test(g.services[k]));
  const stream = listed.filter((k) => !rentalOnly(k));
  const others = [...new Set(groups.flatMap((g) => g.others))];
  const name = (k: string) => vodInfo[k].name;

  const [names, verb, lead] = !now.length ? [[...listed.map(name), ...others], 'で配信予定', '']
    : full.length ? [full.map(name), 'で見放題', '']
    : part.length ? [part.map(name), 'で見放題', '一部の作品は']
    : stream.length ? [stream.map(name), 'で配信中', '']
    : others.length ? [others, 'で配信中', '']
    : [listed.map(name), 'でレンタル', ''];
  if (!names.length) return null;
  // 確認できたのが1作品・1つの期だけなら、その名前を頭につける
  const only = groups.length === 1 ? groups[0] : null;
  const target = only?.label ? `${only.label}は` : only && only.title !== f.title ? `『${only.title}』は` : lead;
  const services = names.slice(0, MAX);

  // 確認できた範囲を書く（1作品だけ確認できているのに、シリーズ全部が見られるように読めないように）
  const total = richData[f.slug] ? groups.length : animeOf(f).filter((w) => !isFuture(w.start ?? undefined)).length;
  const range = total <= 1 ? '' : groups.length >= total ? `全${groups.length}作品を確認` : `全${total}作品中${groups.length}作品を確認`;
  const checkedAt = groups.map((g) => g.checkedAt).sort()[0];
  return {
    services,
    more: new Set([...listed.map(name), ...others]).size - services.length,
    verb,
    lead: target,
    scope: [range, `${md(checkedAt)}時点`].filter(Boolean),
    fromSeason: false,
  };
};
