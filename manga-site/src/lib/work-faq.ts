// 作品ページの「よくある質問」。どこで見れる・見る順番・◯期はいつ・原作の何巻から・好きな人におすすめ、の5つ。
// 答えは、ページの下にくわしく出している確認済みのデータだけから自動で作る。答えられない質問は出さない（推測で埋めない）。
import { animeOf, noVodCheckedAt, type Franchise } from './franchise';
import { vodInfo } from './anime';
import { officialOf, dateText } from './official';
import { seasonHeadOf } from './season-head';
import { sequelOf, sequelHref, sequelAnswer, sequelLabel, hasStarted } from './sequels';
import { rangeOf, lastRangeOf, nextReadOf, volumeText } from './source-range';
import { nextPicksOf } from './similar';
import { watchOrderRows, seasonNo, type OrderRow } from './watch-order';
import { whereAnswerOf } from './where';
import { rentalsOf, discas } from './rental';
import { episodeAnswerOf } from './episode-count';
import { guidesOf, guideHref } from './guides';
import { deepOf } from './deep';

export type Faq = { q: string; /** 答え。strong は太字にする所（本文の前後は before・after） */ before?: string; strong: string; after?: string; href: string; more: string };

/** 質問がこれより少ない作品には、欄そのものを出さない（すぐ上の1行と同じ中身だけになるため） */
const MIN = 3;
/** 見る順番を1行に並べる数。多い作品は「第1期から、放送された順」とだけ書く */
const MAX_ORDER = 4;
/** 1行に並べる文字数。題名が長い作品は並べない */
const MAX_LINE = 80;

/** 質問に書く作品名。副題つきの長い題名は、何度も出ると読みにくいので「〜」の前までにする */
const short = (t: string) => { const h = t.split(/\s*[〜～]/)[0]; return t.length > 20 && h.length >= 4 ? h : t; };
const md = (d: string) => `${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;
const VERB: Record<string, string> = { で見放題: 'で見放題です。', で配信予定: 'で配信予定です。', で配信中: 'で配信中です。', でレンタル: 'でレンタルできます。' };

const whereFaq = (f: Franchise): Faq | null => {
  const T = short(f.title);
  const a = whereAnswerOf(f);
  if (!a) {
    const at = noVodCheckedAt(f);
    const r = at ? rentalsOf(f)[0] : undefined;
    if (r) return { q: `『${T}』はどこで見れる？配信はある？`, before: '主な配信サービスでは見つかっていません。', strong: `${discas.name}の宅配レンタル`, after: `なら、DVDで見られます（${md(r.checkedAt)}時点）。`, href: '#where', more: '確認したサービスを見る' };
    return at ? { q: `『${T}』はどこで見れる？`, before: '主な配信サービスでは', strong: '見つかっていません', after: `（${md(at)}時点）。`, href: '#where', more: '確認した配信先を見る' } : null;
  }
  const total = a.services.length + a.more;
  const tail = VERB[a.verb] ?? `${a.verb}です。`;
  // 無料で見る方法：放送の前後は最新話の無料配信（公式で確認したもの）、それ以外は見放題のサービスの無料体験
  const sh = a.fromSeason ? seasonHeadOf(f) : null;
  const free = sh ? animeOf(f).flatMap((w) => officialOf(w)?.seasons ?? []).find((s) => s.start === sh.start && (s.label ?? null) === sh.label)?.free ?? [] : [];
  const trial = a.verb === 'で見放題' ? Object.values(vodInfo).find((v) => v.trial && a.services.includes(v.name)) : undefined;
  const freeText = free.length
    ? `${free.slice(0, 3).join('・')}では、最新話が期間限定で無料${sh!.future ? 'になります' : 'です'}。`
    : trial ? `${trial.name}には無料体験があります（${trial.trial}）。` : '';
  // 「見放題」のほかに、見放題とは限らないサービスもあるので、数は分けて書く
  const more = a.more > 0 ? (a.verb === 'で見放題' ? `ほか${a.more}サービスでも配信されています。` : '') : '';
  const names = a.services.join('・') + (a.more > 0 && a.verb !== 'で見放題' ? `など${total}サービス` : '');
  return { q: `『${T}』はどこで見れる？${freeText ? '無料で見れる？' : ''}`, before: a.lead, strong: names, after: `${tail}${more}${freeText}`, href: '#where', more: '配信先を見る' };
};

/** 番号はそろっていても、題名の違う続きの期が一覧に無い作品（To LOVEる は「ダークネス」が別の作品ページ）。順番は答えない */
const ORDER_GAP = new Set(['to-love-ru']);

/**
 * 見る順番。「この順です」と言い切るのは、第1期・第2期…と番号が抜けずにそろった作品だけ。
 * 劇場版や題名だけの作品がまざるときは、一覧に抜けがあっても気づけず、話がつながらない別作品も並ぶので、質問ごと出さない。
 * 話数は、確かめてあるもの（期ごとの確認済み、または上の「全何話？」の答えと同じ数字）だけ書く。
 */
/** 配信がある作品と無い作品がまざるシリーズで、配信が無いほう（『HUNTER×HUNTER』の1999年版など）の答え */
const rentalFaq = (f: Franchise): Faq | null => {
  const r = whereAnswerOf(f) ? rentalsOf(f).find((x) => x.label) : undefined;
  return r ? { q: `『${short(f.title)}』の${r.label}はどこで見れる？`, before: '主な配信サービスでは見つかっていません。', strong: `${discas.name}の宅配レンタル`, after: `なら、DVDで見られます（${md(r.checkedAt)}時点）。`, href: '#where', more: '確認したサービスを見る' } : null;
};

const orderFaq = (f: Franchise): Faq | null => {
  if (ORDER_GAP.has(f.slug)) return null;
  const { main, skip } = watchOrderRows(f);
  if (main.length < 2) return null;
  const q = `『${short(f.title)}』はどの順番で見ればいい？`;
  // すすめる順番の記事がある作品は、放送順と答えが食い違わないように、記事の答えにまかせる
  const guide = guidesOf(f).find((g) => g.type === 'junban');
  if (guide) return { q, strong: 'おすすめの見る順番', after: 'を、記事でくわしく説明しています。', href: guideHref(guide), more: '見る順番の記事を読む' };
  const nos = main.map((r) => (r.label && !/[〜～]/.test(r.label) ? seasonNo(r.label)?.n ?? null : null));
  // 同じ期が2行（クールや編で分かれる）のはよい。番号が飛ぶ・戻る・無いものは答えない
  const complete = nos[0] === 1 && nos.every((n, i) => n !== null && (i === 0 || n === nos[i - 1] || n === nos[i - 1]! + 1));
  if (!complete || main.some((r) => r.work !== main[0].work && r.full !== main[0].full)) return null;
  const link = { href: '#order', more: '見る順番を見る' };
  const known = episodeAnswerOf(f)?.main;
  const name = (r: OrderRow) => r.label!;
  const eps = (r: OrderRow) => (r.episodes && r.episodes > 1 && (r.checked || known === `全${r.episodes}話`) ? `（全${r.episodes}話）` : '');
  const kinds = [...new Set(skip.map((r) => r.skip))].join('・');
  const later = skip.length ? `${kinds}の${skip.length}作品は、見なくても話がつながります。` : '';
  const line = main.map((r) => `${name(r)}${eps(r)}`).join(' → ');
  if (main.length <= MAX_ORDER && line.length <= MAX_LINE && new Set(main.map(name)).size === main.length) return { q, before: '放送された順に、', strong: line, after: `です。${later}`, ...link };
  return { q, strong: `${main[0].label}から、放送された順`, after: `です。${later}`, ...link };
};

const sequelFaq = (f: Franchise): Faq | null => {
  const s = sequelOf(f);
  if (s) {
    const q = `『${short(f.title)}』の${sequelLabel(s)}はいつ？`;
    const link = { href: sequelHref(f), more: `${sequelLabel(s)}の情報を見る` };
    return s.status === 'dated'
      ? { q, strong: dateText(s.start), after: hasStarted(s) ? 'に放送が始まりました。' : 'から放送・配信予定です。', ...link }
      : { q, strong: sequelAnswer(s), ...link };
  }
  const sh = seasonHeadOf(f);
  if (!sh?.label || sh.derived) return null;
  return { q: `『${short(f.title)}』の${sh.label}はいつ？`, strong: sh.when, after: sh.future ? 'です。' : 'しました。', href: '#onair', more: '放送・配信の情報を見る' };
};

const rangeFaq = (f: Franchise): Faq | null => {
  const r = rangeOf(f);
  const last = lastRangeOf(f);
  if (!r || !last) return null;
  const read = nextReadOf(r, last);
  return {
    q: 'アニメの続きは、原作の何巻から読めばいい？',
    strong: `${read.title ? `『${read.title}』の` : ''}${read.volume}巻から`,
    after: `です。${last.label}は${volumeText(last)}${last.chapter ? `（原作の${last.chapter.replace(/まで$/, '')}）` : ''}までです。`,
    href: '#map', more: '原作の何巻までかを見る',
  };
};

const similarFaq = (f: Franchise): Faq | null => {
  // おすすめと言い切る欄なので、「次に見るなら」より厳しく選ぶ：いちばん近い作品と、共通するテーマが2つとも同じ作品だけ
  const picks = nextPicksOf(f, 6).filter((p) => p.score > 0 && !p.f.mangaOnly);
  const themes = picks[0]?.reasons.filter((x) => !x.startsWith('同じ')) ?? [];
  if (themes.length < 2) return null;
  const list = picks.filter((p) => themes.every((t) => p.reasons.includes(t))).slice(0, 3);
  if (list.length < 2) return null;
  return {
    q: `『${short(f.title)}』が好きな人におすすめのアニメは？`,
    before: `「${themes[0]}」の作品なら、`,
    strong: list.map((p) => `『${p.f.title}』`).join(''),
    after: 'が近い作品です。', href: '#similar', more: '似た作品を見る',
  };
};

export const workFaqOf = (f: Franchise): Faq[] => {
  const list = [whereFaq(f), rentalFaq(f), ...(deepOf(f)?.faq ?? []), orderFaq(f), sequelFaq(f), rangeFaq(f), similarFaq(f)].filter((x): x is Faq => !!x);
  return list.length >= MIN ? list : [];
};
