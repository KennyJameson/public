// 季節ごとの「声優別 出演作品」の集計（/anime/<季節>/seiyu/）。
// 公式サイトで確認したキャスト（official.json の cast。1作品あたり主なキャスト最大8人）だけを使う。
// Wikidata のキャストは前の期の出演者が混ざることがあるので、ここでは数えない。
import { officialOf } from './official';
import { seiyuPersonOf, type Seiyu } from './cast';
import kanaJson from '../data/seiyu-kana.json';
import { seasonPages, type SeasonRow } from './season';

export type SeasonRole = { row: SeasonRow; role: string };
export type SeasonSeiyu = { name: string; kana: string | null; page: Seiyu | null; works: SeasonRole[]; views: number };

/** Wikidata に読みがなが無い声優の読み（五十音順と検索に使う） */
const kanaData = (kanaJson as { kana: Record<string, string> }).kana;

/** 「内田 秀・水中雅章」のように2人が1つの役に並んでいるときは分ける（「M・A・O」のような1人の名前は分けない） */
const splitNames = (s: string) => {
  const parts = s.split(/[・、／]/).map((x) => x.trim());
  return parts.length > 1 && parts.every((x) => /\p{Script=Han}/u.test(x) && x.replace(/\s/g, '').length >= 3) ? parts : [s];
};
const nameKey = (s: string) => s.normalize('NFKC').replace(/\s/g, '');

export const seasonCast = (all: SeasonRow[]) => {
  // 劇場での先行上映は「今期のテレビ・配信アニメ」の数に入れない。同じ作品が2行あるとき（第2クールなど）は1作品と数える
  const seen = new Set<string>();
  const rows = all.filter((r) => {
    if (/劇場/.test(r.broadcast ?? '') || seen.has(r.work.id)) return false;
    seen.add(r.work.id);
    return true;
  });
  const known = rows.filter((r) => r.confirmed && officialOf(r.work)?.cast?.length);
  const waiting = rows.filter((r) => !known.includes(r));

  const map = new Map<string, SeasonSeiyu>();
  for (const row of known) {
    for (const c of officialOf(row.work)!.cast!.flatMap((x) => splitNames(x.name).map((name) => ({ ...x, name })))) {
      const key = nameKey(c.name);
      const p = seiyuPersonOf(c.name);
      const e = map.get(key) ?? { name: /\p{Script=Han}/u.test(c.name) ? c.name.replace(/\s/g, '') : c.name, kana: p.kana ?? kanaData[key] ?? (/^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(key) ? key : null), page: p.page, works: [], views: 0 };
      map.set(key, e);
      const same = e.works.find((w) => w.row === row);
      if (same) same.role += `・${c.role}`;
      else {
        e.works.push({ row, role: c.role });
        e.views += row.views;
      }
    }
  }
  const people = [...map.values()].sort((a, b) => b.works.length - a.works.length || b.views - a.views);
  const checkedAt = known.map((r) => officialOf(r.work)!.checkedAt).sort().pop() ?? null;
  return { rows, known, waiting, people, checkedAt };
};

const LINES = ['あ', 'か', 'さ', 'た', 'な', 'は', 'ま', 'や', 'ら', 'わ'];
const HEADS = 'あかさたなはまやらわ';
/** 読みがなの行（「うらかずき」→「あ」）。読みが分からない声優は null */
export const kanaLine = (kana: string | null) => {
  const c = kana?.normalize('NFD').replace(/[\u30a1-\u30f6]/g, (x) => String.fromCharCode(x.charCodeAt(0) - 0x60))[0];
  if (!c || c < 'ぁ' || c > 'ん') return null;
  if (c === 'ぁ') return 'あ';
  let i = 0;
  while (i + 1 < HEADS.length && c >= (HEADS[i + 1] === 'や' ? 'ゃ' : HEADS[i + 1] === 'わ' ? 'ゎ' : HEADS[i + 1])) i++;
  return HEADS[i];
};
export const byKanaLine = (people: SeasonSeiyu[]) => {
  const sorted = [...people].sort((a, b) => (a.kana ?? '').localeCompare(b.kana ?? '', 'ja') || a.name.localeCompare(b.name, 'ja'));
  const groups = LINES.map((l) => ({ label: `${l}行`, people: sorted.filter((p) => kanaLine(p.kana) === l) }));
  groups.push({ label: 'そのほか（読みを確認中）', people: sorted.filter((p) => !kanaLine(p.kana)) });
  return groups.filter((g) => g.people.length > 0);
};

/** キャストを確認できた作品が20以上、かつ全体の半分以上ある季節だけページにする（少ないうちは本数に意味がないため） */
export const seasonCastPages = () =>
  seasonPages()
    .map((p) => ({ ...p, cast: seasonCast(p.rows) }))
    .filter((p) => p.cast.known.length >= 20 && p.cast.known.length * 2 >= p.cast.rows.length);
