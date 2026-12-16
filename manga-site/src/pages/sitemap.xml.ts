// 検索エンジンに出すページだけを並べたサイトマップ（noindexのページは入れない）
import type { APIRoute } from 'astro';
import { catalog, isIndexable, years, yearOf } from '../lib/catalog';
import { hasLatestPage } from '../lib/latest';
import { franchises, mangaFranchises, kanaRows, rowOf, indexableParent, indexableAnime, indexableManga, hasMangaPage, richData } from '../lib/franchise';

export const GET: APIRoute = ({ site }) => {
  const paths = ['/', '/anime/', '/about/', '/privacy/', '/kaizokuban/'];
  for (const y of years) if (catalog.some((w) => yearOf(w) === y && isIndexable(w))) paths.push(`/anime/year/${y}/`);
  paths.push('/manga/', '/anime/upcoming/', '/recommend/');
  for (const r of kanaRows) if (mangaFranchises.some((f) => rowOf(f) === r.key)) paths.push(`/manga/list/${r.key}/`);
  for (const f of franchises) {
    if (indexableParent(f)) paths.push(`/${f.slug}/`);
    if (!f.mangaOnly && indexableAnime(f)) paths.push(`/${f.slug}/anime/`);
    if (hasMangaPage(f) && indexableManga(f)) paths.push(`/${f.slug}/manga/`);
    if (hasLatestPage(f)) paths.push(`/${f.slug}/saishinkan/`);
    const rich = richData[f.slug];
    if (rich) for (const v of rich.volumes) if ((rich.work.volumeEditorial as any)?.[String(v.no)]) paths.push(`/${f.slug}/manga/${v.no}/`);
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(paths)]
    .map((p) => `  <url><loc>${new URL(p, site).href}</loc></url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
