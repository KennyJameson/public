// ニュース記事ごとの1日の表示回数（日本時間）を数える。トップの大きいニュースを「前の日にいちばん読まれた記事」にするために使う。
//   POST /api/news-pv  記事ページ（src/pages/news/[slug].astro）が開かれたとき slug を送ってくる → 1足す
//   GET  /api/news-pv  昨日よく読まれた順の slug。同じ回数の記事は同じ組にまとめる（回数そのものは外に出さない）
// 数えるのは「日付・slug・回数」だけで、見た人の情報は残さない。/nocount/ を開いた端末とロボットは数えない。
//
// 設定（Cloudflare ダッシュボード > Workers & Pages > anime-net > 設定 > バインド、本番）:
//   NEWS_PV   D1 データベース anime-net-pv（無料枠：書き込み1日10万行。超えても課金されず、その日は数えられないだけ）
//   ※ 未設定でもサイトは壊れない（数えないだけ。トップは点数で選ぶ）。表は最初の1回で自動で作る。

const TABLE = 'CREATE TABLE IF NOT EXISTS news_pv (day TEXT NOT NULL, slug TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, slug))';
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i;
const jstDay = (offset = 0) => new Date(Date.now() + 9 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);

export async function onRequestPost({ request, env }) {
  const done = new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  const origin = request.headers.get('origin') ?? '';
  if (!/^(https:\/\/anime-net\.com|http:\/\/localhost(:\d+)?)$/.test(origin)) return done;
  if (BOT.test(request.headers.get('user-agent') ?? 'bot')) return done;
  if (/(?:^|; )an_nocount=1(?:;|$)/.test(request.headers.get('cookie') ?? '')) return done;
  const slug = (await request.text()).slice(0, 200);
  if (!env.NEWS_PV || !/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,120}$/.test(slug)) return done;

  const add = () => env.NEWS_PV
    .prepare('INSERT INTO news_pv (day, slug, n) VALUES (?1, ?2, 1) ON CONFLICT (day, slug) DO UPDATE SET n = n + 1')
    .bind(jstDay(), slug).run();
  try {
    await add().catch(async (e) => {
      if (!/no such table/i.test(String(e))) throw e;
      await env.NEWS_PV.prepare(TABLE).run();
      await add();
    });
  } catch (e) {
    console.error('news-pv', e);
  }
  return done;
}

export async function onRequestGet({ env }) {
  const day = jstDay(-1);
  const tiers = [];
  if (env.NEWS_PV) {
    try {
      const { results } = await env.NEWS_PV.prepare('SELECT slug, n FROM news_pv WHERE day = ?1 ORDER BY n DESC, slug LIMIT 100').bind(day).all();
      let last = null;
      for (const r of results) {
        if (r.n !== last) tiers.push([]);
        tiers.at(-1).push(r.slug);
        last = r.n;
      }
    } catch (e) {
      console.error('news-pv', e);
    }
  }
  return Response.json({ day, ready: !!env.NEWS_PV, tiers }, { headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
