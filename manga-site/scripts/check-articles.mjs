// 記事の点検：①報酬の出るリンクがあるか ②ほかのページから行ける入口があるか ③画像かグラフ・図があるか。
// astro build のあとに dist/ のHTMLを読んで数える（npm run build:cf の最後に毎回動く。外部には接続しない）。
//   本番のビルド   … 見つけても止めない（サイト全体の更新が止まるため）。結果を dist/data/article-check.json と data-check.json に書き、毎朝の点検が読む
//   main 以外のビルド（公開前の確認用）と --strict … 足りない記事があれば失敗にする
// 新しい記事は自動で対象になる。リンクが要らないページだけ src/data/article-check-ok.json に理由つきで書く。
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseHTML } from 'linkedom';

const DIST = 'dist';
const strict = process.argv.includes('--strict') || (!!process.env.CF_PAGES_BRANCH && process.env.CF_PAGES_BRANCH !== 'main');
const json = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));

/** 点検する記事。/guide/ の全部と、/anime/ と直下にある1枚もののページ（[season] のような自動で増えるページは除く） */
async function articlePaths() {
  const single = async (dir) => (await readdir(join('src/pages', dir))).filter((f) => f.endsWith('.astro') && !f.startsWith('[') && f !== 'index.astro' && f !== '404.astro').map((f) => `/${dir ? `${dir}/` : ''}${f.slice(0, -6)}/`);
  const guides = (await readdir('src/data/guides')).filter((f) => f.endsWith('.json')).map((f) => `/guide/${f.slice(0, -5)}/`);
  return ['/guide/', ...guides, ...(await single('anime')), ...(await single(''))];
}

/** 承認済みの広告リンクの行き先（ドメイン）と、AmazonのトラッキングIDつきリンクだけを「報酬の出るリンク」と数える */
async function paidTest() {
  const { services } = await json('src/data/affiliate.json', { services: {} });
  const urls = Object.values(services).filter((s) => !s.lock).flatMap((s) => (s.candidates ?? []).filter((c) => c.status === '承認済' && c.url).map((c) => c.url));
  const hosts = new Set(urls.map((u) => new URL(u, 'https://x').host));
  const tag = (await readFile('src/lib/amazon.ts', 'utf8')).match(/AMAZON_TAG = '([^']+)'/)[1];
  return (href) => {
    if (!URL.canParse(href, 'https://x')) return false;
    const u = new URL(href, 'https://x');
    return hosts.has(u.host) || (u.host.endsWith('amazon.co.jp') && u.searchParams.get('tag') === tag);
  };
}

async function* htmlFiles(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(p);
    else if (e.name === 'index.html') yield p;
  }
}

/** 本文にある画像・図の数。計測用の1px画像と、幅120px未満のマークやアイコンは数えない。HTMLで描いたグラフは <figure> に入れると数える */
const visuals = (document) => {
  const imgs = [...document.querySelectorAll('main img')].filter((i) => !i.closest('figure') && !(i.hasAttribute('width') && Number(i.getAttribute('width')) < 120));
  return imgs.length + document.querySelectorAll('main figure, main svg[role="img"]').length;
};

/** 全ページの共通メニューは入口に数えない（<main> の中のリンクだけ） */
const mainOf = (html) => { const a = html.indexOf('<main'); const b = html.lastIndexOf('</main>'); return a < 0 ? '' : html.slice(a, b < 0 ? undefined : b); };

async function main() {
  const paths = await articlePaths();
  const isPaid = await paidTest();
  const ok = (await json('src/data/article-check-ok.json', { ok: {} })).ok;
  const from = new Map(paths.map((p) => [p, new Set()]));
  for await (const file of htmlFiles(DIST)) {
    const self = `/${file.slice(DIST.length + 1, -'index.html'.length)}`;
    for (const [, href] of mainOf(await readFile(file, 'utf8')).matchAll(/href="(\/[^"#?]*)/g)) if (href !== self) from.get(href)?.add(self);
  }
  const rows = [];
  for (const path of paths) {
    const html = await readFile(join(DIST, path, 'index.html'), 'utf8').catch(() => null);
    if (html === null) continue; // 条件がそろわず、今は作られていないページ
    const { document } = parseHTML(html);
    const paid = [...document.querySelectorAll('main a[href]')].filter((a) => isPaid(a.getAttribute('href'))).length;
    const inbound = from.get(path);
    // 同じ種類の記事どうしのリンクだけだと、はじめての人がたどり着けない
    const entrances = [...inbound].filter((x) => !/^\/guide\/.+/.test(x) || !path.startsWith('/guide/'));
    const lack = [];
    if (!paid && !ok[path]?.paid) lack.push('報酬の出るリンクが0本');
    if (!entrances.length && !ok[path]?.entrance) lack.push('ほかのページからの入口が0（共通メニューと、記事どうしのリンクは数えない）');
    const images = visuals(document);
    if (!images && !ok[path]?.image) lack.push('画像も図も0');
    rows.push({ path, paid, entrances: entrances.length, images, lack });
  }
  return rows;
}

const pad = (n) => String(n).padStart(4);
try {
  const rows = await main();
  const bad = rows.filter((r) => r.lack.length);
  await mkdir(join(DIST, 'data'), { recursive: true });
  await writeFile(join(DIST, 'data/article-check.json'), JSON.stringify({ checkedAt: new Date().toISOString(), articles: rows.length, lacking: bad.length, items: rows }, null, 1) + '\n');
  const file = join(DIST, 'data/data-check.json');
  const data = await json(file, null);
  if (data && bad.length) {
    data.items.push(...bad.map((r) => ({ id: `article:${r.path}`, level: 'warn', title: r.path, detail: r.lack.join('・') })));
    data.warnings += bad.length;
    await writeFile(file, JSON.stringify(data, null, 1) + '\n');
  }
  console.log('報酬リンク 入口  画像・図  記事');
  for (const r of rows) console.log(`${pad(r.paid)}本 ${pad(r.entrances)}ページ ${pad(r.images)}点 ${r.lack.length ? 'NG' : 'OK'} ${r.path}${r.lack.length ? ` … ${r.lack.join('・')}` : ''}`);
  console.log(`記事の点検: ${rows.length}本中、足りない記事 ${bad.length}本`);
  if (bad.length && strict) process.exitCode = 1;
} catch (e) {
  // 点検の失敗で本番の公開を止めない
  console.error(`記事の点検が途中で止まった: ${e.message}`);
  if (strict) process.exitCode = 1;
}
