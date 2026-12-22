// 作品データの誤り（作品の取り違え・放送日や期の矛盾・配信先の食い違い）を探して public/data/data-check.json に書き出す。
// npm run fetch の最後に毎日動く。外部には接続しない。見つけても直さず、ビルドも止めない（読むのは毎朝の定期実行、手順は DATA_CHECK_GUIDE.md）。
// 確かめて正しかったものは src/data/data-check-ok.json に id と理由を書くと、内容（detail）が変わらない限り出なくなる。
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { norm, restOf, isSequelRest, BREAK } from './lib/match-work.mjs';
import { mergeAvailability } from './lib/merge-availability.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const DAY = '日月火水木金土';
const found = [];
/** level: error=ほぼ確実に誤り / warn=確かめる */
const add = (level, code, key, title, detail) => found.push({ id: `${code}:${key}`, level, title, detail });

/** 題名どうしの近さ（0〜1）。片方がもう片方を含めば1 */
const plain = (t) => norm(t).replace(/^(劇場版|映画|tvアニメ|アニメ)/, '');
const pairs = (s) => new Set([...s].slice(0, -1).map((c, i) => c + [...s][i + 1]));
const near = (a, b) => {
  const x = plain(a), y = plain(b);
  if (!x || !y) return 0;
  if (x.includes(y) || y.includes(x)) return 1;
  const p = pairs(x), q = pairs(y);
  return [...p].filter((v) => q.has(v)).length / Math.max(1, Math.min(p.size, q.size));
};
/** 片方だけが英数字の題名（Maiden Blood と メイデンブラッド）は文字で比べられない */
const latin = (t) => /^[\x00-\x7f]*$/.test(norm(t));
const quarter = (s) => (s && s.length >= 7 ? Number(s.slice(0, 4)) * 4 + Math.floor((Number(s.slice(5, 7)) - 1) / 3) : null);
const days = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const full = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '');

async function main() {
  const anime = (await read('src/data/catalog/anime.json', { works: [] })).works;
  // 作品一覧が取れていないと全部が「サイトに無い」になるので、点検しない（手元のリポジトリの catalog は空）
  if (anime.length < 1000) throw new Error(`作品一覧が${anime.length}件しかない（ビルドの中で動かす。手元では /data/*.json を src/data/catalog/ に置いてから）`);
  const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
  const ranking = await read('src/data/catalog/ranking.json', {});
  const official = (await read('src/data/official.json', { works: {} })).works;
  const works = new Map(anime.map((w) => [w.id, w]));
  for (const w of anime) if (w.officialKey) works.set(w.officialKey, w);
  const groupByKey = new Map(groups.map((g) => [g.key, g]));
  const groupOf = new Map(groups.flatMap((g) => g.anime.map((id) => [id, g])));
  const byOriginal = new Map(groups.flatMap((g) => g.originals.map((o) => [o.id, g])));
  const seasonsOf = (w) => (official[w.id] ?? official[w.officialKey])?.seasons ?? [];

  // ---- 1. 作品の取り違え：Annict・AniListの作品が、別の作品につながっていないか ----
  const tv = anime.filter((w) => w.type !== 'アニメ映画').map((w) => ({ w, k: norm(w.title) })).filter((x) => x.k.length >= 4);
  const Q = { winter: 0, spring: 1, summer: 2, autumn: 3 };
  const linked = {};
  for (const src of ['annict', 'anilist']) {
    linked[src] = new Map();
    for (const [id, x] of Object.entries(ranking[src] ?? {})) {
      if (!x.workId || !x.title) continue;
      const key = `${src}:${id}`;
      const w = works.get(x.workId);
      const show = `${src}「${x.title}」（${x.season}）→ サイトの「${w?.title}」（${x.workId}・${w?.start ?? '日付なし'}）`;
      if (!w) { add('error', 'link-missing', key, x.title, `つながっている作品 ${x.workId} がサイトに無い`); continue; }
      linked[src].set(`${x.season}|${norm(x.title)}`, x.workId);
      const k = norm(x.title), cur = norm(w.title);
      const better = tv.filter((c) => c.w !== w && k.startsWith(c.k) && c.k.length > (k.startsWith(cur) ? cur.length : 0) && (k === c.k || BREAK.test(restOf(x.title, c.k)))).sort((a, b) => b.k.length - a.k.length)[0];
      if (better && near(x.title, w.title) < 1 && latin(x.title) === latin(w.title)) { add('error', 'link-other', key, x.title, `${show}。題名は「${better.w.title}」（${better.w.id}・${better.w.start ?? '日付なし'}）のほうが近い`); continue; }
      if (better && near(x.title, w.title) === 1) { add('warn', 'link-other', key, x.title, `${show}。「${better.w.title}」（${better.w.id}・${better.w.start ?? '日付なし'}）のほうが近いかもしれない`); continue; }
      // 「シャングリラ・フロンティア」が「シャングリ・ラ」につながるような、名前の途中までの一致
      const rest = k.startsWith(cur) && k !== cur ? restOf(x.title, cur) : '';
      if (rest && !BREAK.test(rest) && !isSequelRest(norm(rest), rest)) { add('error', 'link-prefix', key, x.title, `${show}。名前の途中までしか合っていない`); continue; }
      if (near(x.title, w.title) < 0.5 && latin(x.title) === latin(w.title)) { add('warn', 'link-title', key, x.title, `${show}。題名が似ていない`); continue; }
      // 続編の表記も公式の期も無いのに、3年以上前の作品につながっている
      const [y, q] = [Number(x.season.slice(0, 4)), Q[x.season.slice(5)]];
      const starts = [w.start, ...seasonsOf(w).map((s) => s.start)].filter(Boolean);
      const close = starts.some((s) => (s.length < 7 || s.endsWith('-01-01') ? Math.abs(Number(s.slice(0, 4)) - y) <= 1 : Math.abs(quarter(s) - (y * 4 + q)) <= 4));
      if (src === 'annict' && starts.length && !close && !x.label && norm(x.title) === cur) add('warn', 'link-old', key, x.title, `${show}。同じ題名だが時期が合わない（リメイク・新シリーズなら別作品の登録が必要）`);
    }
  }
  for (const [k, id] of linked.annict) {
    const other = linked.anilist.get(k);
    if (other && other !== id) add('error', 'link-differ', k, k.split('|')[1], `AnnictとAniListでつながり先が違う: 「${works.get(id)?.title}」（${id}）と「${works.get(other)?.title}」（${other}）`);
  }

  // ---- 2. 手で書いたファイルの題名とキーが合っているか ----
  const checkKey = (file, key, title) => {
    const g = groupByKey.get(key) ?? groupOf.get(key) ?? byOriginal.get(key);
    const w = works.get(key);
    if (!w && !g) { add('error', 'key-missing', `${file}/${key}`, title ?? key, `${file} のキー ${key} がサイトに無い（ページに出ない）`); return; }
    if (!title) return;
    const names = [w?.title, w?.en, g?.title, g?.en, ...(g?.originals ?? []).map((o) => o.title), ...(g?.anime ?? []).flatMap((id) => [works.get(id)?.title, works.get(id)?.en])].filter(Boolean);
    if (Math.max(...names.map((n) => near(title, n))) < 0.5) add('error', 'key-title', `${file}/${key}`, title, `${file} の題名「${title}」とキー ${key} の作品「${w?.title ?? g.title}」が合わない`);
  };
  const files = {};
  for (const dir of ['availability', 'intros', 'source-range', 'x-extra']) {
    files[dir] = {};
    for (const f of await readdir(`src/data/${dir}`).catch(() => [])) {
      if (!f.endsWith('.json')) continue;
      const d = (files[dir][f.slice(0, -5)] = await read(`src/data/${dir}/${f}`, {}));
      checkKey(dir, f.slice(0, -5), d.title);
    }
  }
  for (const f of ['official', 'pv', 'theme-songs', 'episodes', 'sequels', 'latest-volumes', 'availability'])
    for (const [key, d] of Object.entries((await read(`src/data/${f}.json`, { works: {} })).works ?? {})) if (!key.startsWith('_')) checkKey(`${f}.json`, key, d?.title);

  // ---- 3. 放送日・期の矛盾 ----
  const annictByWork = new Map();
  for (const a of Object.values(ranking.annict ?? {})) if (a.workId) annictByWork.set(a.workId, [...(annictByWork.get(a.workId) ?? []), a]);
  for (const [key, o] of Object.entries(official)) {
    const w = works.get(key);
    const name = w?.title ?? o.title ?? key;
    let prev = '';
    const labels = new Set();
    for (const s of o.seasons ?? []) {
      const at = `${key}/${s.label ?? ''}`;
      const title = `${name}${s.label ? ` ${s.label}` : ''}`;
      if (labels.has(s.label ?? '')) add('error', 'season-twice', at, title, '同じ名前の期が2つある');
      labels.add(s.label ?? '');
      if (s.start && s.end && s.end < s.start) add('error', 'season-end', at, title, `終了日 ${s.end} が開始日 ${s.start} より前`);
      if (s.start && prev && s.start < prev.slice(0, s.start.length)) add('warn', 'season-order', at, title, `前の期（${prev}）より早い ${s.start} に始まることになっている`);
      prev = s.start ?? prev;
      // 開始日の曜日と、最初に書いた放送枠の「毎週◯曜」。深夜・24時以降は翌日の日付のことがある
      const b = s.broadcast?.match(/毎週([日月火水木金土])曜(?:日)?\s*(深夜)?\s*(\d{1,2})?/);
      // 「第1話は10月3日（土）」のように、放送の説明に開始日そのものが書いてあれば、初回だけ別の枠
      const firstDay = full(s.start) && s.broadcast?.includes(`${Number(s.start.slice(5, 7))}月${Number(s.start.slice(8))}日`);
      if (b && full(s.start) && !firstDay) {
        const diff = (new Date(`${s.start}T00:00:00Z`).getUTCDay() - DAY.indexOf(b[1]) + 7) % 7;
        const late = b[2] || Number(b[3]) >= 24 || Number(b[3]) < 6;
        if (diff && !(diff === 1 && late)) add('warn', 'season-day', at, title, `開始日 ${s.start} は${DAY[new Date(`${s.start}T00:00:00Z`).getUTCDay()]}曜だが、放送は「${s.broadcast}」`);
      }
      // 「2027年1月10日（日）」の曜日の書き間違い
      for (const m of `${s.streamStart ?? ''} ${s.broadcast ?? ''}`.matchAll(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日[（(]([日月火水木金土])[）)]/g)) {
        const y = m[1] ?? s.start?.slice(0, 4);
        if (y && new Date(Date.UTC(Number(y), m[2] - 1, m[3])).getUTCDay() !== DAY.indexOf(m[4])) add('error', 'date-day', `${at}/${m[2]}-${m[3]}`, title, `「${m[0]}」の日付と曜日が合わない`);
      }
      const st = s.streamStart?.match(/^(\d{4})年(\d{1,2})月(\d{1,2})日/);
      if (st && full(s.start)) {
        const d = `${st[1]}-${st[2].padStart(2, '0')}-${st[3].padStart(2, '0')}`;
        if (days(d, s.start) > 31) add('warn', 'stream-gap', at, title, `放送開始 ${s.start} と配信開始 ${d} が1か月以上離れている`);
      }
      for (const a of annictByWork.get(w?.id) ?? [])
        if (full(a.start) && full(s.start) && (a.label ?? '') === (s.label ?? '') && days(a.start, s.start) > 2) add('warn', 'date-annict', at, title, `公式の開始日 ${s.start} とAnnictの ${a.start} が違う`);
    }
  }

  // ---- 4. 配信先の食い違い ----
  const vod = await read('src/data/vod.json', { services: {} });
  const nameOf = (k) => (vod.services ?? vod)[k]?.name ?? k;
  const base = (await read('src/data/availability.json', { works: {} })).works;
  const keys = new Set([...Object.keys(base), ...Object.keys(files.availability)]);
  for (const key of keys) {
    const a = base[key], b = files.availability[key];
    const title = works.get(key)?.title ?? b?.title ?? key;
    // 後から書いたほうの配信先が少ないと、先に確認した配信先がページから消える（同じ日の2つは合わせて表示する）
    if (a && b && a.checkedAt !== b.checkedAt) {
      const [oldA, newA] = a.checkedAt < b.checkedAt ? [a, b] : [b, a];
      const lost = Object.keys(oldA.services ?? {}).filter((k) => !newA.services?.[k]);
      if (lost.length) add('warn', 'vod-lost', key, title, `${oldA.checkedAt} に確認した ${lost.map(nameOf).join('・')} が、${newA.checkedAt} の確認では無くなっている`);
    }
    const now = !b ? a : mergeAvailability(a, b);
    const sv = Object.entries(now.services ?? {});
    // 「独占（先行）」は後から他でも配信されるので除く
    const only = sv.filter(([, v]) => /独占/.test(v) && !/先行|最速|同時/.test(v));
    const flat = sv.filter(([, v]) => !/レンタル|購入|課金/.test(v));
    if (only.length && flat.length > only.length) add('warn', 'vod-only', key, title, `${only.map(([k]) => nameOf(k)).join('・')}が独占なのに、${flat.filter((x) => !only.includes(x)).map(([k]) => nameOf(k)).join('・')}でも配信になっている`);
    const w = works.get(key);
    const seasons = w ? seasonsOf(w) : [];
    if (w && full(w.start) && !w.start.endsWith('-01-01') && w.start > today && !seasons.length && sv.length) add('warn', 'vod-early', key, title, `放送・公開前（${w.start}）なのに配信先がある`);
    const have = new Set([...sv.map(([k]) => k), ...(now.others ?? [])].flatMap((k) => [norm(k), norm(nameOf(k))]));
    for (const s of seasons)
      for (const t of s.stream ?? [])
        if (t.service !== '順次配信' && !have.has(norm(t.service)) && !have.has(norm(nameOf(t.service)))) add('warn', 'vod-stream', `${key}/${t.service}`, title, `毎週の配信に ${nameOf(t.service)} があるのに、配信先の一覧に無い`);
  }

  // ---- 5. 同じ作品の二重登録 ----
  const twin = new Map();
  for (const w of anime) if (w.start && full(w.start) && !w.start.endsWith('-01-01')) twin.set(`${w.type}|${norm(w.title)}|${w.start}`, [...(twin.get(`${w.type}|${norm(w.title)}|${w.start}`) ?? []), w.id]);
  for (const ids of twin.values()) if (ids.length > 1) add('warn', 'twin', ids.sort().join('+'), works.get(ids[0]).title, `同じ題名・同じ開始日の作品が${ids.length}つある（${ids.join('・')}）`);
}

try {
  await main();
} catch (e) {
  // 点検の失敗でサイトの公開を止めない。読む側が気づけるように、失敗も結果に残す
  found.push({ id: 'check-failed', level: 'error', title: '点検プログラム', detail: `点検が途中で止まった: ${e.message}` });
}
const ok = (await read('src/data/data-check-ok.json', { ok: {} })).ok;
const items = found.filter((x) => ok[x.id]?.detail !== x.detail);
const count = (l) => items.filter((x) => x.level === l).length;
await mkdir('public/data', { recursive: true });
await writeFile('public/data/data-check.json', JSON.stringify({ checkedAt: new Date().toISOString(), errors: count('error'), warnings: count('warn'), hidden: found.length - items.length, items }, null, 1) + '\n');
console.log(`データ点検: 誤り ${count('error')}件・確認が必要 ${count('warn')}件（確認済みの例外 ${found.length - items.length}件）`);
