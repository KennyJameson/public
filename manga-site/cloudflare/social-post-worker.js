// 毎朝、その日の「今日スタート・今日放送のアニメ」を Threads と Bluesky に自動投稿する Worker（無料・X APIは使わない）。
// データは https://anime-net.com/data/social.json（毎日3時のビルドで更新）。AIは使わず定型文で作る。
//
// 設定（Cloudflare ダッシュボード > Workers > この Worker）:
//   変数とシークレット:
//     BSKY_HANDLE        Bluesky のハンドル（例 animenet.bsky.social）
//     BSKY_APP_PASSWORD  Bluesky の「アプリパスワード」（設定 > プライバシーとセキュリティ > アプリパスワード）
//     THREADS_TOKEN      Threads の長期アクセストークン（最初の1回だけ。以降は KV に保存して自動更新）
//   KV バインド: TOKENS（Threads のトークンを保存。無料枠で足りる）
//   トリガー > Cron: `19 22 * * *`（日本時間 7:19）
//   片方だけ使うときは、使わない方のシークレットを入れなければ投稿しない。

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const jstToday = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { ymd: d.toISOString().slice(0, 10), wd: d.getUTCDay(), md: `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})` };
};

/** 投稿文（max 文字以内）。今日スタートの新作を先に、次に今日の曜日に毎週放送している作品 */
export function buildText(data, max) {
  const t = jstToday();
  const starts = data.rows.filter((r) => r.start === t.ymd);
  const weekly = data.rows.filter((r) => r.wd === t.wd && r.start < t.ymd);
  const head = `📺 ${t.md} ${starts.length ? '今日スタート＆放送のアニメ' : '今日放送のアニメ'}`;
  const tail = `\nどの配信で見れる？まとめ👇\n${data.scheduleUrl}\n#アニメ`;
  const lines = [
    ...starts.map((r) => `🆕${r.title}${r.services.length ? `（${r.services.slice(0, 2).join('・')}）` : ''}`),
    ...weekly.map((r) => `・${r.title}`),
  ];
  let body = '';
  for (const l of lines) {
    if ([...(head + '\n' + body + l + '\n…ほか' + tail)].length > max) { body += '…ほか\n'; break; }
    body += l + '\n';
  }
  if (!lines.length) return null;
  return `${head}\n${body.trimEnd()}${tail}`;
}

async function postBluesky(env, text) {
  const s = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: env.BSKY_HANDLE, password: env.BSKY_APP_PASSWORD }),
  }).then((r) => r.json());
  if (!s.accessJwt) throw new Error(`bluesky login: ${JSON.stringify(s)}`);
  // URL とハッシュタグをリンクにする（facets はバイト位置で指定）
  const enc = new TextEncoder();
  const facets = [];
  for (const m of text.matchAll(/https:\/\/\S+|#\S+/g)) {
    const byteStart = enc.encode(text.slice(0, m.index)).length;
    const byteEnd = byteStart + enc.encode(m[0]).length;
    facets.push({
      index: { byteStart, byteEnd },
      features: [m[0].startsWith('#') ? { $type: 'app.bsky.richtext.facet#tag', tag: m[0].slice(1) } : { $type: 'app.bsky.richtext.facet#link', uri: m[0] }],
    });
  }
  const r = await fetch('https://bsky.social/xrpc/com.atproto.repo.createRecord', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.accessJwt}` },
    body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, facets, langs: ['ja'], createdAt: new Date().toISOString() } }),
  });
  console.log(`bluesky: HTTP ${r.status}`);
}

async function threadsToken(env) {
  let token = (env.TOKENS && (await env.TOKENS.get('threads'))) || env.THREADS_TOKEN;
  // 長期トークンは60日で切れるので、毎回延長して保存する（延長できるのは発行から24時間以上たってから）
  const r = await fetch(`https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(token)}`).then((x) => x.json()).catch(() => ({}));
  if (r.access_token && env.TOKENS) { token = r.access_token; await env.TOKENS.put('threads', token); }
  return token;
}
async function postThreads(env, text) {
  const token = await threadsToken(env);
  const c = await fetch(`https://graph.threads.net/v1.0/me/threads?media_type=TEXT&text=${encodeURIComponent(text)}&access_token=${encodeURIComponent(token)}`, { method: 'POST' }).then((r) => r.json());
  if (!c.id) throw new Error(`threads container: ${JSON.stringify(c)}`);
  await new Promise((r) => setTimeout(r, 3000));
  const p = await fetch(`https://graph.threads.net/v1.0/me/threads_publish?creation_id=${c.id}&access_token=${encodeURIComponent(token)}`, { method: 'POST' });
  console.log(`threads: HTTP ${p.status}`);
}

export default {
  // ブラウザで Worker のURLを開くと、今日の投稿文を表示するだけ（投稿はしない）。確認用
  async fetch() {
    const data = await fetch('https://anime-net.com/data/social.json').then((r) => r.json());
    return new Response(buildText(data, 300) ?? '今日の投稿はありません', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(_event, env) {
    const data = await fetch('https://anime-net.com/data/social.json').then((r) => r.json());
    if (env.BSKY_HANDLE && env.BSKY_APP_PASSWORD) {
      const text = buildText(data, 300); // Bluesky は300文字まで
      if (text) await postBluesky(env, text).catch((e) => console.log(String(e)));
    }
    if (env.THREADS_TOKEN || (env.TOKENS && (await env.TOKENS.get('threads')))) {
      const text = buildText(data, 500); // Threads は500文字まで
      if (text) await postThreads(env, text).catch((e) => console.log(String(e)));
    }
  },
};
