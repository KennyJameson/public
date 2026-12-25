// 作品ページの「見る順番」を、1期・2期・劇場版のように期ごとに並べる。
// Wikidata では全部の期が1つの作品になっていることが多いので、期の情報は次の順に探す（同じことを2か所に書かない）：
//   1. season-order/<アニメのQ数字>.json（公式・信頼できる記事で確かめた期。書き方は OFFICIAL_GUIDE.md 11章）
//   2. sequels.json の seasons（続編ページ /<slug>/next/ と同じデータ）
//   3. catalog/seasons.json（Wikidata。ビルドのたびに fetch-seasons.mjs が取り直す。番号と放送日がそろった作品だけ）
//   4. official.json に「第2期」以降があるとき、元の作品を「第1期」とみなす
// どれも無い作品は、今までどおり1作品1行。これから放送する期は official.json と sequels.json から自動で足す。
import { animeOf, startLabel, type Franchise } from './franchise';
import type { CatalogWork } from './catalog';
import { officialOf, isFuture, isOnAir } from './official';
import { sequelOf, sequelHref, sequelLabel } from './sequels';
import { allPvOf, type Pv } from './pv';
import seasonsData from '../data/catalog/seasons.json';

export type SeasonOrder = {
  title: string;
  /** 放送順。name は編の名前、note は見る人に役立つ事実を短く */
  seasons: { label: string; name?: string; start: string; episodes?: number; note?: string; cours?: number }[];
  /** 劇場版・OVAなど（キーはアニメのQ数字）。skip を書くと「見なくても話がつながる作品」に分ける。start は Wikidata の日付が年だけ・まちがっているときの公開日 */
  works?: Record<string, { skip?: '総集編' | '先行上映' | '番外編' | 'OVA'; note?: string; start?: string }>;
  checkedAt: string;
  sources: { name: string; url: string }[];
};

const files = import.meta.glob<SeasonOrder>('../data/season-order/*.json', { eager: true, import: 'default' });
const orders = new Map(Object.entries(files).map(([p, d]) => [p.split('/').pop()!.replace('.json', ''), d]));

export type OrderRow = {
  /** この行のアニメ（Q数字） */
  work: string;
  /** 最終回の日・クール数（わかる期だけ。「全何話？」の行で使う） */
  end?: string;
  cours?: number;
  /** 話数を確かめてあるか（手で確認した期、または期ごとの合計が合った期） */
  checked?: boolean;
  /** ページ内リンク用（#Q数字）。1作品につき最初の行だけ */
  id?: string;
  /** 「第2期」。期に分けていない行は null */
  label: string | null;
  /** 編の名前、または作品名 */
  name: string | null;
  kind: string;
  /** 「2023年7月」 */
  when: string;
  start: string;
  episodes: number | null;
  note?: string;
  skip?: string;
  state: 'future' | 'onair' | null;
  pv: Pv | null;
  /** PVの題名の前につける名前 */
  full: string;
  /** 続編ページ */
  next?: string;
};

/** 期の番号とクール。「第3期 第2クール」→ {n:3, c:2}、「2nd Season」→ {n:2}。番号がなければ null */
export const seasonNo = (label?: string | null): { n: number; c: number | null } | null => {
  const s = (label ?? '').normalize('NFKC');
  const m = s.match(/第?\s*(\d+)\s*(?:期|シーズン)/) ?? s.match(/season\s*(\d+)/i) ?? s.match(/(\d+)(?:st|nd|rd|th)\s*season/i);
  if (!m) return null;
  const c = s.match(/第\s*(\d+)\s*クール/);
  return { n: Number(m[1]), c: c ? Number(c[1]) : null };
};
const nice = (label: string) => label.replace(/^(\d+)期/, '第$1期');
/** 「第4期「死滅回游 後編」」→ 第4期 / 死滅回游 後編 */
const split = (label: string): { label: string; name: string | null } => {
  const m = label.match(/^(第\s*\d+\s*期|\d+期|season\s*\d+|\d+(?:st|nd|rd|th) season)\s*(.*)$/i);
  if (!m) return { label, name: null };
  return { label: nice(m[1]), name: m[2].replace(/^[「『]|[」』]$/g, '').trim() || null };
};

type WikiSeason = { no: number; title: string | null; start: string; episodes?: number; end?: string; cours?: number };
const wikiSeasons = (seasonsData as { works: Record<string, WikiSeason[]> }).works ?? {};
const plain = (t: string) => t.normalize('NFKC').replace(/[\s~〜・!?「」]/g, '').toLowerCase();
/** 期の題名から、期の番号だけのものを除いた名前。「とある科学の超電磁砲S」→ そのまま、「◯◯ 第2期」「◯◯ 2」→ null、「◯◯ 遊郭編」→ 遊郭編 */
const NUMBER = /第?\s*(\d+|[一二三四五六七八九十]+)\s*(期|シリーズ|シーズン)|シーズン\s*\d+|season\s*\d+|\d+(st|nd|rd|th)\s*(season|シーズン)|(ファースト|セカンド|サード)シーズン|[()]/gi;
const wikiName = (title: string | null, base: string): string | null => {
  if (!title) return null;
  const t = title.normalize('NFKC');
  const b = base.normalize('NFKC');
  // 番号を除くと作品名（または作品名を短くしたもの）になるなら、名前は出さない
  const bare = plain(t.replace(NUMBER, ''));
  if (!bare || plain(b).startsWith(bare)) return null;
  if (!t.startsWith(b)) return title;
  const rest = t.slice(b.length);
  const name = rest.replace(NUMBER, '').trim();
  if (!name || /^(\d+|[IVX]+)$/.test(name)) return null;
  return /^\s/.test(rest) ? name : title;
};

const monthLabel = (d: string) => {
  const [y, m] = d.split('-').map(Number);
  return m ? `${y}年${m}月` : `${y}年`;
};
const DAY = 86400e3;
const time = (d: string) => Date.parse(d.length === 4 ? `${d}-01-01` : d.length === 7 ? `${d}-01` : d);

/** その期のPV：題名に期の番号か編の名前があるもの → 無ければ、番号のないPVのうち放送の直前に出たもの */
const pvFor = (list: Pv[], all: { label: string; name: string | null; start: string }[], i: number): Pv | null => {
  const s = all[i];
  const no = seasonNo(s.label);
  const newest = (a: Pv[]) => [...a].sort((x, y) => (y.date ?? '').localeCompare(x.date ?? ''))[0] ?? null;
  const words = (s.name ?? '').split(/[／/]/).map((x) => x.trim()).filter((x) => x.length >= 3);
  const byName = list.filter((p) => words.some((w) => p.title.includes(w)));
  if (byName.length) return newest(byName);
  // 「第3期 第2クール」のPVは、第1クールの行には出さない
  const cour = seasonNo(`${s.label} ${s.name ?? ''}`)?.c ?? 1;
  const byNo = no ? list.filter((p) => { const x = seasonNo(p.title); return x?.n === no.n && (x.c === null || x.c === cour); }) : [];
  if (byNo.length) {
    // 同じ期が2行に分かれているときは、放送日より前に出たPVだけ
    const same = all.filter((x) => seasonNo(x.label)?.n === no!.n).length > 1;
    if (!same) return newest(byNo);
    const group = all.filter((x) => seasonNo(x.label)?.n === no!.n);
    // 放送日より前に出たPVのうち、次に始まる行のもの
    return newest(byNo.filter((p) => p.date && (group.find((x) => time(x.start) >= time(p.date!) - 7 * DAY) ?? null) === s))
      // 公開日がわからないPVは、その期の最初の行に出す
      ?? (group[0] === s ? newest(byNo.filter((p) => !p.date)) : null);
  }
  const otherName = (p: Pv) => all.some((x, k) => k !== i && (x.name ?? '').split(/[／/]/).some((w) => w.trim().length >= 3 && p.title.includes(w.trim())));
  return newest(list.filter((p) => {
    if (!p.date || seasonNo(p.title) || otherName(p)) return false;
    const next = all.filter((x) => time(x.start) >= time(p.date!) - 7 * DAY).sort((a, b) => a.start.localeCompare(b.start))[0];
    return next === s && time(s.start) - time(p.date) < 400 * DAY;
  }));
};

const RECAP = /総集編|特別編集版|SPECIAL EDITED/i;

export type WatchOrder = { main: OrderRow[]; skip: OrderRow[]; split: boolean; sources: { name: string; url: string }[]; checkedAt: string | null };

export const watchOrderRows = (f: Franchise): WatchOrder => {
  const works = animeOf(f);
  const data = works.map((w) => orders.get(w.id)).find(Boolean) ?? null;
  const sequel = sequelOf(f);
  const rows: OrderRow[] = [];
  // 期を分ける相手：season-order のある作品 → 続編データのある作品（キーが原作のときは、いちばん新しいTVアニメ）
  const tv = works.filter((w) => w.type === 'TVアニメ' && w.start);
  const sequelWork = sequel?.seasons?.length ? tv.find((w) => w.start!.slice(0, 7) === sequel.seasons![0].start.slice(0, 7)) ?? null : null;
  const sequelTarget = sequelWork ?? (sequel && tv.length === 1 ? tv[0] : null);

  for (const w of works) {
    const extra = data?.works?.[w.id];
    const list = allPvOf(w);
    const own = orders.get(w.id);
    const seasons: { label: string; name: string | null; start: string; episodes?: number; note?: string; next?: string; end?: string; cours?: number; checked?: boolean }[] =
      own?.seasons.map((s) => ({ ...s, name: s.name ?? null, checked: true })) ??
      (w === sequelWork ? sequel!.seasons!.map((s) => ({ ...s, ...split(s.label), checked: true })) : null) ??
      // 期が別の作品としても登録されているとき（続編だけ題名が違うなど）は、二重に出さない
      (wikiSeasons[w.id] ?? [])
        .filter((s) => !works.some((x) => x !== w && x.type === 'TVアニメ' && x.start?.slice(0, 7) === s.start.slice(0, 7)))
        .map((s) => ({ label: `第${s.no}期`, name: wikiName(s.title, w.title), start: s.start, episodes: s.episodes, end: s.end, cours: s.cours, checked: !!s.episodes }));

    const planned = (officialOf(w)?.seasons ?? []).filter((s) => s.label && s.start && seasonNo(s.label));
    const head = planned.map((s) => seasonNo(s.label)!).sort((a, b) => a.n - b.n || (a.c ?? 1) - (b.c ?? 1))[0];
    const first = head?.n ?? 0;
    // 「第3期 第2クール」から始まるときは、その前に第3期 第1クールまである
    const midway = (head?.c ?? 1) >= 2;
    if (!seasons.length && (first >= 2 || (first === 1 && midway)) && w.start) {
      // 話数は、次の期が始まると合計に変わることがあるので、まだ始まっていないときだけ出す
      const started = midway || planned.some((s) => !isFuture(s.start));
      const last = midway ? `第${first}期 第${head!.c! - 1}クール` : `第${first - 1}期`;
      seasons.push({ label: first === 1 ? '第1期 第1クール' : last === '第1期' ? last : `第1期〜${last}`, name: null, start: w.start, episodes: started ? undefined : w.episodes ?? undefined });
    }
    if (seasons.length) {
      const has = (label: string) => {
        const a = seasonNo(label);
        return seasons.some((s) => { const b = seasonNo(`${s.label} ${s.name ?? ''}`); return s.label === label || (!!a && !!b && a.n === b.n && (a.c ?? 1) === (b.c ?? 1)); });
      };
      for (const s of planned) if (!has(s.label!)) seasons.push({ ...split(s.label!), start: s.start!, episodes: s.episodes, end: s.end, cours: s.cours, checked: !!(s.episodes || s.cours) });
      if (w === sequelTarget && sequel?.status === 'dated' && sequel.start && !has(sequelLabel(sequel))) seasons.push({ ...split(sequelLabel(sequel)), start: sequel.start });
      if (w === sequelTarget && sequel) {
        const n = seasonNo(sequelLabel(sequel));
        const hit = seasons.filter((s) => n && seasonNo(s.label)?.n === n.n).at(-1);
        if (hit && isFuture(hit.start)) hit.next = sequelHref(f);
      }
      seasons.sort((a, b) => a.start.localeCompare(b.start));
      const onair = (officialOf(w)?.seasons ?? []).filter(isOnAir);
      seasons.forEach((s, i) => rows.push({
        work: w.id,
        end: s.end,
        cours: s.cours,
        checked: s.checked,
        id: i === 0 ? w.id : undefined,
        label: s.label,
        // 作品名がシリーズ名とちがうときは作品名も出す。2期目からは、同じシリーズに別のTVアニメがあって見分けが必要なときだけ
        name: s.name ?? (w.title === f.title || (i > 0 && tv.length === 1) ? null : w.title),
        kind: w.type,
        when: monthLabel(s.start),
        start: s.start,
        episodes: s.episodes ?? null,
        note: s.note,
        state: isFuture(s.start) ? 'future' : onair.some((x) => x.start === s.start && x.end) ? 'onair' : null,
        pv: pvFor(list, seasons, i),
        full: w.title,
        next: s.next,
      }));
      continue;
    }
    const begin = extra?.start ?? w.start;
    const future = !!begin && isFuture(begin.endsWith('-01-01') ? begin.slice(0, 4) : begin);
    rows.push({
      work: w.id, id: w.id, label: null, name: w.title, kind: w.type,
      when: startLabel({ ...w, start: begin }).replace('（予定）', ''), start: begin ?? '9999', episodes: w.episodes,
      note: extra?.note, skip: extra?.skip ?? (RECAP.test(w.title) ? '総集編' : undefined),
      state: future ? 'future' : null, pv: list[0] ?? null, full: w.title,
    });
  }
  rows.sort((a, b) => a.start.localeCompare(b.start));
  const main = rows.filter((r) => !r.skip);
  // 本編が1つも残らないときは分けない
  const skip = main.length ? rows.filter((r) => r.skip) : [];
  return {
    main: main.length ? main : rows,
    skip,
    split: rows.some((r) => r.label),
    sources: data?.sources ?? [],
    checkedAt: data?.checkedAt ?? null,
  };
};
