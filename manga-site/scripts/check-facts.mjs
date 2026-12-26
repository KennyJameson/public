// 公開（マージ）の前に、情報の間違いになりやすい所を止める。外部には接続しない。
//   1. 声優名簿の名前と1字だけ違う声優名（例: 前田佳緒里 → 前田佳織里）
//   2. サイトのほかの作品の名前と、読みが同じ1字だけ違うスタッフ・声優名（例: 中村浩二 → 中村弘二）
//   3. 英語のページだけを根拠にしている作品（英語から名前の漢字を当てると間違える）
//   4. 紹介文の「放送されています」「放送中です」（放送が終わると間違いになる）
// 見るのは src/data/official.json と src/data/intros/*.json。main と違うファイルに見つかった時だけ止め、ほかは参考として出す。
// 確かめて正しかったものは src/data/name-check-ok.json に理由と一緒に書くと出なくなる。
// 使い方: node scripts/check-facts.mjs   （check-intros.mjs からも自動で動く）
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const json = async (p) => JSON.parse(await readFile(p, 'utf8'));
const OLD = '髙高﨑崎澤沢邊辺邉辺齋斎齊斉眞真德徳濵浜濱浜嶋島廣広國国惠恵'; // 字の形だけの違いは間違いとみなさない
const same = new Map([...OLD].flatMap((c, i, a) => (i % 2 ? [] : [[c, a[i + 1]]])));
const plain = (n) => [...n].map((c) => same.get(c) ?? c).join('');
const split = (s) => String(s ?? '').normalize('NFKC').replace(/\(.*?\)/g, '').split(/[、\/,→]/).map((n) => n.replace(/\s/g, '')).filter(Boolean);
const NOT_PERSON = /社|館|ジャンプ|マガジン|サンデー|工房|製作|制作|連載|号$|巻$|文庫|テレビ|放送|スタジオ|プロダクション|委員会|動画|出版|書店|コミック|アニメ/;
const STAFF_ROLE = /原作|監督|脚本|構成|デザ|音楽|制作|主題歌|作画|演出|原案|OP|ED|作曲|プロデュ|掲載|出版|配給|作者|作品|設計|美術|撮影|連載|編集|イラスト|漫画|著|ディレクター|放送|アニメ|単行本|企画|シナリオ|SD|監修/;
const ENGLISH = /\/\/en\.|\/en(?:\/|$)|myanimelist\.net|animenewsnetwork\.com|anilist\.co|fandom\.com|imdb\.com/;
const STALE = /放送(?:されています|されており|中です|中。)/;
/** 1字だけ違う（置きかえ1つ。long なら抜け・足し1つも） */
const oneOff = (a, b, long) => {
  const x = [...plain(a)], y = [...plain(b)];
  if (x.length === y.length) { const d = x.flatMap((c, i) => (c === y[i] ? [] : [[c, y[i]]])); return d.length === 1 ? d[0] : null; }
  if (!long || Math.abs(x.length - y.length) !== 1) return null;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return l.some((_, i) => l.toSpliced(i, 1).join('') === s.join('')) ? ['', ''] : null;
};

/** main から変えたファイル（manga-site からの相対）。git が使えない時は null＝全部を止める対象にする */
function changedFiles() {
  try {
    const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
    let base = 'origin/main'; // 枝分かれした所から比べる（ほかの担当が後からマージした分を数えない）
    try { base = git('merge-base', 'origin/main', 'HEAD')[0] ?? base; } catch { /* 浅いcloneで分からない時は origin/main のまま */ }
    return new Set([...git('diff', '--name-only', '--relative', base), ...git('ls-files', '--others', '--exclude-standard')]);
  } catch { return null; }
}

export async function checkFacts() {
  const { voices, readings } = await json('src/data/name-check.json');
  const ok = await json('src/data/name-check-ok.json');
  const read = (c) => (readings[c] ?? '').split(' ').filter(Boolean);
  const found = [];
  const add = (file, msg) => found.push({ file, msg });
  const names = new Map(); // 名前 → [{ file, title, cast }]
  const put = (file, title, cast, value) => {
    for (const n of split(value)) {
      if ([...n].length < 4 || !/\p{Script=Han}/u.test(n) || NOT_PERSON.test(n)) continue;
      if (!names.has(n)) names.set(n, []);
      names.get(n).push({ file, title, cast });
    }
  };
  const OFFICIAL = 'src/data/official.json';
  for (const [key, w] of Object.entries((await json(OFFICIAL)).works)) {
    const title = w.title ?? key;
    for (const x of w.cast ?? []) put(OFFICIAL, title, true, x.name);
    for (const x of w.staff ?? []) put(OFFICIAL, title, false, x.name);
    const src = (w.sources ?? []).map((s) => s.url);
    if (src.length && src.every((u) => ENGLISH.test(u))) add(OFFICIAL, `${title}: 出典が英語のページだけ。日本語の公式ページで名前の漢字を確かめて sources に足す`);
  }
  for (const f of (await readdir('src/data/intros')).filter((x) => x.endsWith('.json')).sort()) {
    const file = `src/data/intros/${f}`;
    let d;
    try { d = await json(file); } catch { continue; } // 壊れたJSONは check-intros.mjs が知らせる
    if (!Array.isArray(d.sections)) continue;
    for (const s of d.sections) {
      const text = String(s?.text ?? '');
      for (const line of `${s?.heading ?? ''}。${text}`.split(/(?<=。)/)) if (STALE.test(line)) add(file, `${d.title}: 「放送されています」「放送中」は使わない。「2026年10月に始まりました」「放送されました」に: 「${line.trim()}」`);
      for (const v of Array.isArray(s?.visuals) ? s.visuals : []) if (v?.kind === 'staff') for (const r of v.rows ?? []) put(file, d.title, !STAFF_ROLE.test(r?.role ?? ''), r?.name);
      for (const [, role, n] of text.matchAll(/(役は|役の|役を|役に|監督は|構成は|脚本は|音楽は|デザインは|原作は|作画は)([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]{4,8}?)さん/gu)) put(file, d.title, role.startsWith('役'), n.replace(/^[はも](?=\p{Script=Han})/u, ''));
    }
    const src = (d.sources ?? []).map((s) => s?.url ?? '');
    if (src.length && src.every((u) => ENGLISH.test(u)) && !ok.english[f.slice(0, -5)]) add(file, `${d.title}: 出典が英語のページだけ。日本語の公式サイトかアニメハックで名前の漢字を確かめて sources に足す`);
  }

  // ---- 1字違いを速く探すため、1字を抜いた形で引けるようにしておく ----
  const holes = (n) => { const c = [...plain(n)]; return c.flatMap((_, i) => [`${c.toSpliced(i, 1).join('')}`]); };
  const index = new Map();
  const put2 = (k, n) => index.has(k) ? index.get(k).add(n) : index.set(k, new Set([n]));
  const book = new Set(voices.map((v) => plain(v.normalize('NFKC').replace(/\s/g, ''))));
  const all = new Set([...names.keys(), ...book]);
  for (const n of all) if ([...n].length >= 3) { put2(plain(n), n); for (const h of holes(n)) put2(h, n); }
  const near = (n) => new Set([plain(n), ...holes(n)].flatMap((k) => [...(index.get(k) ?? [])]));
  const done = new Set();
  for (const [n, at] of names) {
    const len = [...n].length;
    for (const m of near(n)) {
      if (plain(m) === plain(n)) continue;
      const pair = [n, m].sort().join('|');
      if (ok.pairs[pair]) continue;
      const cast = at.filter((x) => x.cast);
      if (cast.length && !book.has(plain(n)) && book.has(plain(m)) && oneOff(n, m, len >= 5)) {
        for (const x of cast) add(x.file, `${x.title}: 声優「${n}」は「${m}」の書き間違いかも（${pair}）`);
        done.add(pair);
        continue;
      }
      const other = names.get(m);
      const d = other && !done.has(pair) && oneOff(n, m, false);
      if (!d || (book.has(plain(n)) && book.has(plain(m)))) continue;
      if (!read(d[0]).some((r) => read(d[1]).includes(r))) continue;
      done.add(pair);
      for (const [a, xs, b] of [[n, at, m], [m, other, n]]) for (const x of xs) add(x.file, `${x.title}: 「${a}」と、ほかの作品の「${b}」は読みが同じ1字違い。どちらかの書き間違いかも（${pair}）`);
    }
  }
  const changed = changedFiles();
  const uniq = [...new Map(found.map((x) => [x.file + x.msg, x])).values()];
  return { errors: uniq.filter((x) => !changed || changed.has(x.file)), notes: uniq.filter((x) => changed && !changed.has(x.file)), names: names.size };
}

export function report({ errors, notes, names }) {
  if (notes.length) console.log(`参考 ${notes.length}件（自分が変えていないファイル。止めない）\n` + notes.map((x) => `${x.file}: ${x.msg}`).join('\n'));
  if (errors.length) {
    console.error(`NG 情報の点検 ${errors.length}件\n` + errors.map((x) => `${x.file}: ${x.msg}`).join('\n') + '\n→ 日本語の公式サイトかアニメハックで確かめて直す。正しかった名前だけ src/data/name-check-ok.json の pairs に理由つきで書く（確かめずに書かない）。');
    return false;
  }
  console.log(`OK 情報の点検（名前 ${names}件）`);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && !report(await checkFacts())) process.exit(1);
