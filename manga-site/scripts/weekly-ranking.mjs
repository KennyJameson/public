// 毎週日曜の「今週のランキング」記事と画像を作る（WEEKLY_RANKING_GUIDE.md）。
// 使い方:
//   NODE_USE_ENV_PROXY=1 node scripts/weekly-ranking.mjs draft [ranking-top.json のURLかファイル]
//     → src/data/weekly-ranking/<今日>.json（順位の記録）と src/data/news/<今日>-weekly-anime-ranking.json（記事の下書き。TODO を書く）
//   NODE_USE_ENV_PROXY=1 node scripts/weekly-ranking.mjs card
//   NODE_USE_ENV_PROXY=1 node scripts/weekly-ranking.mjs video [秒,秒,…]
//     → /tmp/weekly-ranking/<今日>_ランキング動画.mp4（TikTok・YouTubeショート用、縦・約22秒）。秒を書くと、その時点の静止画だけ作る
//   （card の出力）public/images/news/<slug>-1.webp（記事用）と /tmp/weekly-ranking/<今日>_今週のランキング.jpg（SNS用）を作り、記事に画像と権利表記を入れる
import { readFile, writeFile, readdir, mkdir, copyFile, access, stat, rm } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import sharp from 'sharp';

const WEEK_DIR = 'src/data/weekly-ranking';
const TMP = '/tmp/weekly-ranking';
const fail = (m) => { console.error(`NG ${m}`); process.exit(1); };
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));
const writeJson = (p, d) => writeFile(p, JSON.stringify(d, null, 1) + '\n');
const exists = (p) => access(p).then(() => true, () => false);
// 試し作りのときだけ RANKING_DATE=YYYY-MM-DD で日付を変えられる
const today = process.env.RANKING_DATE ?? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const slug = `${today}-weekly-anime-ranking`;
const weekFile = `${WEEK_DIR}/${today}.json`;
const newsFile = `src/data/news/${slug}.json`;
const images = (await readJson('src/data/ranking-images.json')).works;

const wd = (d) => '日月火水木金土'[new Date(`${d}T00:00:00Z`).getUTCDay()];
const jaDate = (d) => `${Number(d.slice(0, 4))}年${Number(d.slice(5, 7))}月${Number(d.slice(8, 10))}日`;
/** 「1月10日（日）から」「2027年2月予定」 */
const startText = (s, [open, close, from]) => {
  if (!s) return '放送日は未発表';
  if (s.length < 10) return s.length === 7 ? `${Number(s.slice(0, 4))}年${Number(s.slice(5, 7))}月予定` : `${s}年予定`;
  return `${Number(s.slice(5, 7))}月${Number(s.slice(8, 10))}日${open}${wd(s)}${close}${from}`;
};
/** 作品名から期の名前を取り出す（「第2期」など）。新作は「新作」 */
const subOf = (x) => {
  const rest = x.title.startsWith(x.name) ? x.title.slice(x.name.length).trim() : '';
  if (x.kind === 'リメイク') return `${rest}（リメイク）`.replace(/^（リメイク）$/, 'リメイク');
  return rest || (x.kind === '新作' ? '新作' : '続編');
};
const moveOf = (x) => (x.prev === undefined ? '' : x.prev === null ? 'NEW' : x.prev > x.rank ? `▲${x.prev - x.rank}` : x.prev < x.rank ? `▼${x.rank - x.prev}` : '→');

async function draft(from = 'https://anime-net.com/data/ranking-top.json') {
  if (await exists(newsFile)) fail(`今日の記事がもうある: ${newsFile}`);
  let top;
  if (from.startsWith('http')) {
    const res = await fetch(from, { signal: AbortSignal.timeout(60000) });
    if (!res.ok) fail(`ランキングのデータが読めない（HTTP ${res.status}）: ${from}`);
    top = await res.json();
  } else top = await readJson(from);
  if (!(top.items?.length >= 10)) fail('ランキングが10作品に足りない');
  if (Date.now() - Date.parse(top.updatedAt) > 36 * 3600e3) fail(`順位のデータが古い（${top.updatedAt}）。毎朝のビルドが止まっているかもしれない`);

  const files = (await readdir(WEEK_DIR)).filter((f) => f.endsWith('.json') && f.slice(0, 10) < today).sort();
  const last = files.length ? await readJson(`${WEEK_DIR}/${files.at(-1)}`) : null;
  // 季節が変わった週は比べない
  const prev = last?.season === top.season ? last : null;
  const gap = prev ? Math.round((Date.parse(today) - Date.parse(prev.date)) / 86400e3) : 0;
  const since = gap === 7 ? '先週' : '前回';
  const prevTop10 = new Map((prev?.items ?? []).filter((x) => x.rank <= 10).map((x) => [x.id, x.rank]));
  // NEW は「前の回のTOP10にいなかった作品」
  const ten = top.items.slice(0, 10).map((x) => ({ ...x, sub: subOf(x), ...(prev && { prev: prevTop10.get(x.id) ?? null }) }));
  const out = prev ? [...prevTop10].filter(([id]) => !ten.some((x) => x.id === id)).map(([id, rank]) => ({ id, rank, name: top.items.find((x) => x.id === id)?.title ?? id, now: top.items.find((x) => x.id === id)?.rank ?? '31位以下' })) : [];

  await writeJson(weekFile, {
    date: today, season: top.season, label: top.label, preview: top.preview, updatedAt: top.updatedAt,
    ...(prev && { comparedWith: prev.date }),
    points: ['TODO', 'TODO', 'TODO'],
    items: top.items.map(({ rank, id, score, title }) => ({ rank, id, score, title })),
    top10: ten.map(({ id, sub, start, prev: p }) => ({ id, sub, start, ...(prev && { prev: p }) })),
  });
  const kind = top.preview ? '期待度ランキング' : '今週のランキング';
  const first = ten[0];
  await writeJson(newsFile, {
    slug, date: today, tag: 'ランキング',
    title: 'TODO', headline: `${top.label} ${kind}TOP10（${Number(today.slice(5, 7))}月${Number(today.slice(8, 10))}日）`,
    subject: `${top.label} ${kind}`, short: 'TODO', description: 'TODO',
    ...(first.pv && { video: { id: first.pv.id, title: first.pv.title, channel: first.pv.channel } }),
    publishedAt: `${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16)}+09:00`,
    lead: ['TODO'],
    factsTitle: `${kind}TOP10`,
    facts: ten.map((x) => [`${x.rank}位（${x.score}点）`, [
      `${x.title}${x.kind === '続編' ? '' : `（${x.kind}）`}`,
      prev && (x.prev === null ? `${since}はTOP10の外（NEW）` : x.prev === x.rank ? `${since}と同じ` : `${since}${x.prev}位から${moveOf(x)}`),
      startText(x.start, ['（', '）', 'から']),
    ].filter(Boolean).join('｜')]),
    sections: [
      { h: 'TODO', p: ['TODO'], cta: { name: `『${first.name}』のページを見る`, href: first.href ?? '/anime/ranking/' } },
      { h: '点数は公開データから自動で計算', p: [
        `${top.preview ? '期待度' : '点数'}は、アニメネットが独自に計算した100点満点の点数です。視聴記録サービスAnnictの登録者数とその伸び、Googleで作品名が検索された回数とその伸び、Wikipediaの記事が見られた回数、海外の視聴記録サービスAniListの登録者数を合わせています。作品の面白さを決めるものではなく、注目度の目安です。`,
        `順位は${jaDate(today)}時点のものです。${prev ? `矢印は${jaDate(prev.date)}のランキングとの差です。` : ''}毎日更新している最新の順位や、11位から先、急上昇・新作だけのランキングは、下のボタンから見られます。`,
      ], cta: { name: '最新の今期アニメランキングを見る', href: '/anime/ranking/' } },
    ],
    checkedAt: today,
    sources: [
      { name: 'アニメネット 今期アニメランキング', url: 'https://anime-net.com/anime/ranking/' },
      { name: 'Annict', url: 'https://annict.com/' }, { name: 'AniList', url: 'https://anilist.co/' },
      { name: 'Wikimedia Pageviews', url: 'https://pageviews.wmcloud.org/' },
    ],
  });

  console.log(`${top.label}（${top.preview ? '放送前＝期待度' : '放送中'}）${prev ? `／比べる相手 ${prev.date}` : '／比べる相手なし（矢印なし）'}`);
  for (const x of ten) console.log([`${x.rank}位`, moveOf(x) || '-', `${x.score}点`, x.id, x.title, x.kind, `Wikipedia ${x.wikiGrowth ?? '-'}%`, `Annict +${x.annictUp}（${x.annictDays}日）`, x.href, (await exists(`scripts/ranking-card/cut/${x.id}.jpg`)) && images[x.id]?.credit ? '画像あり' : '★画像なし'].join('\t'));
  for (const x of out) console.log(`TOP10から外れた: ${x.name}（${x.rank}位 → 今 ${x.now}）`);
  console.log(`\n書くところ: ${weekFile} の points／${newsFile} の TODO`);
}

const FONTS = {
  'sans.ttf': 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf',
  'anton.ttf': 'https://raw.githubusercontent.com/google/fonts/main/ofl/anton/Anton-Regular.ttf',
};
async function chrome() {
  const pw = '/opt/pw-browsers';
  const found = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', ...(await readdir(pw).catch(() => [])).filter((d) => /^chromium-\d+$/.test(d)).map((d) => `${pw}/${d}/chrome-linux/chrome`)];
  for (const p of found) if (p && (await exists(p))) return p;
  return fail('Chrome が見つからない（環境変数 CHROME に場所を書く）');
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** フォント・ロゴ・切り抜き画像を作業場所にそろえて、10作品ぶんの表示用の中身を返す */
async function prepare(w) {
  await mkdir(TMP, { recursive: true });
  for (const [f, url] of Object.entries(FONTS)) if (!(await exists(`${TMP}/${f}`))) {
    const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) fail(`フォントが取れない（HTTP ${res.status}）: ${url}`);
    await writeFile(`${TMP}/${f}`, Buffer.from(await res.arrayBuffer()));
  }
  for (const f of ['card.css', 'mio.webp', 'logo.svg']) await copyFile(`scripts/ranking-card/${f}`, `${TMP}/${f}`);
  const list = [];
  for (const [i, x] of w.top10.entries()) {
    const it = w.items[i], im = images[x.id] ?? {};
    const cut = `scripts/ranking-card/cut/${x.id}.jpg`;
    const pic = !!im.credit && (await exists(cut));
    if (pic) await copyFile(cut, `${TMP}/${x.id}.jpg`);
    const name = im.name ?? it.title.replace(new RegExp(`\\s*${x.sub.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`), '');
    list.push({ ...x, rank: it.rank, score: it.score, title: it.title, name, mv: moveOf({ rank: it.rank, prev: x.prev }), pic, im });
  }
  return list;
}
const readWeek = () => readJson(weekFile).catch(() => fail(`先に draft を動かす（${weekFile} が無い）`));
const sinceOf = (w) => w.comparedWith && (Date.parse(w.date) - Date.parse(w.comparedWith) === 7 * 86400e3 ? '先週' : '前回');

async function card() {
  const w = await readWeek();
  const n = await readJson(newsFile);
  if (w.points?.length !== 3 || w.points.some((p) => !p || p === 'TODO')) fail('points（ランキングから見えること）を3つ書く');
  const list = await prepare(w);
  const credits = list.filter((x) => x.pic).map((x) => ({ rank: x.rank, work: x.im.work ?? x.title, credit: x.im.credit, release: x.im.release }));
  let cards = '';
  for (const x of list) {
    const { name, mv, pic } = x;
    cards += `<div class="card r${x.rank}"${x.rank === 2 ? ' style="--a:#fff;--b:#b9c2cc"' : x.rank === 3 ? ' style="--a:#ffd9b8;--b:#c8763a"' : ''}><div class="no${x.rank < 4 ? ' top' : ''}"><b>${x.rank}</b><i>位</i>${mv && `<span class="mv${mv === 'NEW' ? ' new' : ''}">${mv}</span>`}</div>`
      + `<div class="art" style="--c1:#ea551b;--c2:#7a2606">${pic ? `<img class="pic" src="${x.id}.jpg">` : '<div class="noimg"></div>'}</div>`
      + `<div class="names"><div class="t${name.includes('|') ? '' : ' wrap'}">${esc(name).replaceAll('|', '<br>')}</div><div class="s">${esc(x.sub)}</div></div>`
      + `<div class="ft"><span class="dt">${startText(x.start, ['(', ')', '〜'])}</span><span class="sc"><b>${x.score}</b><i>点</i></span></div></div>`;
  }
  const maru = (r) => String.fromCodePoint(0x245f + r);
  const since = sinceOf(w);
  const season = w.label.replace(/アニメ$/, '');
  const html = `<!doctype html><html lang="ja"><meta charset="utf-8"><link rel="stylesheet" href="card.css"><div class="bg"></div><div class="hd"><img class="mio" src="mio.webp"></div><img class="logo" src="logo.svg"><div class="upd">${jaDate(w.date)}時点</div>`
    + `<h1><span class="a"><em>${esc(season)}</em>アニメ${w.preview ? '期待度' : '今週の'}</span><span class="b">ランキング<em>TOP10</em></span></h1><div class="grid">${cards}</div>`
    + `<div class="foot"><h2>ランキングから見えること</h2><ul>${w.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul><div class="note"><b>毎日更新 anime-net.com/anime/ranking/</b><br>アニメネット独自の${w.preview ? '期待度' : '点数'}（100点満点）。<br>登録数・検索数・Wikipedia閲覧数などから集計。<br>${since ? `矢印は${since}（${Number(w.comparedWith.slice(5, 7))}/${Number(w.comparedWith.slice(8, 10))}）との差。NEWはTOP10に登場。` : '同じ点数は小数点以下の差で順位を決定。'}<br>出典：Annict／AniList／Wikimedia／Google<br>人物はAIキャラ「みお」</div></div>`
    + `<div class="cr">画像：PR TIMES掲載の各社プレスリリースより（一部を拡大・過去シーズンの画像を含む）　${credits.map((c) => `${maru(c.rank)}${esc(c.credit)}`).join('　')}</div>`
    + `<script>document.fonts.ready.then(()=>{const fit=(e,w,h)=>{let f=parseFloat(getComputedStyle(e).fontSize);while(f>9&&(e.scrollWidth>w||e.offsetWidth>w||e.offsetHeight>h)){f-=.5;e.style.fontSize=f+'px'}};document.querySelectorAll('.t').forEach(e=>fit(e,204,70));document.querySelectorAll('.s').forEach(e=>fit(e,204,24));document.querySelectorAll('.foot li').forEach(e=>fit(e,590,40));fit(document.querySelector('.cr'),1032,70)})</script></html>`;
  await writeFile(`${TMP}/card.html`, html);
  await promisify(execFile)(await chrome(), ['--headless', '--no-sandbox', '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=2', '--virtual-time-budget=5000', '--window-size=1080,1350', `--screenshot=${TMP}/card.png`, `file://${TMP}/card.html`], { timeout: 90000 });

  const src = `/images/news/${slug}-1.webp`;
  await mkdir('public/images/news', { recursive: true });
  let quality = 84;
  do { await sharp(`${TMP}/card.png`).resize(1080).webp({ quality }).toFile(`public${src}`); quality -= 6; } while ((await stat(`public${src}`)).size > 280 * 1024 && quality > 40);
  const sns = `${TMP}/${today}_今週のランキング.jpg`;
  await sharp(`${TMP}/card.png`).resize(1080).jpeg({ quality: 90 }).toFile(sns);
  n.images = [{
    src, width: 1080, height: 1350, alt: `${w.label}${w.preview ? '期待度' : '今週の'}ランキングTOP10（${jaDate(w.date)}時点）`,
    credit: `ランキング・画像作成：アニメネット${credits.length ? '（各作品の画像は一部を拡大して使用。過去シーズンの画像を含みます）' : ''}`,
    ...(credits.length && { credits: credits.map(({ rank, ...c }) => c) }),
  }];
  await writeJson(newsFile, n);
  console.log(`OK 記事用 public${src}（${Math.round((await stat(`public${src}`)).size / 1024)}KB）／SNS用 ${sns}\n公式画像 ${credits.length}作品。${sns} を Read で開いて目で確かめること`);
}

/** Chrome を1つ立ち上げて、開いたタブごとに命令を送れるようにする（DevTools Protocol。追加のパッケージは使わない） */
async function openChrome(dir = 'chrome', flags = []) {
  const proc = spawn(await chrome(), [...flags, '--headless', '--no-sandbox', '--allow-file-access-from-files', '--hide-scrollbars', '--remote-debugging-port=0', `--user-data-dir=${TMP}/${dir}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, ng) => {
    let s = '';
    const timer = setTimeout(() => ng(new Error('Chrome が起動しない')), 30000);
    proc.stderr.on('data', (d) => { const m = (s += d).match(/listening on (ws:\S+)/); if (m) { clearTimeout(timer); ok(m[1]); } });
  });
  const ws = new WebSocket(url);
  await new Promise((ok, ng) => { ws.onopen = ok; ws.onerror = ng; });
  let seq = 0;
  const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (!w) return; wait.delete(m.id); m.error ? w.ng(new Error(m.error.message)) : w.ok(m.result); };
  const send = (method, params = {}, sessionId) => new Promise((ok, ng) => { wait.set(++seq, { ok, ng }); ws.send(JSON.stringify({ id: seq, method, params, sessionId })); });
  const tab = async (page, width, height) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const run = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Page.navigate', { url: page }, sessionId);
    for (let i = 0; !(await run(`location.href !== 'about:blank' && document.readyState === 'complete'`)); i++) { if (i > 200) throw new Error('動画のページが開かない'); await new Promise((r) => setTimeout(r, 50)); }
    await run('ready');
    return { run, jpg: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 92 }, sessionId)).data, 'base64') };
  };
  return { tab, close: () => { ws.close(); proc.kill(); } };
}

async function video(at) {
  const w = await readWeek();
  const list = await prepare(w);
  // いつもは3D版。RANKING_VIDEO=2d で前の平らな動画（3Dが描けないときの予備）
  const flat = process.env.RANKING_VIDEO === '2d', html = flat ? 'video.html' : 'video3d.html';
  for (const f of flat ? [html] : [html, 'video3d.bundle.js']) await copyFile(`scripts/ranking-card/${f}`, `${TMP}/${f}`);
  const since = sinceOf(w);
  const data = {
    season: w.label, kind: w.preview ? '期待度' : '今週の', asOf: `${Number(w.date.slice(5, 7))}/${Number(w.date.slice(8, 10))}時点`,
    items: list.map((x) => ({
      rank: x.rank, score: x.score, name: x.name, sub: x.sub, start: startText(x.start, ['(', ')', '〜']), pic: x.pic ? `${x.id}.jpg` : null, credit: x.pic ? x.im.credit : '',
      mv: x.mv, move: !x.mv ? '' : x.mv === 'NEW' ? 'NEW' : x.mv === '→' ? `${since}と同じ` : `${since}から${x.mv}`,
    })),
  };
  await writeFile(`${TMP}/video-data.js`, `window.DATA=${JSON.stringify(data)}`);
  const FPS = 30, page = `file://${TMP}/${html}`;
  // 3Dは重いので、Chrome を3つ立ち上げて手分けする
  const flags = flat ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const chromes = [];
  const open = async (i) => { const c = await openChrome(`chrome${i}`, flags); chromes.push(c); const tab = await c.tab(page, 1080, 1920); return { run: tab.run, shot: async (t) => { if (!flat) return Buffer.from(await tab.run(`frame(${t})`), 'base64'); await tab.run(`at(${t})`); return tab.jpg(); } }; };
  try {
    const first = await open(0);
    const T = await first.run('T');
    if (at) {
      for (const t of at.split(',').map(Number)) { await writeFile(`${TMP}/video-${t}.jpg`, await first.shot(t)); console.log(`${TMP}/video-${t}.jpg`); }
      return;
    }
    const dir = `${TMP}/frames`;
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const N = Math.round(T * FPS);
    const tabs = [first, await open(1), await open(2)];
    let next = 0;
    await Promise.all(tabs.map(async (tab) => { for (let i; (i = next++) < N; ) await writeFile(`${dir}/${String(i).padStart(4, '0')}.jpg`, await tab.shot(i / FPS)); }));
    const out = `${TMP}/${today}_ランキング動画.mp4`;
    // 音（scripts/ranking-card/bgm.m4a）は自作で、順位の出る時間に合わせてある。video3d.html・video.html の時間を変えたら音も作り直す
    // 最後に、アニメネットのロゴの場面（logo-end.mp4、約2.4秒・音つき）をつなげる。ニュース動画と同じ形（2026-12-25 ユーザー決定）
    const v = 'fps=30,setsar=1,scale=in_range=auto:out_range=tv,format=yuv420p', a = 'aformat=sample_rates=44100:channel_layouts=stereo';
    const join = `[0:v]trim=duration=${T},${v}[v0];[2:v]${v}[v1];[1:a]${a},apad,atrim=duration=${T}[a0];[2:a]${a}[a1];[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]`;
    await promisify(execFile)('ffmpeg', ['-v', 'error', '-y', '-framerate', String(FPS), '-i', `${dir}/%04d.jpg`, '-i', 'scripts/ranking-card/bgm.m4a', '-i', 'scripts/ranking-card/logo-end.mp4', '-filter_complex', join, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out], { timeout: 300000 });
    await rm(dir, { recursive: true, force: true });
    console.log(`OK ${out}（ランキング${T}秒＋最後のロゴ・${((await stat(out)).size / 1024 / 1024).toFixed(1)}MB）`);
  } finally { for (const c of chromes) c.close(); }
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'draft') await draft(arg);
else if (cmd === 'card') await card();
else if (cmd === 'video') await video(arg);
else fail('使い方: node scripts/weekly-ranking.mjs draft|card|video');
