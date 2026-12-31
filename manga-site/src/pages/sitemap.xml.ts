// 検索エンジンに出すページだけを並べたサイトマップ（noindexのページは入れない）
import type { APIRoute } from 'astro';
import { catalog, listedYears as years, yearOf } from '../lib/catalog';
import { seasonPages, currentQuarter, jstToday } from '../lib/season';
import indexRules from '../data/index-rules.json';
import { seasonVodPages } from '../lib/season-vod';
import { hasLatestPage } from '../lib/latest';
import { sequelOf } from '../lib/sequels';
import { studios, indexableStudio } from '../lib/studios';
import { seiyuList, seiyuHref, indexableSeiyu, listedSeiyu } from '../lib/cast';
import { seasonCastPages } from '../lib/season-cast';
import { kaigaiList, kaigaiHref } from '../lib/kaigai';
import { newsItems, newsHref } from '../lib/news';
import { newsEnItems, newsEnHref } from '../lib/news-en';
import { enWorks, enHref, enLastmod, indexableEn } from '../lib/en';
import { parentLastmod, latestLastmod, siteLastmod } from '../lib/lastmod';
import { guides, guideHref } from '../lib/guides';
import christmas from '../data/christmas.json';
import nakeru from '../data/nakeru.json';
import hajimete from '../data/hajimete.json';
import kanketsu from '../data/kanketsu.json';
import subsc from '../data/subsc.json';
import unsei from '../data/unsei-2027.json';
import gyaku from '../data/gyaku-ninki.json';
import kusuriya from '../data/kusuriya-naze.json';
import freeManga from '../data/free-manga/2027-winter.json';
import { franchises, workHref, indexableParent, indexableAnime, indexableManga, hasMangaPage, richData, indexableYearList } from '../lib/franchise';

export const GET: APIRoute = ({ site }) => {
  // lastmod: データに書いた確認日・更新日があるページだけに付ける（無いページは付けない）
  const mods = new Map<string, string | null>();
  const add = (p: string, mod: string | null = null) => {
    if (!mods.has(p) || (mod && (!mods.get(p) || mod > mods.get(p)!))) mods.set(p, mod);
  };
  // 先に読んでほしいページだけを載せる（index-rules.json の sitemap.focus。false で全部載せる）
  const focus = indexRules.sitemap.focus;
  // 今の季節と次の季節。12・3・6・9月は、終わる季節を外して1つ先へずらす
  const c = currentQuarter();
  const from = c.y * 4 + c.q + (Number(jstToday().slice(5, 7)) % 3 === 0 ? 1 : 0);
  const nearSeason = (p: { y: number; q: number }) => { const n = p.y * 4 + p.q; return n === from || n === from + 1; };
  const coreHrefs = new Set(seasonPages().filter(nearSeason).flatMap((p) => p.rows.map((r) => r.href)));
  const isCore = (f: (typeof franchises)[number]) =>
    !focus || coreHrefs.has(workHref(f)) || f.key in indexRules.keep || (indexRules.sitemap.extra as string[]).includes(f.slug);
  add('/', siteLastmod);
  for (const p of ['/anime/', '/about/', '/contact/', '/privacy/', '/kaizokuban/', '/manga/', '/recommend/']) add(p);
  if (!focus) for (const y of years) if (indexableYearList(catalog.filter((w) => yearOf(w) === y))) add(`/anime/year/${y}/`);
  add('/anime/upcoming/', siteLastmod);
  add('/anime/schedule/', siteLastmod);
  add('/anime/ranking/', siteLastmod);
  add('/anime/ikkimi/', siteLastmod);
  add('/muryo/', siteLastmod);
  add('/douga/', siteLastmod);
  add('/anime/christmas/', christmas.checkedAt);
  add('/anime/nakeru/', nakeru.countedAt);
  add('/anime/hajimete/', hajimete.countedAt);
  add('/anime/kanketsu/', kanketsu.countedAt);
  add('/anime/subsc/', subsc.checkedAt);
  if (guides.length) add('/guide/', guides.map((g) => g.updatedAt).sort().pop());
  for (const g of guides) add(guideHref(g), g.updatedAt);
  add('/anime/unsei-2027/', unsei.checkedAt);
  add('/anime/title-length/');
  add('/anime/gyaku-ninki/', gyaku.checkedAt);
  add('/anime/kusuriya-naze/', kusuriya.checkedAt);
  for (const p of seasonCastPages()) add(`/anime/${p.slug}/seiyu/`, siteLastmod);
  add(`/anime/${freeManga.season}/free-manga/`, freeManga.checkedAt);
  if (newsItems.length) add('/news/', newsItems[0].date);
  // ニュースは優先度が低いので、しぼる間は新しい2週間分だけ（2026-12-31 ケニーさん）。英語版は登録を頼む順番表があるので全部
  for (const n of newsItems) if (!focus || n.date >= jstToday(-14)) add(newsHref(n), n.checkedAt > n.date ? n.checkedAt : n.date);
  if (kaigaiList.length) add('/kaigai/', kaigaiList[0].date);
  for (const k of kaigaiList) add(kaigaiHref(k), k.checkedAt > k.date ? k.checkedAt : k.date);
  // 英語版ニュース（index）
  if (newsEnItems.length) add('/en/news/', newsEnItems[0].ja.date);
  for (const e of newsEnItems) add(newsEnHref(e), e.checkedAt > e.ja.date ? e.checkedAt : e.ja.date);
  // 英語版の作品ページ（英文と米国配信の確認がそろったものだけ）
  const en = enWorks.filter(indexableEn);
  if (en.length) add('/en/');
  if (!focus) for (const w of en) add(enHref(w), enLastmod(w));
  for (const p of seasonPages()) add(`/anime/${p.slug}/`, siteLastmod);
  for (const p of seasonVodPages()) add(`/anime/${p.slug}/service/`, siteLastmod);
  // /manga/list/<行>/ はnoindexの漫画の名前が並ぶだけなので入れない
  for (const f of franchises) {
    // アニメがある作品は /<slug>/anime/ だけ（/<slug>/ はそこへ移動するだけのページ）
    if (isCore(f) && (f.mangaOnly ? indexableParent(f) : indexableAnime(f))) add(workHref(f), parentLastmod(f));
    if (isCore(f) && hasMangaPage(f) && indexableManga(f)) add(`/${f.slug}/manga/`);
    if (hasLatestPage(f)) add(`/${f.slug}/saishinkan/`, latestLastmod(f));
    const sq = sequelOf(f);
    if (sq) add(`/${f.slug}/next/`, sq.checkedAt);
    const rich = richData[f.slug];
    if (rich && isCore(f)) for (const v of rich.volumes) if ((rich.work.volumeEditorial as any)?.[String(v.no)]) add(`/${f.slug}/manga/${v.no}/`);
  }
  if (!focus) for (const s of studios) if (indexableStudio(s)) add(`/studio/${encodeURIComponent(s.slug)}/`);
  add('/studio/');
  if (!focus) for (const s of seiyuList) if (indexableSeiyu(s)) add(seiyuHref(s));
  if (seiyuList.filter(listedSeiyu).length >= 10) add('/seiyu/');
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...mods]
    .map(([p, mod]) => `  <url><loc>${new URL(p, site).href}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
