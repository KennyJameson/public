// 「もうすぐ始まる・始まったばかりの季節」のアニメを調べる（ビルド用スクリプト向け）。
// 作品の選び方は src/lib/season.ts の seasonRows と同じ決まり：
// 公式で確認した期（official.json）→ 無ければWikidataの開始月 → Annictの季節一覧。アニメ映画は公式で確認した期があるものだけ。
import { readFile } from 'node:fs/promises';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const slugs = ['winter', 'spring', 'summer', 'autumn'];
const names = ['冬', '春', '夏', '秋'];

/** 季節が変わる何日前から次の季節に切り替えるか */
const LEAD_DAYS = 30;

/** 優先する季節（日本時間の LEAD_DAYS 日後が入る季節）。12月2日ごろ〜3月1日ごろは冬、のように自動で切り替わる */
export const focusSeason = (now = Date.now()) => {
  const [y, m] = new Date(now + 9 * 3600e3 + LEAD_DAYS * 86400e3).toISOString().split('-').map(Number);
  const q = Math.floor((m - 1) / 3);
  return { y, q, slug: `${y}-${slugs[q]}`, label: `${y}${names[q]}アニメ` };
};

/** その季節に始まるアニメのid。works は catalog/anime.json の作品 */
export async function seasonAnimeIds({ y, q, slug }, works) {
  const official = (await read('src/data/official.json', { works: {} })).works;
  const annict = Object.values((await read('src/data/catalog/ranking.json', { annict: {} })).annict ?? {});
  const inSeason = (s) => {
    if (!s || s.length < 7) return false;
    const [sy, sm] = s.split('-').map(Number);
    return sy === y && Math.floor((sm - 1) / 3) === q;
  };
  // Wikidataの「1月1日」は年だけの意味のことが多いので使わない（公式で確認した1月1日は使う）
  const byId = new Map(works.map((w) => [w.id, w]));
  const ids = new Set();
  for (const w of works) {
    const seasons = (official[w.id] ?? official[w.officialKey])?.seasons ?? [];
    if (seasons.length ? seasons.some((s) => inSeason(s.start)) : w.type !== 'アニメ映画' && !w.start?.endsWith('-01-01') && inSeason(w.start)) ids.add(w.id);
  }
  for (const a of annict) {
    const w = a.season === slug ? byId.get(a.workId) : null;
    if (w && w.type !== 'アニメ映画') ids.add(w.id);
  }
  return ids;
}
