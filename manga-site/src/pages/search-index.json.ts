// ヘッダーの検索で使う作品の一覧（作品名・読み・URL・種類）。ビルドのたびに作り直す
import { franchises, kanaOf } from '../lib/franchise';

export function GET() {
  const rows = franchises.map((f) => [
    f.title,
    kanaOf(f) ?? '',
    `/${f.slug}/`,
    f.mangaOnly ? '漫画' : 'アニメ',
  ]);
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
