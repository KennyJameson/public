import { defineMiddleware } from 'astro:middleware';
import { emptySlugs } from './lib/franchise';

/**
 * アクセストレードの広告リンクを、管理画面で発行された形にそろえる（ビルド時に全ページへかかる）。
 * リンクコードの改変は禁止なので、計測用の1x1画像と referrerpolicy を、どの部品が出したリンクにも必ず付ける。
 * https://www.accesstrade.ne.jp/faq/detail/532
 */
const link = /<a\b([^>]*\bhref="https:\/\/h\.accesstrade\.net\/sp\/cc\?rk=([0-9a-z]+)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g;

/**
 * 中身の無い作品（franchise.ts の hasContent）へのリンクを外し、作品名の文字だけ残す。
 * どの部品が出したリンクにもかかるので、新しい一覧を作っても空のページへの入口はできない。自分のページの中のリンクはそのまま。
 */
const workLink = /<a\b([^>]*?)\shref="\/([^"\/#?]+)\/(?:(?:anime|manga)\/)?(?:[#?][^"]*)?"([^>]*)>([\s\S]*?)<\/a>/g;
const playerLink = /\sdata-href="\/([^"\/#?]+)\/(?:(?:anime|manga)\/)?(?:[#?][^"]*)?"/g;
const unlinkEmpty = (html: string, self: string) => html
  .replace(workLink, (all, before, slug, after, body) => {
    if (slug === self || !emptySlugs.has(slug)) return all;
    const cls = `${before}${after}`.match(/\sclass="([^"]*)"/)?.[1].split(/\s+/).filter((c) => c && c !== 'card-link').join(' ');
    return `<span${cls ? ` class="${cls}"` : ''}>${body}</span>`;
  })
  .replace(playerLink, (all, slug) => (slug !== self && emptySlugs.has(slug) ? '' : all));

export const onRequest = defineMiddleware(async (ctx, next) => {
  const res = await next();
  if (!res.headers.get('content-type')?.includes('text/html')) return res;
  const html = await res.text();
  const linked = html.includes('h.accesstrade.net/sp/cc')
    ? html.replace(link, (_m, attrs, rk, body) =>
        `<a${attrs} referrerpolicy="no-referrer-when-downgrade">${body}<img src="https://h.accesstrade.net/sp/rr?rk=${rk}" width="1" height="1" border="0" alt=""></a>`)
    : html;
  const out = unlinkEmpty(linked, ctx.url.pathname.split('/')[1]);
  return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
});
