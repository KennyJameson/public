// Xの反応なしで先に出したニュース記事のうち、いま反応を探すべきものを一覧にする（NEWS_GUIDE.md の10節）。
// 公開から約3時間後に探し始め、3日間は毎回、その後は21日目まで1日1回（日本時間 9〜15時の回）だけ出す。
// 使い方: node scripts/list-news-xposts.mjs
import { readFile, readdir } from 'node:fs/promises';

const DIR = 'src/data/news';
const HOUR = 3600 * 1000;
// publishedAt は記事を書いた時刻で、定期実行の間隔は3時間40分。開始の遅れで1回飛ばさないよう少し早めにする
const START = 2.75 * HOUR;
const EVERY_RUN = 3 * 24 * HOUR;
const GIVE_UP = 21 * 24 * HOUR;

const now = Date.now();
const jstHour = new Date(now + 9 * HOUR).getUTCHours();
const dailyRun = jstHour >= 9 && jstHour < 15;

const targets = [];
for (const f of (await readdir(DIR)).filter((x) => x.endsWith('.json'))) {
  const n = JSON.parse(await readFile(`${DIR}/${f}`, 'utf8'));
  if (n.xPosts?.length || !n.publishedAt) continue;
  if (n.tag === '第1話') continue; // 第1話の記事は題名も一緒に変えるので、EP1_GUIDE.md の定期実行が足す
  if (n.tag === 'ランキング') continue; // 毎週のランキング（WEEKLY_RANKING_GUIDE.md）は発表のニュースではないので、感想は探さない
  const age = now - Date.parse(n.publishedAt);
  if (age < START || age > GIVE_UP || (age > EVERY_RUN && !dailyRun)) continue;
  targets.push({ n, hours: Math.floor(age / HOUR) });
}
targets.sort((a, b) => a.hours - b.hours);

console.log(`対象 ${targets.length}本`);
for (const { n, hours } of targets) console.log([n.slug, n.subject, n.short, `公開から${hours}時間`, n.officialPost].join('\t'));
