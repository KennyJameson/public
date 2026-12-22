// 英字の作品名に付けるカタカナの読み（検索ではカタカナで探す人が多いため、ページのタイトルと説明文に入れる）
// 読みは手で書いた別名（search-aliases.json）の先頭だけを使う。漢字の自動読みは読み間違いがあるので使わない
import aliases from '../data/search-aliases.json';
import type { Franchise } from './franchise';

const aliasOf = aliases as unknown as Record<string, string[] | string>;
// 読みで探す人がほとんどいない作品（GTO＝ジーティーオー など）
const SKIP = new Set(['great-teacher-onizuka', 'h2']);
// 作品名にかなが入っていても、英字の部分の読みが必要な作品
const ALSO = new Set(['yuri-on-ice']);

/** 「スパイファミリー」。作品名にかなが入っている作品・読みを登録していない作品は null */
export const titleKanaOf = (f: Franchise): string | null => {
  if (SKIP.has(f.slug) || (/[ぁ-んァ-ヶ]/.test(f.title) && !ALSO.has(f.slug))) return null;
  const a = aliasOf[f.slug];
  return Array.isArray(a) ? a[0] ?? null : null;
};
