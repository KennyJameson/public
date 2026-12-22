// 作品ページの独自コンテンツ（自動生成）
//   似ている作品・年表・作者の作品（年代順）・人気の推移・アニメ全話の視聴時間・全巻購入の目安
import extraData from '../data/catalog/extra.json';
import pvData from '../data/catalog/pageviews.json';
import awardsData from '../data/catalog/awards.json';
import {
  franchises, animeOf, mangaWorkOf, mangaOf, latestVolumeNo, richOf, mangaHref, workHref, indexableParent, type Franchise,
} from './franchise';
import type { CatalogWork } from './catalog';

type AnimeExtra = { genres: string[]; dur: number | null; wiki: string | null };
type OrigExtra = { start: string | null; end: string | null; authors: string[]; genres: string[]; wiki: string | null };
const extra = extraData as { anime: Record<string, AnimeExtra>; originals: Record<string, OrigExtra> };
const pv = (pvData as { items: Record<string, { wiki: string; months: [string, number][] }> }).items ?? {};

const uniq = <T,>(a: T[]) => [...new Set(a.filter(Boolean))] as T[];
const origOf = (f: Franchise) => [...f.originals.map((o) => extra.originals[o.id]), extra.originals[f.key]].filter(Boolean) as OrigExtra[];

// ジャンル名のゆれを少しそろえる
const normGenre = (g: string) =>
  g
    .replace(/(アニメ|漫画)?および(アニメ|漫画)$/, '')
    .replace(/^(青年|少年|少女|女性)漫画$/, '$1')
    .replace(/(漫画|アニメ|作品|映画)$/, '')
    .trim();
const IGNORE_GENRE = new Set(['アニメ', '漫画', 'テレビアニメ', 'テレビ', '日本の', '長編', '短編', '日本のアニメ', 'アニメ映画', '']);

export const genresOf = (f: Franchise): string[] =>
  uniq([
    ...animeOf(f).flatMap((w) => extra.anime[w.id]?.genres ?? []),
    ...origOf(f).flatMap((o) => o.genres),
    ...(mangaWorkOf(f)?.genres ?? []),
  ].map(normGenre)).filter((g) => !IGNORE_GENRE.has(g)).slice(0, 6);

export const authorsOf = (f: Franchise): string[] => {
  const rich = richOf(f);
  return uniq([rich?.author, ...origOf(f).flatMap((o) => o.authors), ...(mangaWorkOf(f)?.authors ?? [])]).slice(0, 3);
};
const studiosOf = (f: Franchise) => uniq(animeOf(f).flatMap((w) => w.studios)).slice(0, 4);

/** 作品の始まり（原作の開始 → 最初のアニメ） */
export const startOf = (f: Franchise): string | null =>
  origOf(f).map((o) => o.start).filter(Boolean).sort()[0] ?? mangaWorkOf(f)?.start ?? animeOf(f).map((w) => w.start).filter(Boolean).sort()[0] ?? null;

/** 人気の目安（Wikipediaの言語版の数、なければ閲覧数） */
export const popularityOf = (f: Franchise): number => {
  const links = Math.max(0, ...animeOf(f).map((w) => (w as any).links ?? 0), mangaWorkOf(f)?.links ?? 0);
  const views = (pv[f.key]?.months ?? []).slice(-6).reduce((s, [, v]) => s + v, 0);
  return links * 1000 + Math.min(views / 100, 999);
};

// ---- 似ている作品 ----
type Feat = { f: Franchise; genres: string[]; authors: string[]; studios: string[]; pop: number };
const feats = new Map<string, Feat>();
const byGenre = new Map<string, Feat[]>();
const byAuthor = new Map<string, Feat[]>();
const byStudio = new Map<string, Feat[]>();
const push = (m: Map<string, Feat[]>, k: string, v: Feat) => (m.get(k) ?? m.set(k, []).get(k)!).push(v);
for (const f of franchises) {
  const ft: Feat = { f, genres: genresOf(f), authors: authorsOf(f), studios: studiosOf(f), pop: popularityOf(f) };
  feats.set(f.key, ft);
  ft.genres.forEach((g) => push(byGenre, g, ft));
  ft.authors.forEach((a) => push(byAuthor, a, ft));
  ft.studios.forEach((s) => push(byStudio, s, ft));
}
// 大きすぎるジャンルは人気順に上位だけ候補にする（計算量を抑える）
for (const list of byGenre.values()) list.sort((a, b) => b.pop - a.pop);

export type Similar = { f: Franchise; href: string; reasons: string[] };
export const similarOf = (f: Franchise, n = 6): Similar[] => {
  const me = feats.get(f.key);
  if (!me) return [];
  const score = new Map<string, { s: number; reasons: Set<string> }>();
  const bump = (o: Feat, s: number, reason: string) => {
    if (o.f.key === f.key) return;
    const x = score.get(o.f.key) ?? { s: 0, reasons: new Set<string>() };
    x.s += s;
    x.reasons.add(reason);
    score.set(o.f.key, x);
  };
  // 重み：同じ作者 5 ＞ 同じ制作会社 4 ＞ ジャンル（作品数が多い「アクション」などほど軽く 1〜3）
  me.authors.forEach((a) => byAuthor.get(a)?.forEach((o) => bump(o, 5, `同じ作者（${a}）`)));
  me.studios.forEach((s) => byStudio.get(s)?.slice(0, 300).forEach((o) => bump(o, 4, `同じ制作会社（${s}）`)));
  me.genres.forEach((g) => {
    const list = byGenre.get(g) ?? [];
    const w = list.length > 500 ? 1 : list.length > 150 ? 2 : 3;
    list.slice(0, 400).forEach((o) => bump(o, w, g));
  });
  // 検索エンジンに出している（情報がそろった）作品を少し優先する
  return [...score.entries()]
    .map(([k, x]) => ({ ft: feats.get(k)!, ...x }))
    .filter((x) => x.s >= 5 || x.reasons.size >= 2)
    .map((x) => ({ ...x, rank: x.s + (indexableParent(x.ft.f) ? 1.5 : 0) }))
    .sort((a, b) => b.rank - a.rank || b.ft.pop - a.ft.pop)
    .slice(0, n)
    .map((x) => ({ f: x.ft.f, href: hrefOf(x.ft.f), reasons: [...x.reasons].slice(0, 3) }));
};
const hrefOf = (f: Franchise) => (f.mangaOnly ? mangaHref(f) : workHref(f));

// ---- 年表 ----
export type Event = { date: string; label: string; href?: string };
const isYearOnly = (d: string) => d.endsWith('-01-01');
export const dateLabel = (d: string) => {
  const y = Number(d.slice(0, 4));
  const future = d > new Date().toISOString().slice(0, 10);
  if (isYearOnly(d)) return `${y}年${future ? '（予定）' : ''}`;
  return `${y}年${Number(d.slice(5, 7))}月${future ? '（予定）' : ''}`;
};
export const timelineOf = (f: Franchise): Event[] => {
  const ev: Event[] = [];
  const o = origOf(f)[0];
  const mw = mangaWorkOf(f);
  const start = o?.start ?? mw?.start;
  const end = o?.end ?? mw?.end;
  const origName = f.originals[0]?.title ?? f.title;
  if (start) ev.push({ date: start, label: `原作『${origName}』の発表・連載開始` });
  if (end) ev.push({ date: end, label: `原作『${origName}』が完結` });
  for (const w of animeOf(f)) if (w.start) ev.push({ date: w.start, label: `${w.type}『${w.title}』`, href: `/${f.slug}/anime/#${w.id}` });
  const m = mangaOf(f);
  if (m?.latest?.salesDate) {
    const d = m.latest.salesDate.normalize('NFKC').match(/(\d{4})年(\d{1,2})月(\d{1,2})?/);
    if (d) ev.push({ date: `${d[1]}-${d[2].padStart(2, '0')}-${(d[3] ?? '15').padStart(2, '0')}`, label: `最新刊『${m.latest.title}』発売` });
  }
  return ev.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 30);
};

// ---- 作者の作品（年代順） ----
export const authorWorksOf = (f: Franchise) =>
  authorsOf(f)
    .map((a) => ({
      author: a,
      works: (byAuthor.get(a) ?? [])
        .map((o) => ({ f: o.f, href: hrefOf(o.f), start: startOf(o.f), self: o.f.key === f.key }))
        .sort((x, y) => (x.start ?? '9999').localeCompare(y.start ?? '9999')),
    }))
    .filter((x) => x.works.length >= 2);

// ---- 人気の推移 ----
export const pageviewsOf = (f: Franchise) => {
  const p = pv[f.key];
  return p && p.months.length >= 6 ? p : null;
};

/** 日本での今の人気（日本語版Wikipediaの直近3か月の月間閲覧数の平均）。データが無ければ 0 */
export const recentViewsOf = (f: Franchise) => {
  const m = pv[f.key]?.months ?? [];
  const last = m.slice(-3);
  return last.length ? last.reduce((sum: number, x: [string, number]) => sum + x[1], 0) / last.length : 0;
};

// ---- アニメ全話の視聴時間 ----
export type WatchRow = { w: CatalogWork; minutes: number | null; note: string };
export const watchTimeOf = (f: Franchise) => {
  const rows: WatchRow[] = animeOf(f)
    .filter((w) => !w.start || w.start <= new Date().toISOString().slice(0, 10))
    .map((w) => {
      const dur = extra.anime[w.id]?.dur ?? null;
      if (w.type === 'アニメ映画' || w.type === 'OVA') return { w, minutes: dur, note: dur ? `${dur}分` : '長さ不明' };
      if (w.episodes) {
        const per = dur && dur <= 60 ? dur : w.type === 'TVアニメ' ? 24 : null;
        if (!per) return { w, minutes: null, note: `全${w.episodes}話（1話の長さ不明）` };
        return { w, minutes: w.episodes * per, note: `全${w.episodes}話×${per}分${dur ? '' : '（目安）'}` };
      }
      return { w, minutes: null, note: '話数不明' };
    });
  const known = rows.filter((r) => r.minutes);
  const total = known.reduce((s, r) => s + (r.minutes ?? 0), 0);
  return { rows, total, complete: known.length === rows.length };
};
export const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}時間${min % 60 ? `${min % 60}分` : ''}` : `${min}分`);

// ---- 全巻購入の目安 ----
export const buyRouteOf = (f: Franchise) => {
  const m = mangaOf(f);
  const vol = latestVolumeNo(f);
  if (!m?.latest?.price || !vol) return null;
  return { vol, price: m.latest.price, total: m.latest.price * vol, url: m.latest.url, checkedAt: m.checkedAt };
};

/** 診断ページ用：人気上位の作品の特徴 */
export const recommendPool = (n = 600) =>
  [...feats.values()]
    .filter((x) => x.genres.length)
    .sort((a, b) => b.pop - a.pop)
    .slice(0, n)
    .map((x) => ({ t: x.f.title, h: hrefOf(x.f), g: x.genres, a: x.f.anime.length > 0, m: !!x.f.mangaOnly || x.f.originals.length > 0, f: x.f }));

// ---- 受賞歴・ランキング（日本語版Wikipediaの各賞の記事から） ----
const aw = awardsData as { awards: Record<string, { url: string }>; byTitle: Record<string, [string, number | null, string][]> };
export type Award = { award: string; url: string; year: number | null; detail: string };
export const awardsOf = (f: Franchise): Award[] => {
  const titles = uniq([...origOf(f).map((o) => o.wiki), ...animeOf(f).map((w) => extra.anime[w.id]?.wiki)]) as string[];
  const seen = new Set<string>();
  const out: Award[] = [];
  for (const t of titles) {
    for (const [award, year, detail] of aw.byTitle?.[t] ?? []) {
      const k = `${award}|${year}|${detail}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ award, url: aw.awards?.[award]?.url ?? '', year, detail: /^(受賞作?|受賞者)$/.test(detail) ? '' : detail });
    }
  }
  return out.sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.award.localeCompare(b.award, 'ja'));
};

// ---- 漫画の投資対効果（1時間楽しむのにいくら？） ----
export const MIN_PER_VOLUME = 30; // 1冊を読むのにかかる時間の目安（分）
export const valueOf = (f: Franchise) => {
  const b = buyRouteOf(f);
  if (!b) return null;
  const hours = (b.vol * MIN_PER_VOLUME) / 60;
  return { ...b, hours, perHour: Math.round(b.total / hours) };
};
