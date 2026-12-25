// 昨日よく読まれたニュースの順（functions/api/news-pv.js）を読み、src/data/catalog/news-pv.json に書く。
// トップの大きいニュース（src/lib/lead-news.ts）が使う。読めない日は空にして、トップは点数で選ぶ（ビルドは止めない）。
import { mkdir, writeFile } from 'node:fs/promises';

const SITE = process.env.SITE_URL ?? 'https://anime-net.com';
let data = { day: null, tiers: [] };
try {
  const res = await fetch(`${SITE}/api/news-pv`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const got = await res.json();
  if (!Array.isArray(got.tiers) || !got.tiers.every(Array.isArray)) throw new Error('形が違う');
  data = { day: got.day, tiers: got.tiers };
} catch (e) {
  console.warn(`ニュースの表示回数を読めませんでした（点数で選びます）: ${e.message}`);
}
await mkdir('src/data/catalog', { recursive: true });
await writeFile('src/data/catalog/news-pv.json', JSON.stringify(data, null, 1) + '\n');
console.log(`ニュースの表示回数: ${data.day ?? '-'} ${data.tiers.flat().length}本`);
