// 公開した後の確認：代表のページが開くかと、前回の点検（site-check.json）と比べて悪くなっていないかを見る。
// 使い方: node scripts/check-live.mjs <前回のsite-check.json>   悪い所があれば終了コード1（戻すかは KAIZEN_GUIDE.md の3節）
import { readFile } from 'node:fs/promises';

const SITE = 'https://anime-net.com';
const PAGES = ['/', '/anime/', '/anime/ranking/', '/anime/schedule/', '/manga/', '/studio/', '/seiyu/', '/news/', '/guide/', '/en/', '/jujutsu-kaisen/anime/'];
const bad = [];

for (const p of PAGES) {
  const r = await fetch(SITE + p).catch((e) => ({ status: e.message }));
  const html = r.status === 200 ? await r.text() : '';
  if (r.status !== 200 || !html.includes('</main>') || html.length < 5000) bad.push(`${p} が正しく開かない（${r.status}・${html.length}文字）`);
}
const now = await (await fetch(`${SITE}/data/site-check.json`)).json().catch(() => null);
if (!now) bad.push('site-check.json が読めない（点検かビルドが止まっている可能性）');
else {
  const age = (Date.now() - Date.parse(now.checkedAt)) / 36e5;
  if (age > 48) bad.push(`点検が${Math.round(age)}時間前のまま（ビルドが止まっている可能性）`);
  const old = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : null;
  if (old) {
    const drop = (k, name, rate) => { if (now.totals[k] < old.totals[k] * (1 - rate)) bad.push(`${name}が減った ${old.totals[k]}→${now.totals[k]}`); };
    drop('pages', 'ページ数', 0.02);
    drop('sitemap', 'サイトマップの件数', 0.1);
    drop('ads', '広告リンク', 0.02);
    for (const k of ['orphan', 'broken', 'anchor', 'sitemap', 'title']) if (now.counts[k] > (old.counts[k] ?? 0)) bad.push(`点検の${k}が増えた ${old.counts[k] ?? 0}→${now.counts[k]}`);
  }
  console.log(now.checkedAt, JSON.stringify(now.totals), JSON.stringify(now.counts));
}
console.log(bad.length ? `悪い所 ${bad.length}件\n- ${bad.join('\n- ')}` : '悪い所なし');
process.exitCode = bad.length ? 1 : 0;
