// Cloudflare Pagesのビルドは毎回まっさらなので、前回公開したサイトから
// /data/*.json を読み戻して「前回の続き」から更新する。
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const SITE = process.env.SITE_URL ?? 'https://anime-net.com';

/** 公開中のサイト → 手元のファイル → 既定値 の順に読む */
export async function loadState(name, fallback) {
  try {
    const res = await fetch(`${SITE}/data/${name}`);
    if (res.ok) return await res.json();
  } catch {}
  try {
    return JSON.parse(await readFile(`src/data/catalog/${name}`, 'utf8'));
  } catch {}
  return fallback;
}

/** ビルドで使う src/data/catalog と、次回読み戻す public/data の両方に書く */
export async function saveState(name, data) {
  const json = JSON.stringify(data, null, 1) + '\n';
  await mkdir('src/data/catalog', { recursive: true });
  await mkdir('public/data', { recursive: true });
  await writeFile(`src/data/catalog/${name}`, json);
  await writeFile(`public/data/${name}`, json);
}
