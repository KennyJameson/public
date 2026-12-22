// PR TIMES のプレスリリース画像を、ニュース記事用に取り込む（NEWS_GUIDE.md の 5-2）。
// 切り抜き・文字入れ・色変えはしない。縮小して WebP にするだけ。
// 使い方: NODE_USE_ENV_PROXY=1 node scripts/add-news-image.mjs <記事slug> <番号 1〜2> <画像URL>
//   → public/images/news/<slug>-<番号>.webp を作り、記事の images に貼る src・width・height を出す
import { mkdir, stat } from 'node:fs/promises';
import sharp from 'sharp';

const [slug, no, url] = process.argv.slice(2);
const HOST = 'prcdn.freetls.fastly.net'; // PR TIMES の画像置き場。ほかのサイトの画像は取り込まない
const fail = (m) => { console.error(`NG ${m}`); process.exit(1); };
if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(slug ?? '')) fail('記事slugの形がおかしい');
if (!/^[12]$/.test(no ?? '')) fail('番号は1か2（1記事2枚まで）');
let u;
try { u = new URL(url); } catch { fail('画像URLがおかしい'); }
if (u.protocol !== 'https:' || u.hostname !== HOST || !u.pathname.startsWith('/release_image/')) fail(`PR TIMES の画像（https://${HOST}/release_image/…）だけ使える`);

const res = await fetch(u.origin + u.pathname, { signal: AbortSignal.timeout(60000) });
if (!res.ok) fail(`画像が取れない（HTTP ${res.status}）`);
const src = Buffer.from(await res.arrayBuffer());
const src1 = `/images/news/${slug}-${no}.webp`;
const out = `public${src1}`;
await mkdir('public/images/news', { recursive: true });
let info;
for (const quality of [80, 70, 60, 50]) {
  info = await sharp(src).rotate().resize({ width: 1000, height: 1400, fit: 'inside', withoutEnlargement: true }).webp({ quality }).toFile(out);
  if ((await stat(out)).size <= 250 * 1024) break;
}
if (info.width < 600) console.warn('注意: 横600px未満の小さい画像。別の画像を選ぶほうがよい');
console.log(JSON.stringify({ src: src1, width: info.width, height: info.height }));
console.log(`${Math.round(info.size / 1024)}KB`);
