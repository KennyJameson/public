// 公式サイトで確認した情報（src/data/official.json）をアニメ一覧（anime.json）に反映する。fetch-anime.mjs の直後に動かす。
// - Wikidataにまだ無い新作（キーが new- で始まる）を作品として加える → 作品ページと放送予定一覧に出る
// - 同じ題名の作品がWikidataに登録されたら、手入力の新作は加えず、Wikidataの作品に officialKey として元のキーを残す
// - 公式で確認した放送開始日を、Wikidataの日付より優先する（新作は日付がまだ無い・粗いことが多い）
import { readFile } from 'node:fs/promises';
import { loadState, saveState } from './persist.mjs';

const official = JSON.parse(await readFile('src/data/official.json', 'utf8')).works;
// 直前に fetch-anime.mjs が書いたファイルを使う。loadState は公開中のデータを先に読むので、使うと取ってきたばかりの一覧が古い一覧に戻ってしまう
// （手元で単独で動かして、ファイルが空のときだけ公開中のデータを使う）
const fresh = JSON.parse(await readFile('src/data/catalog/anime.json', 'utf8'));
const state = fresh.works.length ? fresh : await loadState('anime.json', { fetchedAt: null, source: 'Wikidata (CC0)', works: [] });
// 前回のビルドで加えた手入力の作品はいったん外す（毎回作り直す）
const works = state.works.filter((w) => !w.manual);
const tn = (t) => (t ?? '').normalize('NFKC').replace(/[\s　・!！?？「」『』〈〉<>()（）:：\-―～〜]/g, '').toLowerCase();
const byTitle = new Map(works.map((w) => [tn(w.title), w]));
const byId = new Map(works.map((w) => [w.id, w]));

/** "2027-04-03" / "2027-04" / "2027" → 並べ替え用の日付（月だけ・年だけは1日・1月1日にそろえる。startLabel が年だけ表示に使う） */
const toDate = (s) => {
  if (!s) return null;
  const [y, m, d] = String(s).split('-');
  if (!m) return `${y}-01-01`;
  // 1月だけわかっている作品を「年だけ」（1月1日）と区別するため、月だけの1月は2日にする
  return `${y}-${m.padStart(2, '0')}-${(d ?? (m === '01' || m === '1' ? '02' : '01')).padStart(2, '0')}`;
};
const firstStart = (o) => (o.seasons ?? []).map((s) => toDate(s.start)).filter(Boolean).sort()[0] ?? null;

let added = 0;
let merged = 0;
for (const [key, o] of Object.entries(official)) {
  if (key.startsWith('_')) continue;
  const start = firstStart(o);
  if (/^Q\d+$/.test(key)) {
    const w = byId.get(key);
    if (!w) continue;
    w.officialSite ??= o.officialSite ?? null;
    // 公式の日付は、Wikidataに日付が無いか、年だけ（1月1日）のときに使う
    if (start && (!w.start || w.start.endsWith('-01-01'))) w.start = start;
    continue;
  }
  if (!o.title) continue;
  const same = byTitle.get(tn(o.title));
  if (same) {
    same.officialKey = key;
    same.officialSite ??= o.officialSite ?? null;
    if (start && (!same.start || same.start.endsWith('-01-01'))) same.start = start;
    merged++;
    continue;
  }
  const studio = (o.staff ?? []).find((s) => /制作$/.test(s.role))?.name;
  works.push({
    id: key,
    slug: key.toLowerCase(),
    title: o.title,
    en: o.en ?? null,
    links: 0,
    kana: o.kana ?? null,
    type: o.type ?? 'TVアニメ',
    start,
    episodes: null,
    officialSite: o.officialSite ?? null,
    basedOn: (o.basedOn ?? []).filter((b) => /^Q\d+$/.test(b.id)),
    studios: studio ? [studio] : [],
    manual: true,
  });
  added++;
}

works.sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '') || a.id.localeCompare(b.id));
await saveState('anime.json', { ...state, works });
console.log(`公式情報: 新作 ${added}件を追加、Wikidataに合流 ${merged}件`);
