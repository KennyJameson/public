// ヘッダーの検索で使う作品の一覧（作品名・読み・URL・種類）。ビルドのたびに作り直す
// 読みは「Wikidataの読み」「自動で作った読み」「手で足した別名（search-aliases.json）」を | でつなぐ
// 中身の無い作品（hasContent が false）は URL を空にする。候補には出さず、「準備中です」の案内だけに使う
// 並び順は人気順（Wikipediaの言語版の数が多い順）。検索結果で同じくらい合う作品は人気作を上に出す
import { franchises, workHref, hasContent, kanaOf, animeOf, mangaWorkOf } from '../lib/franchise';
import { makeReader } from '../lib/reading';
import aliases from '../data/search-aliases.json';

const aliasOf = aliases as unknown as Record<string, string[] | string>;

const popularity = (f: (typeof franchises)[number]) =>
  Math.max(0, ...animeOf(f).map((w) => (w as { links?: number }).links ?? 0), mangaWorkOf(f)?.links ?? 0);

export async function GET() {
  const read = await makeReader();
  const rows = franchises
    .map((f, i) => ({ f, i, p: popularity(f) }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map(({ f }) => {
      const extra = aliasOf[f.slug];
      const kana = kanaOf(f);
      const readings = [kana, kana ? null : read(f.title), ...(Array.isArray(extra) ? extra : [])].filter(
        (s, i, a): s is string => !!s && a.indexOf(s) === i,
      );
      return [f.title, readings.join('|'), hasContent(f) ? workHref(f) : '', f.mangaOnly ? '漫画' : 'アニメ'];
    });
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
