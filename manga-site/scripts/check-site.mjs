// サイト全体の点検：astro build のあとに dist/ の全ページを読み、人が気づきにくい問題を数える（外部には接続しない。npm run build:cf の最後に毎回動く）。
//   orphan … 検索に出すのに、ほかのページの本文からリンクが無いページ
//   broken … サイトの中の、行き先が無いリンク
//   anchor … 目次など、同じページの中の、行き先が無いリンク（作品ページの短い目次 ShortToc は、無い項目を画面で自動で消すので数えない）
//   empty  … 中身の無い作品へのリンク（本文の中）
//   sitemap … サイトマップにあるのに、無い・noindex・転送のページ
//   title  … 検索に出すページどうしの、同じ題名／題名・説明が無い
//   pending … 検索に出すページの「確認中」
// 見つけても公開は止めない。結果は dist/data/site-check.json。読むのは毎朝と水曜の自己改善の作業（手順は KAIZEN_GUIDE.md）。
// ケニーさんが見つけた問題は、同じ物を次から見つけられるよう、ここに点検を足す。確かめて正しかった物は src/data/site-check-ok.json に理由つきで書く。
import { readFile, readdir, writeFile, mkdir, access } from 'node:fs/promises';
import { join } from 'node:path';

const DIST = 'dist';
const SHOW = 40; // 1種類あたり、一覧に載せる数（数は counts に全部出る）
const json = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));

async function files(dir, out = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await files(p, out);
    else out.push(p);
  }
  return out;
}

/** 中身の無い作品の slug。検索の候補（search-index.json）は、中身のある作品にだけURLが入る（決まりは src/lib/franchise.ts の hasContent） */
async function emptyWorks(search) {
  const { groups } = await json('src/data/catalog/franchises.json', { groups: [] });
  if (groups.length < 1000) throw new Error(`作品一覧が${groups.length}件しかない（ビルドの中で動かす）`);
  const has = new Set(search.map((w) => w[2].split('/')[1]).filter(Boolean));
  return new Set(groups.filter((g) => !has.has(g.slug)).map((g) => g.slug));
}

const mainOf = (h) => { const a = h.indexOf('<main'); const b = h.lastIndexOf('</main>'); return a < 0 ? h : h.slice(a, b < 0 ? undefined : b); };
const hrefs = (h) => [...h.matchAll(/<a\b[^>]*?\shref="(\/(?!\/)[^"#?]*)/g)].map((m) => m[1].replaceAll('&amp;', '&'));

async function check() {
  const all = await files(DIST);
  const exists = new Set(all.map((p) => `/${p.slice(DIST.length + 1).split('\\').join('/')}`));
  const redirects = (await readFile('public/_redirects', 'utf8').catch(() => '')).split('\n').map((l) => l.trim().split(/\s+/)[0]).filter((s) => s?.startsWith('/'));
  const moved = (u) => redirects.some((r) => r === u || (r.includes('*') || r.includes(':')) && new RegExp(`^${r.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:\w+/g, '[^/]+')}$`).test(u));
  const there = (u) => { const d = decodeURI(u); return exists.has(d) || exists.has(`${d.replace(/\/$/, '')}/index.html`) || exists.has(`${d}.html`) || moved(u); };
  const search = await json(join(DIST, 'search-index.json'), []);
  const empty = await emptyWorks(search);
  const isEmpty = (u) => empty.has(u.split('/')[1]);
  const ok = (await json('src/data/site-check-ok.json', { ok: {} })).ok;

  const pages = new Map();
  const inbound = new Map();
  const broken = new Map();
  const emptyLinks = new Map();
  const anchors = new Map();
  let ads = 0;
  for (const p of all) {
    if (!p.endsWith('.html')) continue;
    const html = await readFile(p, 'utf8');
    const url = `/${p.slice(DIST.length + 1)}`.replace(/index\.html$/, '');
    if (/http-equiv="refresh"/i.test(html)) { pages.set(url, { moved: true }); continue; }
    const head = html.slice(0, html.indexOf('</head>'));
    const main = mainOf(html);
    pages.set(url, {
      noindex: /<meta[^>]+name="robots"[^>]+noindex/.test(head),
      title: head.match(/<title>([^<]*)/)?.[1]?.trim() ?? '',
      desc: /<meta[^>]+name="description"[^>]+content="[^"]+/.test(head),
      pending: main.includes('確認中'),
    });
    ads += (main.match(/rel="[^"]*sponsored/g) ?? []).length;
    const lost = new Set([...html.replace(/<nav class="stoc"[\s\S]*?<\/nav>/g, '').matchAll(/<a\b[^>]*?\shref="#([^"]+)"/g)].map((m) => m[1]).filter((x) => !html.includes(`id="${x}"`)));
    for (const x of lost) anchors.set(`#${x}`, [...(anchors.get(`#${x}`) ?? []), url]);
    for (const h of new Set(hrefs(html))) if (!there(h)) broken.set(h, [...(broken.get(h) ?? []), url]);
    for (const h of new Set(hrefs(main))) {
      if (h === url) continue;
      inbound.set(h, (inbound.get(h) ?? 0) + 1);
      if (isEmpty(h) && !isEmpty(url)) emptyLinks.set(url, (emptyLinks.get(url) ?? 0) + 1);
    }
  }

  const items = [];
  const counts = {};
  const add = (kind, list) => {
    const left = list.filter((x) => !ok[`${kind}:${x.id}`]);
    counts[kind] = left.length;
    items.push(...left.slice(0, SHOW).map((x) => ({ kind, ...x })));
  };
  const open = [...pages].filter(([u, p]) => !p.moved && !p.noindex && u !== '/404.html');
  add('orphan', open.filter(([u]) => u !== '/' && !inbound.get(u)).map(([id]) => ({ id })));
  add('broken', [...broken].sort((a, b) => b[1].length - a[1].length).map(([id, from]) => ({ id, detail: `${from.length}ページから。例 ${from[0]}` })));
  add('anchor', [...anchors].flatMap(([a, from]) => from.map((u) => ({ id: u + a }))));
  add('empty-link', [...emptyLinks].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ id, detail: `空の作品へのリンク${n}本` })));
  counts['empty-link-total'] = [...emptyLinks.values()].reduce((a, b) => a + b, 0);
  // 中身の無い作品まで検索の候補に戻ると、上の empty-link も数えられなくなるので、ここで気づく
  add('empty-search', empty.size ? [] : [{ id: '/search-index.json', detail: '全部の作品にURLが入っている' }]);
  const locs = [...(await readFile(join(DIST, 'sitemap.xml'), 'utf8')).matchAll(/<loc>([^<]+)/g)].map((m) => new URL(m[1]).pathname);
  add('sitemap', locs.flatMap((id) => { const p = pages.get(id); return !p ? [{ id, detail: 'ページが無い' }] : p.moved ? [{ id, detail: '転送' }] : p.noindex ? [{ id, detail: 'noindex' }] : []; }));
  const byTitle = Map.groupBy(open, ([, p]) => p.title);
  add('title', [
    ...open.filter(([, p]) => !p.title || !p.desc).map(([id]) => ({ id, detail: '題名か説明が無い' })),
    ...[...byTitle].filter(([t, l]) => t && l.length > 1).map(([t, l]) => ({ id: l[0][0], detail: `同じ題名が${l.length}ページ「${t}」 ${l.slice(1, 4).map(([u]) => u).join(' ')}` })),
  ]);
  add('pending', open.filter(([, p]) => p.pending).map(([id]) => ({ id })));
  return { checkedAt: new Date().toISOString(), totals: { pages: pages.size, open: open.length, sitemap: locs.length, ads, search: search.filter((w) => w[2]).length, empty: empty.size }, counts, items };
}

try {
  await access(DIST);
  const r = await check();
  await mkdir(join(DIST, 'data'), { recursive: true });
  await writeFile(join(DIST, 'data/site-check.json'), JSON.stringify(r, null, 1) + '\n');
  console.log('サイト全体の点検', JSON.stringify(r.totals), JSON.stringify(r.counts));
} catch (e) {
  // 点検の失敗で本番の公開を止めない。site-check.json が古いか無いことで、読む側が気づく
  console.error(`サイト全体の点検が途中で止まった: ${e.message}`);
}
