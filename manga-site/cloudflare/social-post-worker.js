// アニメの作品紹介・新着ニュース・今夜のアニメを Threads と Bluesky に自動投稿する Worker（無料・X APIは使わない）。
// データは https://anime-net.com/data/social.json（毎日3時のビルドで更新）。AIは使わず定型文で作る。
//
// 設定（Cloudflare ダッシュボード > Workers > この Worker）:
//   変数とシークレット:
//     BSKY_HANDLE        Bluesky のハンドル（例 animenet.bsky.social）
//     BSKY_APP_PASSWORD  Bluesky の「アプリパスワード」（設定 > プライバシーとセキュリティ > アプリパスワード）
//     THREADS_TOKEN      Threads の長期アクセストークン（最初の1回だけ。以降は KV に保存して自動更新。切れたら新しいものに入れ替える）
//                        必要な権限は threads_basic と threads_content_publish
//   KV バインド: TOKENS（Threads のトークンを保存。無料枠で足りる）
//   トリガー > Cron（1本に7つの時刻をまとめる。Cron は UTC、下は日本時間）: `19 0,5,8,10,12,13,22 * * *`
//      7:19 「海外の声」のための枠（まだ投稿なし）
//     17:19 季節アニメの作品紹介（1日1作品。順番は pickIntro）→ 全部紹介し終わったら開幕カウントダウン（14日前から）→ それも無い日は一気見アニメ紹介（pickBinge）
//      9:19（毎日）・14:19（火・木・土）新着ニュースを1本（投稿済みは自分の投稿一覧を見て飛ばす。新しい記事が無ければ投稿なし）
//     21:19 日曜だけ「今週のランキング」の記事。ほかの曜日は投稿なし
//     19:19 今夜のアニメ。12/26〜1/8は22:19と1日ごとに交互に出して比べる（tonightHour）
//     X は Buffer から、同じ時間表で投稿する（この Worker は使わない）
//   片方だけ使うときは、使わない方のシークレットを入れなければ投稿しない。
//   つながっているかは、ブラウザで Worker のURLを開くと一番上に出る（投稿はされない）。

const WD = ['日', '月', '火', '水', '木', '金', '土'];
const jstToday = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { ymd: d.toISOString().slice(0, 10), wd: d.getUTCDay(), md: `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})` };
};

const chars = (s) => [...s].length;
/** Threads の数え方：絵文字は1文字ではなく UTF-8 のバイト数で数える（上限500） */
export const threadsChars = (s) => [...s].reduce((n, c) => n + (/\p{Extended_Pictographic}|\u200d|\ufe0f/u.test(c) || c.length > 1 ? new TextEncoder().encode(c).length : 1), 0);

/** 投稿文（max 文字以内）。今日スタートの新作を先に、次に今日の曜日に毎週放送している作品 */
export function buildText(data, max, len = chars) {
  const t = jstToday();
  const starts = data.rows.filter((r) => r.start === t.ymd);
  const weekly = data.rows.filter((r) => r.wd === t.wd && r.start < t.ymd);
  const head = `🌙 ${t.md} 今夜のアニメ`;
  const tail = `\nどの配信で見れる？まとめ👇\n${data.scheduleUrl}\n#アニメ`;
  const lines = [
    ...starts.map((r) => `🆕${r.title}${r.services.length ? `（${r.services.slice(0, 2).join('・')}）` : ''}`),
    ...weekly.map((r) => `・${r.title}`),
  ];
  let body = '';
  for (const l of lines) {
    if (len(head + '\n' + body + l + '\n…ほか' + tail) > max) { body += '…ほか\n'; break; }
    body += l + '\n';
  }
  if (!lines.length) return null;
  return `${head}\n${body.trimEnd()}${tail}`;
}

const jpDate = (ymd) => { const d = new Date(`${ymd}T00:00:00Z`); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${WD[d.getUTCDay()]})`; };
const daysTo = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const COUNTDOWN_DAYS = 14;

/** 開幕カウントダウン（14日前〜前日）。注目作品は毎日3本ずつ入れ替える */
export function buildCountdown(data, max, today = jstToday().ymd, len = chars) {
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
    if (len(head + '\n' + body + line + tail) <= max) body += line;
  }
  return body ? { text: `${head}\n${body}${tail}`, link: { uri: n.url, title: `${n.label}一覧｜アニメネット`, description: '放送日・配信サービスを公式サイトで確認してまとめています' } } : null;
}

const SEASON_ICON = { 冬: '❄️', 春: '🌸', 夏: '🌻', 秋: '🍁' };

/**
 * 今日紹介する作品：10日以内に始まる作品 → その先に始まる作品 → もう始まっている作品の順で、それぞれ人気順。紹介済みは飛ばす。
 * X用のページ（src/pages/x-post.astro）の pickIntro と同じ決まり。変えるときは両方直す
 */
export function pickIntro(works, today, posted) {
  const group = (w) => (w.start < today ? 2 : daysTo(today, w.start) <= 10 ? 0 : 1);
  return works.filter((w) => !posted.includes(w.url)).sort((a, b) => group(a) - group(b) || b.views - a.views)[0] ?? null;
}

/** 作品紹介の投稿文。あらすじは最初の2文まで（入らなければ1文、それでも長ければ途中まで） */
export function buildIntro(data, posted, max, today = jstToday().ymd, len = chars) {
  const w = pickIntro(data.intro?.works ?? [], today, posted);
  if (!w) return null;
  const { label } = data.intro;
  const sentences = w.story.replace(/\s+/g, '').match(/.+?。(?![」』）])|.+$/g) ?? [];
  const text = (story) => [
    `${SEASON_ICON[label[0]] ?? '📺'}${label}紹介`, `『${w.title}』`, `＼${w.heading}／`, '',
    // サイトのあらすじはシリーズの始まりの話なので、続編はそう断る
    ...(w.sequel ? ['▼シリーズのあらすじ'] : []), story, '',
    `📅${jpDate(w.start)}${w.start === today ? ' 今日' : ''}スタート`,
    ...(w.services.length ? [`📺${w.services.slice(0, 2).join('・')}${w.services.length > 2 ? 'ほか' : ''}`] : []),
    `くわしく👉 ${w.url}`, `#${label}`,
  ].join('\n');
  const fit = [sentences.slice(0, 2).join(''), sentences[0] ?? ''].find((x) => len(text(x)) <= max);
  const story = fit ?? [...sentences[0]].slice(0, max - len(text('')) - 1).join('') + '…';
  return { text: text(story), link: { uri: w.url, title: `『${w.title}』あらすじ・放送日・配信先｜アニメネット`, description: sentences[0] ?? '' }, image: w.image };
}

/**
 * 一気見アニメ紹介で今日出す作品：続編が始まる前のもの（始まるのが近い順）→ 1期だけで見終わるもの → ほか、の順で、それぞれ人気順。
 * 季節アニメの紹介で出した作品と、もう一気見で出した作品は飛ばす。src/pages/x-post.astro の pickBinge と同じ決まり。変えるときは両方直す
 */
export function pickBinge(works, today, posted) {
  const done = posted.map((u) => u.replace(/#.*$/, ''));
  const group = (w) => (w.next && w.next.start > today ? 0 : w.single ? 1 : 2);
  return works.filter((w) => !done.includes(w.url.replace(/#.*$/, '')))
    .sort((a, b) => group(a) - group(b) || (group(a) === 0 ? a.next.start.localeCompare(b.next.start) : 0) || b.views - a.views)[0] ?? null;
}

/** 「約4時間50分」。10分単位に丸める */
export const aboutTime = (min) => { const m = Math.round(min / 10) * 10; return `約${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`; };

/** 一気見アニメ紹介の投稿文 */
export function buildBinge(data, posted, max, today = jstToday().ymd, len = chars) {
  const w = pickBinge(data.binge ?? [], today, posted);
  if (!w) return null;
  const sentences = w.story.replace(/\s+/g, '').match(/.+?。(?![」』）])|.+$/g) ?? [];
  const [, m, d] = w.checkedAt.split('-').map(Number);
  const text = (story) => [
    '🍿一気見アニメ紹介', `『${w.title}』`, `＼${w.heading}／`, '', story, '',
    `⏱${w.year}年・${w.label}全${w.episodes}話・${aboutTime(w.minutes)}`,
    ...(w.next && w.next.start > today ? [`🆕${w.next.label}は${w.next.start.length < 10 ? `${Number(w.next.start.slice(5, 7))}月` : jpDate(w.next.start)}スタート`] : []),
    `📺見放題 ${w.services.slice(0, 2).join('・')}${w.services.length > 2 ? 'ほか' : ''}（${m}/${d}確認）`,
    `くわしく👉 ${w.url}`, '#アニメ',
  ].join('\n');
  const fit = [sentences.slice(0, 2).join(''), sentences[0] ?? ''].find((x) => len(text(x)) <= max);
  const story = fit ?? [...sentences[0]].slice(0, max - len(text('')) - 1).join('') + '…';
  return { text: text(story), link: { uri: w.url, title: `『${w.title}』あらすじ・配信先｜アニメネット`, description: sentences[0] ?? '' }, image: w.image };
}

/** これまでに作品紹介で出した作品のURL（Bluesky の投稿一覧から。ログイン不要）。読めなければ止める（同じ作品を二重に出さないため） */
async function introducedUrls(handle) {
  const urls = [];
  let cursor = '';
  // 1日5本ほど投稿するので、1,000本でおよそ半年分（冬アニメ紹介＋一気見で80日ほど続くので、2か月分では足りず同じ作品がまた出る）
  for (let i = 0; i < 10; i++) {
    const r = await fetch(`https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(handle)}&limit=100${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    if (!r.ok) throw new Error(`bluesky feed: HTTP ${r.status}`);
    const j = await r.json();
    for (const { post } of j.feed ?? []) {
      const t = post?.record?.text ?? '';
      if (/アニメ紹介$/.test(t.split('\n')[0])) urls.push(...(t.match(/https:\/\/\S+/g) ?? []));
    }
    cursor = j.cursor ?? '';
    if (!cursor) break;
  }
  return urls;
}

/** 新着ニュース：この3日で確認した・発表から21日以内の記事のうち、まだ投稿していない新しい1本。ranking なら「今週のランキング」の記事だけ */
export function buildNews(data, posted, max, ranking, today = jstToday().ymd) {
  return (data.news ?? [])
    .filter((n) => daysTo(n.checkedAt, today) <= 3 && daysTo(n.date, today) <= 21 && !posted.includes(n.url) && (!ranking || n.url.endsWith('-weekly-anime-ranking/')))
    .slice(0, 1)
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

/** リンクカードの画像。失敗しても画像なしで投稿する */
async function blueskyThumb(s, url) {
  try {
    const img = await fetch(url);
    const body = await img.arrayBuffer();
    if (!img.ok || body.byteLength > 950000) return undefined;
    const r = await fetch('https://bsky.social/xrpc/com.atproto.repo.uploadBlob', { method: 'POST', headers: { 'Content-Type': img.headers.get('Content-Type') ?? 'image/png', Authorization: `Bearer ${s.accessJwt}` }, body });
    return (await r.json()).blob;
  } catch (e) { log(e); return undefined; }
}

async function postBluesky(s, text, link, image) {
  const thumb = image ? await blueskyThumb(s, image) : undefined;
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
    body: JSON.stringify({ repo: s.did, collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, facets, langs: ['ja'], ...(link ? { embed: { $type: 'app.bsky.embed.external', external: { ...link, thumb } } } : {}), createdAt: new Date().toISOString() } }),
  });
  if (!r.ok) throw new Error(`bluesky post: HTTP ${r.status}`);
  console.log('bluesky: posted');
}

const THREADS = 'https://graph.threads.com';

/** 使うトークン。KV には「どの THREADS_TOKEN から延長したものか」も残し、シークレットを入れ替えたら新しい方を使う */
async function savedThreadsToken(env) {
  const saved = env.TOKENS ? await env.TOKENS.get('threads', 'json') : null;
  return saved && saved.from === env.THREADS_TOKEN ? saved.token : env.THREADS_TOKEN;
}

async function threadsToken(env) {
  const token = await savedThreadsToken(env);
  // 長期トークンは60日で切れるので、毎回延長して保存する（延長できるのは発行から24時間以上たってから。それまでは今のまま使う）
  const r = await fetch(`${THREADS}/refresh_access_token?grant_type=th_refresh_token&access_token=${encodeURIComponent(token)}`).then((x) => x.json()).catch(() => ({}));
  if (!r.access_token) { console.log(`threads refresh: ${r.error?.message ?? 'no token'}`); return token; }
  if (env.TOKENS) await env.TOKENS.put('threads', JSON.stringify({ from: env.THREADS_TOKEN, token: r.access_token }));
  return r.access_token;
}

async function threadsApi(path, params, method = 'GET') {
  const r = await fetch(`${THREADS}/v1.0/${path}?${new URLSearchParams(params)}`, { method });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`threads ${path.split('/').pop()}: HTTP ${r.status} ${[j.error?.message, j.error?.code, j.error?.error_subcode, j.error?.error_user_msg].filter((x) => x != null).join(' / ')}`);
  return j;
}

/** これまでの投稿に入っているURL。読めなければ止める（同じニュースを二重に投稿しないため） */
async function threadsPostedTexts(token) {
  const j = await threadsApi('me/threads', { fields: 'text', limit: '100', access_token: token });
  return (j.data ?? []).map((x) => x.text ?? '');
}

const firstLines = (t) => t.split('\n').slice(0, 2).join('\n');
const onThreads = async (token, text) => (await threadsPostedTexts(token)).some((t) => firstLines(t) === firstLines(text));

const sleep = (sec) => new Promise((r) => setTimeout(r, sec * 1000));

async function postThreadsOnce(token, params) {
  const c = await threadsApi('me/threads', { media_type: 'TEXT', ...params, access_token: token }, 'POST');
  // 準備完了と返っても、すぐ公開すると「Fatal」で失敗することがある。公式の目安どおり30秒待つ
  await sleep(30);
  for (let i = 0; i < 6; i++) {
    const { status, error_message: e } = await threadsApi(c.id, { fields: 'status,error_message', access_token: token });
    if (status === 'FINISHED') break;
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`threads container: ${status} ${e ?? ''}`);
    await sleep(10);
  }
  await threadsApi('me/threads_publish', { creation_id: c.id, access_token: token }, 'POST');
}

/** 失敗したら2回までやり直す。最後の1回はトピックとリンクカードを外す（本文にURLは残る） */
async function postThreads(token, fullText, link) {
  // Threads のタグは1投稿に1つだけ。本文の最後の #タグ行は外して「アニメ」のトピックを付ける
  const text = fullText.replace(/\n#[^\n]*$/, '');
  const rich = { text, topic_tag: 'アニメ', link_attachment: link };
  const tries = [rich, rich, { text }];
  for (const [i, params] of tries.entries()) {
    try {
      await postThreadsOnce(token, params);
      console.log(`threads: posted (${i + 1})`);
      return;
    } catch (e) {
      log(e);
      if (i === tries.length - 1) throw new Error('threads: gave up');
      await sleep(15);
      // エラーでも実は公開されていることがあるので、二重投稿になる前に確かめる（最初の2行は投稿ごとに違う）
      if (await onThreads(token, text)) return;
    }
  }
}

// 日本時間の「時」ごとの投稿
const INTRO = 17;
const TONIGHT = 19;
const RANKING = 21;
const isRanking = (hour) => hour === RANKING;
const isNews = (hour) => [9, 14, RANKING].includes(hour);
/** 今夜のアニメを出す「時」。比べる2週間は1日ごとに22時と19時を入れ替える（2週間で、どの曜日も両方を1回ずつ試せる） */
export const tonightHour = (ymd) => (ymd >= '2026-12-26' && ymd <= '2027-01-08' && daysTo('2026-12-26', ymd) % 2 === 0 ? 22 : TONIGHT);
/** この「時」に投稿するか。昼のニュースは火・木・土、21時は日曜のランキングだけ */
export function isSlot(hour, { ymd, wd } = jstToday()) {
  if (hour === 14) return [2, 4, 6].includes(wd);
  if (hour === RANKING) return wd === 0;
  return hour === INTRO || hour === 9 || hour === tonightHour(ymd);
}
const loadData = () => fetch('https://anime-net.com/data/social.json').then((r) => r.json());
const log = (e) => console.log(String(e));

async function runBluesky(hour, env, data, introduced) {
  const s = await loginBluesky(env);
  const p = isNews(hour) ? buildNews(data, await postedUrls(s), 300, isRanking(hour))[0]
    : hour === INTRO ? buildIntro(data, introduced, 300) ?? buildCountdown(data, 300) ?? buildBinge(data, introduced, 300)
    : { text: buildText(data, 300) };
  if (p?.text) await postBluesky(s, p.text, p.link, p.image);
}

async function runThreads(hour, env, data, introduced) {
  const token = await threadsToken(env);
  const p = isNews(hour) ? buildNews(data, (await threadsPostedTexts(token)).flatMap((t) => t.match(/https:\/\/\S+/g) ?? []), 480, isRanking(hour))[0]
    : hour === INTRO ? buildIntro(data, introduced, 500, undefined, threadsChars) ?? buildCountdown(data, 500, undefined, threadsChars) ?? buildBinge(data, introduced, 500, undefined, threadsChars)
    : { text: buildText(data, 500, threadsChars) };
  // Bluesky だけ失敗した次の日は同じ作品が選ばれるので、Threads に出ていれば飛ばす
  if (p?.image && (await onThreads(token, p.text))) return;
  if (p?.text) await postThreads(token, p.text, p.link?.uri ?? data.scheduleUrl);
}

/** hour は日本時間の「時」。片方が失敗しても、もう片方は投稿する */
export async function run(hour, env) {
  if (!isSlot(hour)) return;
  const data = await loadData();
  // 紹介する作品は1回だけ選び、Bluesky と Threads で同じ作品にする
  const introduced = hour === INTRO && data.intro ? await introducedUrls(env.BSKY_HANDLE ?? '') : [];
  await Promise.all([
    env.BSKY_HANDLE && env.BSKY_APP_PASSWORD ? runBluesky(hour, env, data, introduced).catch(log) : null,
    env.THREADS_TOKEN ? runThreads(hour, env, data, introduced).catch(log) : null,
  ]);
}

/** Threads につながっているかの表示（トークンは出さない） */
async function threadsStatus(env) {
  if (!env.THREADS_TOKEN) return '未設定（THREADS_TOKEN がありません）';
  const kv = env.TOKENS ? '' : '／注意：KV「TOKENS」が未設定のため、60日で切れます';
  return threadsApi('me', { fields: 'username', access_token: await savedThreadsToken(env) })
    .then((j) => `接続OK（@${j.username}）${kv}`, () => 'つながりません（トークンを入れ直してください）');
}

export default {
  // ブラウザで Worker のURLを開くと、今日の投稿文を表示するだけ（投稿はしない）。確認用
  async fetch(_req, env) {
    const data = await loadData();
    const introduced = await introducedUrls(env.BSKY_HANDLE ?? '').catch(() => []);
    const parts = [
      ['Threads', await threadsStatus(env)],
      ['17:19 季節アニメの紹介（まだ紹介していない作品から。終わったら一気見アニメ紹介）', (buildIntro(data, introduced, 300) ?? buildCountdown(data, 300) ?? buildBinge(data, introduced, 300))?.text],
      ['9:19（毎日）・14:19（火木土）新着ニュース（いちばん新しい記事。投稿済みは飛ばす）', buildNews(data, [], 300)[0]?.text],
      [`${tonightHour(jstToday().ymd)}:19 今夜のアニメ`, buildText(data, 300)],
    ];
    return new Response(parts.map(([k, t]) => `【${k}】\n${t ?? '今日の投稿はありません'}`).join('\n\n----\n\n'), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(event, env) {
    await run(new Date(event.scheduledTime + 9 * 3600 * 1000).getUTCHours(), env).catch(log);
  },
};
