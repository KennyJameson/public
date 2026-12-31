// どのページにどんなOGP画像を付けるか（indexしている作品ページ・ニュース・季節・ランキング）。/og/<id>.png
import { franchises, indexableParent, readyAnime, bestVodOf, vodGroupsOf, animeOf, type Franchise } from './franchise';
import { vodInfo, vodOrder } from './anime';
import { officialOf } from './official';
import { parentLastmod } from './lastmod';
import { latestOf, hasLatestPage } from './latest';
import { sequelOf, sequelLabel, statusText, ymdLabel, hasStarted } from './sequels';
import { dateLabel } from './offers';
import { seasonHeadOf } from './season-head';
import { newsItems, type NewsItem } from './news';
import { newsEnItems, enDate, type NewsEnItem } from './news-en';
import { seasonPages, seasonLabel } from './season';
import { vodStats } from './season-vod';
import { rankRows, rankingSeason, rankingUpdatedAt } from './ranking';
import { createHash } from 'node:crypto';
import type { OgCard } from './og';
import { guides, guideTotals } from './guides';
import { hm } from './extras';
import christmas from '../data/christmas.json';
import nakeru from '../data/nakeru.json';
import hajimete from '../data/hajimete.json';
import kanketsu from '../data/kanketsu.json';
import subsc from '../data/subsc.json';
import unsei from '../data/unsei-2027.json';
import titleLength from '../data/title-length.json';
import gyaku from '../data/gyaku-ninki.json';
import kusuriya from '../data/kusuriya-naze.json';
import freeManga from '../data/free-manga/2027-winter.json';

const checked = (d: string | null | undefined) => (d ? `${dateLabel(d)}に確認` : undefined);
const names = (keys: string[]) => keys.map((k) => vodInfo[k]?.name).filter(Boolean).join('・');

const parentCard = (f: Franchise): OgCard => {
  const best = bestVodOf(f, vodOrder);
  const checkedVod = vodGroupsOf(f).length > 0;
  const stream = animeOf(f).flatMap((w) => officialOf(w)?.seasons ?? []).flatMap((s) => s.stream ?? []).find((x) => x.day && x.time);
  const chips: OgCard['chips'] = [];
  // 放送開始の前後だけ、ページのタイトルと同じく「第2期・1月18日放送開始」を出す
  const sh = seasonHeadOf(f);
  if (sh && !sh.derived) {
    chips.push({ text: `${sh.short} ${sh.verb === '開始' ? 'スタート' : sh.verb === '公開' ? '公開' : `${sh.verb}開始`}`, tone: 'orange' });
    if (sh.services.length) chips.push({ text: `配信 ${sh.services.slice(0, 2).join('・')}${sh.services.length + sh.more > 2 ? ' ほか' : ''}` });
    return { kicker: sh.future ? 'いつから？放送日・配信先' : '放送日・配信先', title: sh.name, chips, date: checked(parentLastmod(f)) };
  }
  if (best.length) chips.push({ text: `見放題 ${names(best)}` });
  if (stream) chips.push({ text: `毎週${stream.day}曜 ${stream.time}〜`, tone: 'orange' });
  return { kicker: checkedVod ? 'どこで見れる？配信まとめ' : f.mangaOnly ? '漫画の作品情報' : 'あらすじと作品情報', title: f.title, chips, date: checked(parentLastmod(f)) };
};
const nextCard = (f: Franchise): OgCard => {
  const s = sequelOf(f)!;
  return { kicker: '続編情報', title: `${f.title}\n${sequelLabel(s)}はいつ？`, chips: [{ text: s.status === 'dated' ? `${ymdLabel(s.start)}${hasStarted(s) ? '放送開始' : 'から放送予定'}` : statusText(s), tone: 'orange' }], date: checked(s.checkedAt) };
};
const latestCard = (f: Franchise): OgCard => {
  const l = latestOf(f)!;
  const m = l.series[0];
  return { kicker: '最新刊は何巻？', title: f.title, chips: [{ text: `最新刊 ${m.latest.vol}巻`, tone: 'orange' }], date: checked(l.checkedAt) };
};

const clip = (s: string, n: number) => ([...s].length > n ? `${[...s].slice(0, n - 1).join('')}…` : s);
const newsCard = (n: NewsItem): OgCard => ({ kicker: 'アニメニュース', title: `${n.subject.replace(/^TVアニメ(?=『)/, '')}\n${n.short}`, chips: [{ text: n.tag, tone: 'orange' }], date: checked(n.checkedAt) });
const newsEnCard = (e: NewsEnItem): OgCard => ({ kicker: 'Anime news from Japan', title: e.title, chips: [{ text: e.tag, tone: 'orange' }], date: enDate(e.ja.date) });
const seasonCard = (p: ReturnType<typeof seasonPages>[number]): OgCard => {
  const confirmed = p.rows.filter((r) => r.confirmed);
  const top = vodStats(p.rows, p.y, p.q).stats[0];
  return {
    kicker: '放送日・配信サービスまとめ',
    title: `${seasonLabel(p.y, p.q)}アニメ一覧`,
    chips: [{ text: `全${p.rows.length}作品`, tone: 'orange' }, ...(top && top.works.length >= 10 ? [{ text: `${top.name} ${top.works.length}作品` }] : [])],
    date: checked(confirmed.map((r) => officialOf(r.work)?.checkedAt ?? '').sort().pop()),
  };
};
const rankingCard = (): OgCard | null => {
  const s = rankingSeason();
  const list = s ? rankRows(s.rows) : [];
  if (!s || list.length < 5) return null;
  const day = rankingUpdatedAt ? new Date(new Date(rankingUpdatedAt).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : null;
  return {
    kicker: '毎日更新',
    title: `${seasonLabel(s.y, s.q)}アニメ\n${s.preview ? '期待度' : '人気'}ランキング`,
    chips: list.slice(0, 3).map((x) => ({ text: `${x.rank}位 ${clip(x.row.title.replace(/[〜～].*$/, ''), 16)}`, tone: x.rank === 1 ? 'orange' as const : 'teal' as const })),
    date: day ? `${dateLabel(day)}更新` : undefined,
  };
};

const buildCards = (): { id: string; card: OgCard }[] => {
  const out: { id: string; card: OgCard }[] = [];
  for (const f of franchises) {
    if (indexableParent(f) || readyAnime(f)) out.push({ id: f.slug, card: parentCard(f) });
    if (sequelOf(f)) out.push({ id: `${f.slug}-next`, card: nextCard(f) });
    if (hasLatestPage(f)) out.push({ id: `${f.slug}-saishinkan`, card: latestCard(f) });
  }
  for (const n of newsItems) out.push({ id: `news-${n.slug}`, card: newsCard(n) });
  for (const e of newsEnItems) out.push({ id: `en-news-${e.slug}`, card: newsEnCard(e) });
  for (const p of seasonPages()) out.push({ id: `season-${p.slug}`, card: seasonCard(p) });
  const rk = rankingCard();
  if (rk) out.push({ id: 'anime-ranking', card: rk });
  for (const g of guides) {
    const t = guideTotals(g);
    const time = t.main ? [{ text: `合計 約${hm(Math.round(t.main / 60) * 60 || t.main)}`, tone: 'orange' as const }] : [];
    out.push({ id: `guide-${g.slug}`, card: { kicker: g.type === 'nanjikan' ? '全話見ると何時間？' : 'アニメの見る順番', title: `${g.name}\n${g.type === 'nanjikan' ? '全話で何時間？' : 'どの順番で見る？'}`, chips: [...time, ...(t.episodes ? [{ text: `全${t.episodes}話` }] : [])], date: checked(g.checkedAt) } });
  }
  out.push({ id: 'anime-christmas', card: { kicker: '今見られる配信先つき', title: `クリスマスに見たい\nアニメ映画${christmas.films.length}選`, chips: [{ text: '東京ゴッドファーザーズ', tone: 'orange' }, { text: '涼宮ハルヒの消失' }], date: checked(christmas.checkedAt) } });
  out.push({ id: 'anime-nakeru', card: { kicker: `アンケート${nakeru.surveys.length}回を数えた`, title: `泣けるアニメ\nおすすめ${nakeru.works.length}選`, chips: nakeru.works.slice(0, 2).map((w, i) => ({ text: clip(w.title, 16), tone: i ? 'teal' as const : 'orange' as const })), date: checked(nakeru.countedAt) } });
  out.push({ id: 'anime-hajimete', card: { kicker: '好みのジャンルで選べる', title: `まず見るべき\nアニメ${hajimete.works.length}選`, chips: hajimete.works.slice(0, 2).map((w, i) => ({ text: clip(w.title, 16), tone: i ? 'teal' as const : 'orange' as const })), date: checked(hajimete.countedAt) } });
  out.push({ id: 'anime-kanketsu', card: { kicker: '賞をとった作品だけ', title: `1クールで完結する\n名作アニメ${kanketsu.works.length}選`, chips: kanketsu.works.slice(0, 2).map((w, i) => ({ text: clip(w.title, 16), tone: i ? 'teal' as const : 'orange' as const })), date: checked(kanketsu.countedAt) } });
  out.push({ id: 'anime-subsc', card: { kicker: '作品数と月額で比べた', title: 'アニメが多い\nサブスクはどこ？', chips: [{ text: 'dアニメストア', tone: 'orange' }, { text: 'DMM TV・U-NEXT', tone: 'teal' }], date: checked(subsc.checkedAt) } });
  out.push({ id: 'anime-unsei-2027', card: { kicker: `5つの占いで${unsei.candidates}人を計算`, title: '2027年、一番運がいい\n“かもしれない”アニメキャラ', chips: unsei.chars.slice(0, 2).map((c) => ({ text: `${c.rank}位 ${c.name}`, tone: c.rank === 1 ? 'orange' as const : 'teal' as const })), date: checked(unsei.checkedAt) } });
  const tl = titleLength.periods;
  const [tl0, tl1] = [tl[0].mean, tl[tl.length - 1].mean];
  out.push({ id: 'anime-title-length', card: { kicker: `TVアニメ${titleLength.total.toLocaleString('ja-JP')}本を数えた`, title: `アニメの題名は60年で\n${(tl1 / tl0).toFixed(1)}倍の長さに`, chips: [{ text: `1960年代 ${tl0}文字`, tone: 'teal' }, { text: `いま ${tl1}文字`, tone: 'orange' }], date: checked('2026-12-25') } });
  out.push({ id: 'anime-kusuriya-naze', card: { kicker: '部数・ファン層・お金で調べた', title: '薬屋のひとりごとは\nなぜ流行った？', chips: [{ text: `40代以上の女性 ${kusuriya.fans[2].share}%`, tone: 'orange' }, { text: `ファン 月${kusuriya.fans[2].total}万人`, tone: 'teal' }], date: checked(kusuriya.checkedAt) } });
  const gk = [...gyaku.works].sort((a, b) => a.en / a.ja - b.en / b.ja);
  const [gj, go] = [gk[0], gk[gk.length - 1]];
  out.push({ id: 'anime-gyaku-ninki', card: { kicker: `有名な${gyaku.works.length}作品の数字を比べた`, title: '日本と海外で\n人気が真逆のアニメ12選', chips: [{ text: `${gj.t} 日本で${(gj.ja / gj.en).toFixed(1)}倍`, tone: 'orange' }, { text: `${go.t} 海外で${(go.en / go.ja).toFixed(1)}倍`, tone: 'teal' }], date: checked(gyaku.checkedAt) } });
  out.push({ id: `free-manga-${freeManga.season}`, card: { kicker: '公式の漫画アプリで', title: '冬アニメの原作漫画\nいま無料で読める作品', chips: [{ text: '何話まで無料？', tone: 'orange' }, { text: 'いつまで？' }], date: checked(freeManga.checkedAt) } });
  return out;
};
let cards: ReturnType<typeof buildCards> | null = null;
export const ogCards = () => (cards ??= buildCards());
let paths: Map<string, string> | null = null;
/** 画像のパス。?v= は中身から作る（X・LINE は画像URLごとに覚えるので、日付や順位が変わったら新しい画像を読んでもらう） */
export const ogPath = (id: string): string | undefined =>
  (paths ??= new Map(ogCards().map((c) => [c.id, `/og/${c.id}.png?v=${createHash('sha1').update(JSON.stringify(c.card)).digest('hex').slice(0, 8)}`]))).get(id);
/** ページから使う：画像があればそのパス、無ければ undefined（サイト共通の画像になる） */
export const ogPathOf = (f: Franchise, kind: 'parent' | 'next' | 'saishinkan') =>
  ogPath(kind === 'parent' ? f.slug : `${f.slug}-${kind}`);
