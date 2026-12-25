import { defineMiddleware } from 'astro:middleware';

/**
 * アクセストレードの広告リンクを、管理画面で発行された形にそろえる（ビルド時に全ページへかかる）。
 * リンクコードの改変は禁止なので、計測用の1x1画像と referrerpolicy を、どの部品が出したリンクにも必ず付ける。
 * https://www.accesstrade.ne.jp/faq/detail/532
 */
const link = /<a\b([^>]*\bhref="https:\/\/h\.accesstrade\.net\/sp\/cc\?rk=([0-9a-z]+)[^"]*"[^>]*)>([\s\S]*?)<\/a>/g;

export const onRequest = defineMiddleware(async (_, next) => {
  const res = await next();
  if (!res.headers.get('content-type')?.includes('text/html')) return res;
  const html = await res.text();
  const out = html.includes('h.accesstrade.net/sp/cc')
    ? html.replace(link, (_m, attrs, rk, body) =>
        `<a${attrs} referrerpolicy="no-referrer-when-downgrade">${body}<img src="https://h.accesstrade.net/sp/rr?rk=${rk}" width="1" height="1" border="0" alt=""></a>`)
    : html;
  return new Response(out, { status: res.status, statusText: res.statusText, headers: res.headers });
});
