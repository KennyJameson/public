// 公開中の紹介文（src/data/intros/*.json の sections 形式）のうち、古くなった文がある作品を探して
// public/data/intro-review.json に書き出す。npm run fetch の最後に毎日動く。外部には接続しない。直さず、ビルドも止めない。
// 読むのは毎朝の定期実行（手順は INTRO_GUIDE.md 5-4節）。古い text 形式の紹介文は書き直し担当（5-2節）が調べ直すので見ない。
// 確かめて直さなくてよいとわかったものは src/data/intro-review-ok.json に書くと、detail が変わらない限り出なくなる。
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const DAY = 864e5;
const todayMs = Date.parse(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10));
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const SERIAL_DAYS = 60; // 「連載中」の確かめ直しの間隔
const BACK = 400, AHEAD = 550; // 新しい期・映画を何日前〜何日先まで見るか
const SEASONS = { winter: ['01', '冬'], spring: ['04', '春'], summer: ['07', '夏'], autumn: ['10', '秋'] };
const found = [];
/** 小さいほど先に直す: 1=もう間違っている 2=足りない情報がある 3=念のための確かめ直し */
const add = (p, code, key, title, detail) => found.push({ id: `${code}:${key}`, priority: p, key: key.split('/')[0], title, detail });

/** 「2027年1月10日」「2027年4月」「2027年夏」「2027年」が指す期間の最後の日 */
const endOf = (y, mo, d, s) => {
  if (mo && d) return Date.UTC(y, mo - 1, d);
  const last = mo ? Number(mo) : s ? { 春: 6, 夏: 9, 秋: 12, 冬: 12 }[s] : 12;
  return Date.UTC(y, last, 0);
};
const FUTURE = /予定(?!でした|だった|を|が|は|より)|見込み|(?:始まり|スタートし|公開され|放送され|配信され|上映され|登場し|開始し)ます|(?:スタート|公開|放送|開始|連続\d+クール)です|控えています/;
const DATES = /(\d{4})年(?:(\d{1,2})月(?:(\d{1,2})日)?|(春|夏|秋|冬))?/g;

/** 文章にその時期の話が出ているか（「2027年1月」「2027年冬」「2027年」のどれか） */
const mentions = (text, start) => {
  const [y, m] = start.split('-');
  if (!m) return text.includes(`${y}年`);
  const month = Number(m);
  const near = [month - 1, month, month + 1].filter((x) => x >= 1 && x <= 12);
  const season = month <= 3 ? '冬' : month <= 6 ? '春' : month <= 9 ? '夏' : '秋';
  // 「2026年」とだけ書いてある文（あとに月や季節が続かない）も、書いてあるとみなす
  return near.some((x) => new RegExp(`${y}年${x}月`).test(text)) || text.includes(`${y}年${season}`) || new RegExp(`${y}年(?!\\d{1,2}月|[春夏秋冬])`).test(text);
};

async function main() {
  const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
  const anime = (await read('src/data/catalog/anime.json', { works: [] })).works;
  if (anime.length < 1000 || !groups.length) throw new Error(`作品一覧が${anime.length}件しかない（ビルドの中で動かす。手元では /data/*.json を src/data/catalog/ に置いてから）`);
  const works = new Map(anime.map((w) => [w.id, w]));
  const ranking = await read('src/data/catalog/ranking.json', {});
  const official = (await read('src/data/official.json', { works: {} })).works;
  const sequels = (await read('src/data/sequels.json', { works: {} })).works ?? {};
  const byWork = new Map();
  const push = (id, x) => byWork.set(id, [...(byWork.get(id) ?? []), x]);
  for (const src of ['annict', 'anilist'])
    for (const x of Object.values(ranking[src] ?? {})) {
      const [y, q] = (x.season ?? '').split('-');
      if (x.workId && SEASONS[q]) push(x.workId, { name: x.title, start: `${y}-${SEASONS[q][0]}` });
    }
  for (const w of anime) if (w.start) push(w.id, { name: w.title, start: w.start.endsWith('-01-01') ? w.start.slice(0, 4) : w.start.slice(0, 7) });
  const groupOf = new Map(groups.map((g) => [g.key, g]));

  for (const f of await readdir('src/data/intros')) {
    if (!f.endsWith('.json')) continue;
    const key = f.slice(0, -5);
    const d = await read(`src/data/intros/${f}`, {});
    if (!d.sections?.length) continue;
    const g = groupOf.get(key);
    const title = g?.title ?? d.title ?? key;
    const all = d.sections.map((s) => `${s.heading}。${s.text}`).join('\n');

    d.sections.forEach((s) => {
      for (const line of s.text.split(/(?<=。)/)) {
        // ---- 1. 「〜に始まります」「〜予定」の日が過ぎた ----
        const dates = [...line.matchAll(DATES)];
        const last = dates.at(-1);
        if (last && FUTURE.test(line.slice(last.index))) {
          // 「2027年4月、2013年以来の新作が始まる予定」のような文は、いちばん先の日付で見る
          const end = Math.max(...dates.map(([, y, mo, day, sn]) => endOf(Number(y), mo && Number(mo), day && Number(day), sn)));
          if (end < todayMs) add(1, 'past', `${key}/${s.type}/${last[0]}`, title, `${last[0]}は過ぎたのに、これからのように書いている: 「${line.trim()}」`);
        }
        // ---- 2. 終わった放送を「放送されています」と書いている（始まりから100日） ----
        if (last && /放送(?:されています|されており|中です|中の)/.test(line.slice(last.index))) {
          const [, y, mo, , sn] = last;
          const from = Date.UTC(Number(y), mo ? Number(mo) - 1 : sn ? { 冬: 0, 春: 3, 夏: 6, 秋: 9 }[sn] : 0, 1);
          if (todayMs - from > 100 * DAY) add(1, 'airing', `${key}/${s.type}/${last[0]}`, title, `${last[0]}の放送を、今も放送中のように書いている: 「${line.trim()}」`);
        }
      }
    });

    // ---- 3. 新しい期・映画・新シリーズが文章に出てこない ----
    if (g) {
      const ids = new Set([key, ...g.anime, ...g.originals.map((o) => o.id)]);
      const news = new Map();
      for (const id of ids) {
        const w = works.get(id);
        const o = official[id] ?? official[w?.officialKey];
        const list = [...(byWork.get(id) ?? [])];
        for (const s of o?.seasons ?? []) if (s.start) list.push({ name: `${w?.title ?? title}${s.label ? ` ${s.label}` : ''}`, start: s.start.slice(0, 7) });
        const q = sequels[id];
        if (q?.start) list.push({ name: `${w?.title ?? title} ${q.label ?? (q.next ? `${q.next}期` : '続編')}`, start: q.start.slice(0, 7) });
        for (const x of list) {
          const at = Date.parse(x.start.length === 4 ? `${x.start}-07-01` : `${x.start}-01`);
          if (at < todayMs - BACK * DAY || at > todayMs + AHEAD * DAY || mentions(all, x.start)) continue;
          // 同じ時期のものは、AnnictとAniListなどの重なりなので1つにまとめる
          if (!news.has(x.start)) news.set(x.start, x.name);
        }
      }
      for (const [start, name] of [...news].sort()) add(2, 'missing', `${key}/${start}`, title, `「${name}」（${start.replace('-', '年')}${start.length > 4 ? '月' : '年'}）が文章に出てこない`);
    }

    // ---- 4. 「連載中」と書いてから日がたった（完結していないか確かめる） ----
    const serial = all.match(/[^。\n]*(?:連載中|連載されてい|連載してい|連載が続いて)[^。\n]*。/);
    if (serial && todayMs - Date.parse(d.updatedAt) > SERIAL_DAYS * DAY) add(3, 'serial', key, title, `今も連載中か確かめる: 「${serial[0].trim()}」`);
  }
}

try {
  await main();
} catch (e) {
  // 点検の失敗でサイトの公開を止めない。読む側が気づけるように、失敗も結果に残す
  found.push({ id: 'check-failed', priority: 1, key: '', title: '点検プログラム', detail: `点検が途中で止まった: ${e.message}` });
}
const ok = (await read('src/data/intro-review-ok.json', { ok: {} })).ok;
// 「連載中」だけは、確かめた日から SERIAL_DAYS たったら、また確かめる
const hidden = (x) => ok[x.id]?.detail === x.detail && (!x.id.startsWith('serial:') || todayMs - Date.parse(ok[x.id].date) <= SERIAL_DAYS * DAY);
const views = (await read('src/data/catalog/pageviews.json', { items: {} })).items ?? {};
const pop = (k) => (views[k]?.months ?? []).slice(-3).reduce((n, [, v]) => n + v, 0);
const items = found.filter((x) => !hidden(x)).sort((a, b) => a.priority - b.priority || pop(b.key) - pop(a.key) || a.id.localeCompare(b.id));
const count = (p) => items.filter((x) => x.priority === p).length;
await mkdir('public/data', { recursive: true });
await writeFile('public/data/intro-review.json', JSON.stringify({ checkedAt: new Date().toISOString(), today: iso(todayMs), wrong: count(1), missing: count(2), recheck: count(3), items }, null, 1) + '\n');
console.log(`紹介文の点検: 古くなった文 ${count(1)}件・新しい情報の書きもれ ${count(2)}件・連載の確かめ直し ${count(3)}件`);
