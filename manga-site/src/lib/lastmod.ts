// サイトマップの <lastmod>（ページの中身を最後に更新した日）を決める。
// 紹介文・公式情報・配信確認・最新刊の確認日など、データに書いてある日付だけを使う。
// ビルド日を全ページに付けると Google に「当てにならない」と判断されるので、中身が変わった日だけを入れる。
import { intros } from './intros';
import { availability } from './catalog';
import latestData from '../data/latest-volumes.json';
import type { Franchise } from './franchise';

// official.json（新作アニメの公式情報）はまだ無い環境もあるので、あれば読む
const officialMods = import.meta.glob('../data/official.json', { eager: true, import: 'default' }) as Record<string, any>;
const official: Record<string, any> = Object.values(officialMods)[0]?.works ?? {};

const avail: Record<string, any> = availability;
const latest = (latestData as any).works ?? {};

const rangeMods = import.meta.glob('../data/source-range/*.json', { eager: true, import: 'default' }) as Record<string, any>;
/** 「何巻まで」を確認した日（ページに出しているものだけ） */
const rangeLastmod = (f: Franchise) =>
  newest(...[f.key, ...f.anime].map((k) => rangeMods[`../data/source-range/${k}.json`]).filter((r) => r?.status === 'known' || r?.status === 'unaired').map(newestIn));

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/** オブジェクトの中の checkedAt / updatedAt を全部探して、いちばん新しい日付を返す（未来の日付は無視） */
const newestIn = (v: unknown): string | null => {
  let best: string | null = null;
  const walk = (x: unknown) => {
    if (!x || typeof x !== 'object') return;
    for (const [k, val] of Object.entries(x as Record<string, unknown>)) {
      if ((k === 'checkedAt' || k === 'updatedAt') && typeof val === 'string' && DATE.test(val) && val <= today) {
        if (!best || val > best) best = val;
      } else if (typeof val === 'object') walk(val);
    }
  };
  walk(v);
  return best;
};

export const newest = (...dates: (string | null | undefined)[]): string | null =>
  dates.reduce<string | null>((a, d) => (d && (!a || d > a) ? d : a), null);

/** 作品のアニメ部分（配信確認・公式情報）の更新日 */
export const animeLastmod = (f: Franchise) =>
  newest(...f.anime.map((id) => newestIn(avail[id])), ...f.anime.map((id) => newestIn(official[id])), newestIn(official[f.key]), rangeLastmod(f));

/** 最新刊ページの更新日 */
export const latestLastmod = (f: Franchise) => newestIn(latest[f.key]);

/** 作品まとめ（親ページ）の更新日：紹介文・アニメ・最新刊のどれかが変わった日 */
export const parentLastmod = (f: Franchise) => newest(newestIn(intros[f.key]), animeLastmod(f), latestLastmod(f));

/** サイト全体でいちばん新しい更新日（トップ・放送予定一覧用） */
export const siteLastmod = newest(newestIn(intros), newestIn(avail), newestIn(official), newestIn(latest));
