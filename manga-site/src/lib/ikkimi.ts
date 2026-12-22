// 無料イッキ見カレンダー（/anime/ikkimi/）と、無料体験リレー計算機（/muryo/）のデータ
import cfg from '../data/ikkimi.json';
import autoData from '../data/catalog/ikkimi.json';
import extraData from '../data/catalog/extra.json';
import { catalog, availability, type CatalogWork } from './catalog';
import { franchiseOfAnime, workHref } from './franchise';
import { vodInfo } from './anime';
import { pvOfWork, type Pv } from './pv';

export type IkkimiVideo = { id: string; label: string; published?: string };
export type IkkimiItem = {
  key: string;
  title: string;
  episodes?: string;
  channel: string;
  channelUrl: string;
  videos: IkkimiVideo[];
  start: string | null;
  end: string;
  checkedAt?: string;
  sources?: { name: string; url: string }[];
  auto?: boolean;
  /** 作品ページ（わかるときだけ） */
  href?: string | null;
  /** 全話の分数の目安（「全12話」のように全話がわかるときだけ） */
  minutes?: number | null;
  /** サムネイル：無料公開の動画（最新）→ 作品の公式PV の順 */
  thumb?: Pv | null;
};

const norm = (s: string) => s.replace(/[\s　・\-‐－〜～!！?？「」『』（）()]/g, '').toLowerCase();
const titled = catalog.filter((w) => norm(w.title).length >= 3).sort((a, b) => b.title.length - a.title.length);
/** タイトルに作品名が入っている一番長い作品の親ページ */
const workOf = (title: string) => {
  const t = norm(title);
  return titled.find((x) => t.includes(norm(x.title)) && franchiseOfAnime.get(x.id)) ?? null;
};
const hrefOf = (title: string) => {
  const w = workOf(title);
  return w ? workHref(franchiseOfAnime.get(w.id)!) : null;
};
const fullEpisodes = (s: string) => {
  const m = s.match(/全(\d+)話/);
  return m ? Number(m[1]) : null;
};

const all: IkkimiItem[] = [
  ...((cfg as { items: IkkimiItem[] }).items ?? []),
  ...((autoData as { items?: IkkimiItem[] }).items ?? []),
].map((x) => {
  const eps = fullEpisodes(x.episodes ?? x.videos.map((v) => v.label).join(' '));
  return {
    ...x,
    episodes: x.episodes ?? x.videos.map((v) => v.label).join('・'),
    href: hrefOf(x.title),
    minutes: eps ? eps * 24 : null,
    thumb: x.videos.length
      ? { id: x.videos[x.videos.length - 1].id, title: `無料公開 ${x.videos[x.videos.length - 1].label}`, channel: x.channel }
      : (() => { const w = workOf(x.title); return w ? pvOfWork(w) : null; })(),
  };
});

/** ビルド時点でまだ終わっていないもの（終了が近い順）。ブラウザでも終了をもう一度判定する */
export const ikkimiItems = () => all.filter((x) => new Date(x.end).getTime() > Date.now()).sort((a, b) => a.end.localeCompare(b.end));
export const ikkimiFetchedAt = (autoData as { fetchedAt?: string | null }).fetchedAt ?? null;
export const videoUrl = (x: IkkimiItem, v?: IkkimiVideo) => (v ? `https://www.youtube.com/watch?v=${v.id}` : x.channelUrl);

/** 日本時間の「12月25日（金）16:59」 */
export const endText = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600e3);
  const wd = '日月火水木金土'[d.getUTCDay()];
  const now = new Date(Date.now() + 9 * 3600e3);
  const y = d.getUTCFullYear() !== now.getUTCFullYear() ? `${d.getUTCFullYear()}年` : '';
  return `${y}${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${wd}）${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

// ---- 無料体験リレー計算機 ----
type AnimeExtra = { dur: number | null };
const extra = extraData as { anime: Record<string, AnimeExtra> };
/** 無料体験の日数（vod.json の trial から。「初月無料」はWeb登録の31日） */
export const trialDays = (k: string) => {
  const t = vodInfo[k]?.trial ?? '';
  const m = t.match(/(\d+)日/);
  if (m) return Number(m[1]);
  if (/初月|1か月|一か月/.test(t)) return 31;
  return 0;
};
export const trialServices = Object.keys(vodInfo).filter((k) => trialDays(k) > 0);

const minutesOf = (w: CatalogWork) => {
  const dur = extra.anime[w.id]?.dur ?? null;
  if (w.type === 'アニメ映画' || w.type === 'OVA') return dur;
  if (!w.episodes) return null;
  const per = dur && dur <= 60 ? dur : w.type === 'TVアニメ' ? 24 : null;
  return per ? w.episodes * per : null;
};
const watchable = (v: string) => !/レンタル|都度|課金|購入/.test(v);

/** 計算機で選べる作品：配信先を公式で確認した作品 */
export const relayWorks = () =>
  catalog
    .filter((w) => availability[w.id])
    .map((w) => {
      const a = availability[w.id];
      const f = franchiseOfAnime.get(w.id);
      return {
        id: w.id,
        title: w.title,
        note: a.note ?? '',
        href: f ? workHref(f) : null,
        episodes: w.episodes,
        minutes: minutesOf(w),
        services: Object.entries(a.services).filter(([k, v]) => trialServices.includes(k) && watchable(v)).map(([k]) => k),
        checkedAt: a.checkedAt,
      };
    })
    .filter((w) => w.services.length)
    .sort((a, b) => a.title.localeCompare(b.title, 'ja'));

// ---- 無料の一挙放送（ABEMA・ニコニコ生放送など。ikkimi.json の broadcasts） ----
export type Broadcast = {
  key: string;
  title: string;
  /** 何期・何話が対象か */
  parts: string;
  service: string;
  channel: string;
  /** 放送の開始（日本時間）。その回だけのURLがあれば url */
  slots: { start: string; label: string; url?: string }[];
  /** 最後の放送が終わる目安 */
  airEnd: string;
  /** 一覧から消す日時（放送後の無料期間が終わる日） */
  end: string;
  free: string;
  url: string;
  checkedAt: string;
  sources: { name: string; url: string }[];
  href?: string | null;
  thumb?: Pv | null;
};
/** まだ終わっていない一挙放送（始まるのが早い順）。ブラウザでも終了をもう一度判定する */
export const broadcasts = (): Broadcast[] =>
  ((cfg as { broadcasts?: Broadcast[] }).broadcasts ?? [])
    .filter((x) => new Date(x.end).getTime() > Date.now())
    .map((x) => { const w = workOf(x.title); return { ...x, href: hrefOf(x.title), thumb: w ? pvOfWork(w) : null }; })
    .sort((a, b) => a.slots[0].start.localeCompare(b.slots[0].start));
const jst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600e3);
/** 「12月26日（土）」 */
export const dayText = (iso: string) => { const d = jst(iso); return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${'日月火水木金土'[d.getUTCDay()]}）`; };
/** 「18:00」。0:00 は開始時刻が未発表の意味で使うので空にする */
export const timeText = (iso: string) => { const d = jst(iso); const t = `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`; return t === '0:00' ? '' : t; };
/** 12月10日〜1月10日は見出しに「年末年始」をつける */
export const isNewYear = () => { const d = jst(new Date().toISOString()); const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); return md >= 1210 || md <= 110; };
