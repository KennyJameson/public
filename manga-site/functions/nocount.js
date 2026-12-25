// 運営者用：この端末（ブラウザ）のアクセスを Googleアナリティクスに数えないようにするページ。
//   /nocount/       開くと「数えない」になる
//   /nocount/?on=1  開くと「数える」に戻る
// 目印は Cookie（an_nocount=1）。Safari は JavaScript で付けた Cookie を7日で消すので、サーバー側（ここ）で付ける。
// 有効期間は400日（Chromeの上限）。開き直すと、そこからまた400日。読む側は src/components/GaOff.astro。

const page = (off) => `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>アクセスの数え方｜アニメネット</title>
<style>body{margin:0;padding:48px 24px;font-family:sans-serif;line-height:1.8;color:#303841;text-align:center}h1{font-size:22px}a{color:#c2410c}</style></head>
<body><h1>${off ? '✅ このブラウザは数えません' : 'このブラウザは数えます'}</h1>
<p>${off ? 'これから先、このブラウザで見た分はアナリティクスに入りません。' : 'このブラウザで見た分は、またアナリティクスに入ります。'}</p>
<p><a href="/">トップへ</a>　<a href="${off ? '/nocount/?on=1' : '/nocount/'}">${off ? '数えるに戻す' : '数えないようにする'}</a></p></body></html>`;

export function onRequestGet({ request }) {
  const off = new URL(request.url).searchParams.get('on') !== '1';
  return new Response(page(off), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      'set-cookie': `an_nocount=${off ? '1' : ''}; Path=/; Max-Age=${off ? 400 * 86400 : 0}; Secure; SameSite=Lax`,
    },
  });
}
