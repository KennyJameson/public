// 作品ページの「『〇〇』のニュース」欄（WorkNews.astro）。3つを1つの時系列にまとめる。
// - 記事 … news.json / news/<slug>.json（franchise が同じもの）
// - 公式情報 … official.json の updates（放送日の決定など。日付は当サイトが公式で確認した日）
// - PV … pv.json の公式PV（YouTubeの公開日・1年以内）
// どれも定期実行が足しているデータなので、この欄のために手で書くものは無い
import { newsItems, newsHref } from './news';
import { officialOf, dateText, isFuture, type Official } from './official';
import { allPvOf, type Pv } from './pv';
import { animeOf, type Franchise } from './franchise';

export type WorkNewsRow = {
  date: string;
  kind: '記事' | '公式情報' | '公式PV';
  text: string;
  /** 「2027年1月11日（月）から放送」など、決まった中身の補足 */
  detail?: string;
  href?: string;
  pv?: Pv | null;
};

const DAY = 86400000;
const gap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / DAY;
/** 確認作業の記録（「〜を確認」）は読者へのニュースではないので出さない */
const isCheckLog = (t: string) => /を(?:公式サイトで)?確認$/.test(t);

/** 「放送日が決定」だけでは中身がわからないので、公式で確認した日付を添える。どの期の話か決められないときは何も出さない */
const detailOf = (o: Official, text: string): string | undefined => {
  if (!/(放送|配信).*決定/.test(text) || /\d+月/.test(text)) return undefined;
  const seasons = o.seasons ?? [];
  const labelled = seasons.filter((s) => s.label && text.includes(s.label));
  const future = seasons.filter((s) => isFuture(s.start));
  // 期の名前がいちばん長く一致したもの（「第3期」より「第3期 第2クール」）→ 無ければ、これから始まる期が1つだけのとき
  const s = labelled.sort((a, b) => b.label!.length - a.label!.length)[0] ?? (future.length === 1 ? future[0] : undefined);
  if (!s?.start || s.start.length < 7) return undefined;
  const verb = s.broadcast ? '放送開始' : s.streamStart ? '配信開始' : '開始';
  return `${dateText(s.start)}${verb}`;
};

export const workNewsOf = (f: Franchise): WorkNewsRow[] => {
  const works = animeOf(f);
  const articles = newsItems.filter((n) => n.franchise === f.slug);
  const named = (title: string, text: string) => (works.length > 1 && title !== f.title ? `${title}：${text}` : text);
  const updates = works.flatMap((w) =>
    (officialOf(w)?.updates ?? [])
      // 同じ発表を記事にしているとき（前後3日）は記事だけにする
      .filter((u) => !isCheckLog(u.text) && !articles.some((n) => gap(n.date, u.date) <= 3))
      .map((u) => ({ date: u.date, kind: '公式情報' as const, text: named(w.title, u.text), detail: detailOf(officialOf(w)!, u.text) })));
  const since = new Date(Date.now() + 9 * 3600 * 1000 - 365 * DAY).toISOString().slice(0, 10);
  const pvs = works.flatMap((w) =>
    allPvOf(w)
      .filter((p) => p.date && p.date.length === 10 && p.date >= since && !articles.some((n) => n.video?.id === p.id))
      .map((p) => ({ date: p.date!, kind: '公式PV' as const, text: named(w.title, `${p.title}を公開`), pv: p })));
  const seen = new Set<string>();
  const rows: WorkNewsRow[] = [
    ...articles.map((n) => ({ date: n.date, kind: '記事' as const, text: n.headline, href: newsHref(n), pv: n.video ?? null })),
    ...updates,
    ...pvs,
  ].filter((r) => {
    const k = r.pv && r.kind === '公式PV' ? r.pv.id : `${r.date}${r.text}`;
    return seen.has(k) ? false : (seen.add(k), true);
  }).sort((a, b) => b.date.localeCompare(a.date));
  return rows;
};
