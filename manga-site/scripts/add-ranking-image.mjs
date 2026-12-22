// 今週のランキング画像に入れる公式画像を1作品ぶん用意する（WEEKLY_RANKING_GUIDE.md）。PR TIMES の画像だけ。
// 使い方: NODE_USE_ENV_PROXY=1 node scripts/add-ranking-image.mjs <作品ID> <画像URL> <左,上,幅>
//           --credit "©…（リリースの表記どおり）" --release <リリースのURL> [--work 作品名] [--name "画像の中の|作品名"]
//   <左,上,幅> は元の画像の何割の位置かを 0〜1 で書く（例 0.1,0.05,0.8）。高さは枠の形（244:160）から決まる
//   → scripts/ranking-card/cut/<作品ID>.jpg と src/data/ranking-images.json を更新する。切り抜きと拡大・縮小だけで、色や絵は変えない
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const { values: o, positionals: [id, url, box] } = parseArgs({ allowPositionals: true, options: { credit: { type: 'string' }, release: { type: 'string' }, work: { type: 'string' }, name: { type: 'string' } } });
const fail = (m) => { console.error(`NG ${m}`); process.exit(1); };
const [W, H] = [732, 480];
if (!/^[A-Za-z0-9_-]+$/.test(id ?? '')) fail('作品IDがおかしい');
if (!/[©ⓒ]|\([cC]\)/.test(o.credit ?? '')) fail('--credit に権利表記（©…）が必要');
if (!/^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/[\d.]+\.html$/.test(o.release ?? '')) fail('--release は PR TIMES のリリースのURL');
const u = URL.parse(url ?? '');
if (u?.protocol !== 'https:' || u.hostname !== 'prcdn.freetls.fastly.net' || !u.pathname.startsWith('/release_image/')) fail('PR TIMES の画像（https://prcdn.freetls.fastly.net/release_image/…）だけ使える');
const [x, y, w] = (box ?? '').split(',').map(Number);
if (![x, y, w].every((v) => v >= 0 && v <= 1) || !w) fail('切り抜く位置は 左,上,幅 を 0〜1 で書く');

const res = await fetch(u.origin + u.pathname, { signal: AbortSignal.timeout(60000) });
if (!res.ok) fail(`画像が取れない（HTTP ${res.status}）`);
const { data: src, info: m } = await sharp(Buffer.from(await res.arrayBuffer())).rotate().toBuffer({ resolveWithObject: true });
const width = Math.round(m.width * w), height = Math.round((width * H) / W), left = Math.round(m.width * x), top = Math.round(m.height * y);
if (left + width > m.width || top + height > m.height) fail(`切り抜きが元の画像（${m.width}×${m.height}）からはみ出す（${left},${top} から ${width}×${height}）`);
if (width < 480) console.warn(`注意: 切り抜きが小さい（横${width}px）。ぼやけるかもしれない`);
await sharp(src).extract({ left, top, width, height }).resize(W, H).jpeg({ quality: 88, mozjpeg: true }).toFile(`scripts/ranking-card/cut/${id}.jpg`);

const path = 'src/data/ranking-images.json';
const data = JSON.parse(await readFile(path, 'utf8'));
const old = data.works[id] ?? {};
data.works[id] = { ...old, ...(o.name && { name: o.name }), ...(o.work && { work: o.work }), credit: o.credit, release: o.release };
await writeFile(path, JSON.stringify(data, null, 1) + '\n');
console.log(`OK scripts/ranking-card/cut/${id}.jpg（元 ${m.width}×${m.height} から ${width}×${height}）。Read で開いて目で確かめること`);
