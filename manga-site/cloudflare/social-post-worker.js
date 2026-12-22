// 毎朝、その日の「今日スタート・今日放送のアニメ」を Threads と Bluesky に自動投稿する Worker（無料・X APIは使わない）。
// データは https://anime-net.com/data/social.json（毎日3時のビルドで更新）。AIは使わず定型文で作る。
//
// 設定（Cloudflare ダッシュボード > Workers > この Worker）:
//   変数とシークレット:
//     BSKY_HANDLE        Bluesky のハンドル（例 animenet.bsky.social）
//     BSKY_APP_PASSWORD  Bluesky の「アプリパスワード」（設定 > プライバシーとセキュリティ > アプリパスワード）
//     THREADS_TOKEN      Threads の長期アクセストークン（最初の1回だけ。以降は KV に保存して自動更新）
//   KV バインド: TOKENS（Threads のトークンを保存。無料枠で足りる）
//   トリガー > Cron（3つとも登録する）:
//     `19 22 * * *`（日本時間  7:19）今日スタート・今日放送のアニメ
//     `19 3 * * *` （日本時間 12:19）次の季節の開幕カウントダウン（開幕14日前から前日まで）
//     `19 12 * * *`（日本時間 21:19）新着ニュース（最大3本。Bluesky だけ。投稿済みの記事は自分の投稿一覧を見て飛ばす）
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

const jpDate = (ymd) => { const d = new Date(`${ymd}T00:00:00Z`); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`; };
const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const COUNTDOWN_DAYS = 14;

/** 開幕カウントダウン（14日前〜前日）。注目作品は毎日3本ずつ入れ替える */
export function buildCountdown(data, max, today = jstToday().ymd) {
  const n = data.next;
  if (!n) return null;
  const left = daysTo(today, n.open);
  if (left < 1 || left > COUNTDOWN_DAYS) return null;
  const head = `⏳ ${n.label} 開幕まであと${left}日！\n注目作品をピックアップ`;
  const tail = `\n\n全作品の放送日と配信先👇\n${n.url}\n#${n.label} #アニメ`;
  const at = ((COUNTDOWN_DAYS - left) * 3) % n.picks.length;
  const picks = [0, 1, 2].map((i) => n.picks[(at + i) % n.picks.length]).filter((x, i, a) => a.indexOf(x) === i);
  let body = '';
  for (const r of picks) {
    const line = `\n・${jpDate(r.start)} ${r.title}`;
    if ([...(head + '\n' + body + line + tail)].length <= max) body += line;
  }
  return body ? { text: `${head}\n${body}${tail}`, link: { uri: n.url, title: `${n.label}一覧｜アニメネット`, description: '放送日・配信サービスを公式サイトで確認してまとめています' } } : null;
}

/** 新着ニュース：この3日で確認した・発表から21日以内の記事のうち、まだ投稿していないもの（最大3本） */
export function buildNews(data, posted, max, today = jstToday().ymd) {
  return (data.news ?? [])
    .filter((n) => daysTo(n.checkedAt, today) <= 3 && daysTo(n.date, today) <= 21 && !posted.includes(n.url))
    .slice(0, 3)
    .map((n) => {
      const tail = `\n\nくわしくはこちら👇\n${n.url}\n#アニメ #アニメニュース`;
      const room = max - [...`📰 ${tail}`].length;
      const h = [...n.headline];
      return { text: `📰 ${h.length > room ? h.slice(0, room - 1).join('') + '…' : n.headline}${tail}`, link: { uri: n.url, title: n.headline, description: n.description } };
    });
}

async function loginBluesky(env) {
  const s = await fetch('https://bsky.social/xrpc/com.atproto.server.createSession', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: env.BSKY_HANDLE, password: env.BSKY_APP_PASSWORD }),
  }).then((r) => r.json());
  if (!s.accessJwt) throw new Error(`bluesky login: ${s.error ?? 'no token'}`);
  return s;
}

/** これまでの投稿に入っているURL。読めなければ止める（同じニュースを二重に投稿しないため） */
async function postedUrls(s) {
  const r = await fetch(`https://bsky.social/xrpc/com.atproto.repo.listRecords?repo=${encodeURIComponent(s.did)}&collection=app.bsky.feed.post&limit=100`, { headers: { Authorization: `Bearer ${s.accessJwt}` } });
  if (!r.ok) throw new Error(`bluesky list: HTTP ${r.status}`);
  return ((await r.json()).records ?? []).flatMap((x) => (x.value?.text ?? '').match(/https:\/\/\S+/g) ?? []);
}

async function postBluesky(s, text, link) {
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
    body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, facets, langs: ['ja'], ...(link ? { embed: { $type: 'app.bsky.embed.external', external: link } } : {}), createdAt: new Date().toISOString() } }),
  });
  if (!r.ok) throw new Error(`bluesky post: HTTP ${r.status}`);
  console.log('bluesky: posted');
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

const loadData = () => fetch('https://anime-net.com/data/social.json').then((r) => r.json());
const hasThreads = async (env) => !!(env.THREADS_TOKEN || (env.TOKENS && (await env.TOKENS.get('threads'))));

async function run(cron, env) {
  const data = await loadData();
  const bsky = env.BSKY_HANDLE && env.BSKY_APP_PASSWORD;
  if (cron === '19 12 * * *') {
    if (!bsky) return;
    const s = await loginBluesky(env);
    // 古い順に投稿して、いちばん新しいニュースが上に来るようにする
    for (const n of buildNews(data, await postedUrls(s), 300).reverse()) await postBluesky(s, n.text, n.link);
    return;
  }
  // Bluesky は300文字、Threads は500文字まで
  const make = cron === '19 3 * * *' ? (max) => buildCountdown(data, max) : (max) => { const text = buildText(data, max); return text ? { text } : null; };
  if (bsky) {
    const p = make(300);
    if (p) await loginBluesky(env).then((s) => postBluesky(s, p.text, p.link)).catch((e) => console.log(String(e)));
  }
  if (await hasThreads(env)) {
    const p = make(500);
    if (p) await postThreads(env, p.text).catch((e) => console.log(String(e)));
  }
}

export default {
  // ブラウザで Worker のURLを開くと、今日の投稿文を表示するだけ（投稿はしない）。確認用
  async fetch() {
    const data = await loadData();
    const parts = [
      ['7:19 今日のアニメ', buildText(data, 300)],
      ['12:19 開幕カウントダウン', buildCountdown(data, 300)?.text],
      ...buildNews(data, [], 300).map((n) => ['21:19 新着ニュース（投稿済みは飛ばす）', n.text]),
    ];
    return new Response(parts.map(([k, t]) => `【${k}】\n${t ?? '今日の投稿はありません'}`).join('\n\n----\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(event, env) {
    await run(event.cron, env).catch((e) => console.log(String(e)));
  },
};
