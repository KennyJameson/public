// 配信状況を公式で確認していない作品を、新しい順に並べた確認リスト（CSV）を作る。
// 確認したら src/data/availability.json に追記すると、次のビルドで作品ページに反映される。
import { readFile, writeFile } from 'node:fs/promises';
import { loadAvailability } from './lib/availability.mjs';

const anime = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8'));
const avail = { works: await loadAvailability() };
const todo = anime.works.filter((w) => !avail.works[w.id]);
const esc = (s) => `"${String(s ?? '').replaceAll('"', '""')}"`;
const csv = ['id,タイトル,種類,開始日,原作', ...todo.map((w) =>
  [w.id, w.title, w.type, w.start, w.basedOn.map((b) => b.title).join('／')].map(esc).join(','))];
await writeFile('review-queue.csv', '﻿' + csv.join('\n') + '\n');
console.log(`確認待ち ${todo.length}件 / 確認済み ${Object.keys(avail.works).length}件`);
