// 「アニメは原作の何巻まで？」を調べる作業リストを public/data/range-queue.txt に書き出す。
// 毎日の定期実行（RANGE_GUIDE.md）がこれを読み、上から順に調べて src/data/source-range/<作品キー>.json を足す。
// 対象は、もうすぐ始まる・始まったばかりの季節（scripts/lib/season.mjs。30日前に自動で次の季節へ）の原作つきアニメ。
// 並び順: 最終回を過ぎた作品の再確認 → 続編（すぐ答えが出る） → 新作 → 根拠不足だった作品のやり直し。同じなら放送が近い順。
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { focusSeason, seasonAnimeIds } from './lib/season.mjs';

const read = async (p, fb) => JSON.parse(await readFile(p, 'utf8').catch(() => JSON.stringify(fb)));
const works = (await read('src/data/catalog/anime.json', { works: [] })).works;
const groups = (await read('src/data/catalog/franchises.json', { groups: [] })).groups;
const official = (await read('src/data/official.json', { works: {} })).works;
const rich = (await read('src/data/jujutsu-kaisen.json', {})).slug; // 手作りの対応表がある作品
const byId = new Map(works.map((w) => [w.id, w]));

const DIR = 'src/data/source-range';
const done = {};
for (const f of await readdir(DIR).catch(() => [])) if (f.endsWith('.json')) done[f.slice(0, -5)] = await read(`${DIR}/${f}`, {});

const day = (offset = 0) => new Date(Date.now() + 9 * 3600e3 + offset * 86400e3).toISOString().slice(0, 10);
const plus = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const today = day();
/** 最終回の日のめやす：公式の end、無ければ開始から12週（1クール）。月までしか分からない期は月末から12週、年だけの期は null */
const endOf = (s) => s.end ?? (s.start?.length >= 10 ? plus(s.start, 84) : s.start?.length === 7 ? plus(`${s.start}-28`, 84) : null);
const RETRY_DAYS = 14;

const focus = focusSeason();
const inFocus = await seasonAnimeIds(focus, works);
const rows = [];
for (const g of groups) {
  if (g.mangaOnly || g.slug === rich) continue;
  const anime = g.anime.map((id) => byId.get(id)).filter(Boolean);
  const offs = anime.map((w) => official[w.id] ?? official[w.officialKey]).filter(Boolean);
  const seasons = offs.flatMap((o) => o.seasons ?? []);
  const key = done[g.key] ? g.key : g.anime.find((id) => done[id]) ?? g.key;
  const r = done[key];
  const focused = anime.some((w) => inFocus.has(w.id));
  if (!r && !focused) continue;
  if (r?.status === 'none') continue;

  const next = seasons.map((s) => s.start).filter((s) => s && s >= today.slice(0, s.length)).sort()[0];
  const start = next ?? seasons.map((s) => s.start).filter(Boolean).sort().pop() ?? anime.map((w) => w.start).filter(Boolean).sort().pop() ?? '';
  const finished = seasons.map(endOf).filter((e) => e && e < today).sort().pop();
  let state;
  if (r) {
    // recheckAt（2クールでまだ終わっていないなど、担当が決めた次の確認日）があればそれを優先
    const due = r.recheckAt ? today >= r.recheckAt : r.status === 'pending' ? r.checkedAt < day(-RETRY_DAYS) : !!finished && r.checkedAt <= finished;
    if (due) state = r.status === 'pending' ? 'やり直し' : '再確認';
    else continue;
  } else {
    // 原作の情報がまったく無い（オリジナルアニメなど）作品は調べない
    if (!g.originals.length && !offs.some((o) => (o.staff ?? []).some((x) => x.role.includes('原作')))) continue;
    const before = anime.some((w) => w.type !== 'アニメ映画' && w.start && w.start < day(-90)) || seasons.some((s) => /第\s*[2-9]\s*(期|クール)|season\s*[2-9]|[2-9](nd|rd|th)|其の[二三四]|新シリーズ/i.test(s.label ?? ''));
    state = before ? '続編' : '新作';
  }
  rows.push({ key, slug: g.slug, title: g.title, state, start, originals: g.originals.map((o) => o.title).join('／'), checkedAt: r?.checkedAt ?? '' });
}
const order = ['再確認', '続編', '新作', 'やり直し'];
rows.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || (a.start || '9999').localeCompare(b.start || '9999') || a.key.localeCompare(b.key));

const clean = (s) => String(s ?? '').replace(/[\t\n]/g, ' ');
const head = `# アニメは原作の何巻まで？を調べる作品（${focus.label}）。列: key\tslug\ttitle\tstate\tstart\toriginals\tcheckedAt`;
await mkdir('public/data', { recursive: true });
await writeFile('public/data/range-queue.txt', [head, ...rows.map((r) => [r.key, r.slug, clean(r.title), r.state, r.start, clean(r.originals), r.checkedAt].join('\t'))].join('\n') + '\n');
const count = (s) => Object.values(done).filter((r) => r.status === s).length;
console.log(`何巻までの作業リスト ${rows.length}件（${focus.label}。${order.map((s) => `${s}${rows.filter((r) => r.state === s).length}`).join('・')}）。登録済み: 答えあり${count('known')}・放送前${count('unaired')}・根拠不足${count('pending')}・対象外${count('none')}`);
