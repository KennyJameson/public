// Annict・AniListの作品名から、カタログ（Wikidata）の作品を探す。scripts/fetch-ranking.mjs で使う。
/** 比べるための作品名：全角半角・大文字小文字・記号・欧文のアクセント（É→e）の違いをなくす */
export const norm = (t) =>
  (t ?? '')
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s・･!?.,、。:;'"“”‘’「」『』【】()\[\]{}〈〉《》<>\/|~〜～\-‐‑–—―_*#&＆☆★♪]/g, '');

// 続編の書き方（「第2期」「Season2」「第2クール」「〜編」など）
const SEQUEL = '第[0-9一二三四五六七八九十]+(期|クール|シリーズ|部|章|シーズン)|season\\d|シーズン\\d|\\d+(st|nd|rd|th)season|其の[二三四五六七八九]|最終章';
const SEQUEL_HEAD = new RegExp(`^(${SEQUEL}|\\d+$|(ii|iii|iv)$|if)`, 'i');
const SEQUEL_ANY = new RegExp(`(${SEQUEL}|編$)`, 'i');
/** 名前の切れ目（空白・〜・-・:・カッコ） */
export const BREAK = /^[\s〜～\-‐–—:：(（【「]/;
/** 元の表記 raw から、先頭の作品名（norm した key）を取り除いた残り */
export const restOf = (raw, key) => {
  let i = 0;
  for (let n = 0; i < raw.length && n < key.length; i++) n += norm(raw[i]).length;
  return raw.slice(i);
};
/** 表示用の続編ラベル（カタログの作品名を取り除いた残り） */
const labelOf = (rawRest, raw) => rawRest.replace(/^[\s\-‐〜～~:：]+|[\s\-‐〜～~]+$/g, '') || raw;
/**
 * 作品名の後ろの残りが、続編の書き方かどうか。
 * 続編の目印は「作品名のすぐ後ろ」にあるか、作品名の後ろで名前が切れている（空白・〜・-・:・カッコ）ときだけ認める。
 * 目印がどこかにあるだけで認めると、「シャングリラ・フロンティア 3rd season」が
 * 別作品「シャングリ・ラ」（2009年）の続編と判定されてしまう（「・」は名前の途中にも使うので切れ目にしない）。
 */
export const isSequelRest = (rest, rawRest) => SEQUEL_HEAD.test(rest) || (BREAK.test(rawRest) && SEQUEL_ANY.test(rest));

export const makeMatcher = ({ anime, extra, inRange }) => {
  const byNorm = new Map();
  const byWiki = new Map();
  const byShort = new Map(); // 副題（〜…〜）を外した名前 → 作品
  const add = (m, k, w) => m.set(k, [...(m.get(k) ?? []), w]);
  for (const w of anime) {
    if (w.type === 'アニメ映画') continue;
    for (const t of new Set([norm(w.title), norm(w.en)])) if (t.length >= 2) add(byNorm, t, w);
    const short = norm((w.title ?? '').split(/[〜～]/)[0]);
    if (short.length >= 5 && short !== norm(w.title)) add(byShort, short, w);
    const wk = extra.anime[w.id]?.wiki;
    if (wk) add(byWiki, wk.replace(/_/g, ' '), w);
  }
  // 副題を外した名前は、候補が1作品だけのときに使う（「シャングリラ・フロンティア 3rd season」→「シャングリラ・フロンティア〜…〜」）
  for (const [k, ws] of byShort) if (ws.length === 1 && !byNorm.has(k)) byNorm.set(k, ws);
  const normKeys = [...byNorm.keys()].sort((a, b) => b.length - a.length);
  const pickWork = (cands) => {
    if (!cands?.length) return null;
    return [...cands].sort((a, b) => Number(inRange(b)) - Number(inRange(a)) || (b.start ?? '').localeCompare(a.start ?? ''))[0];
  };
  /**
   * 作品名（とWikipedia記事）→ { w: カタログの作品, label: 続編の部分（例「第3期第2クール」）}
   * 題名の完全一致 → Wikipedia記事 → 続編の書き方 の順に見る。リメイクや続編は昔の作品とWikipedia記事が同じことが多く、
   * 記事を先に見ると「新こちら葛飾区亀有公園前派出所」が1996年版につながってしまう。
   */
  return (title, wikiTitle) => {
    const raw = (title ?? '').replace(/\s*[(（](\d{4}|TV版)[)）]\s*$/, '');
    const k = norm(raw);
    const exact = pickWork(byNorm.get(k));
    if (exact) return { w: exact, label: '' };
    const byArticle = wikiTitle ? pickWork(byWiki.get(wikiTitle.replace(/_/g, ' '))) : null;
    if (byArticle) {
      // 記事の作品より長く題名が一致する作品（「BLEACH」より「BLEACH 千年血戦篇」）があれば、そちらを使う
      const base = norm(byArticle.title);
      for (const key of normKeys) {
        if (key.length <= base.length || key.length < 4 || !k.startsWith(key)) continue;
        const rawRest = restOf(raw, key);
        const w = BREAK.test(rawRest) ? pickWork(byNorm.get(key)) : null;
        if (w && w !== byArticle) return { w, label: labelOf(rawRest, raw) };
      }
      return { w: byArticle, label: '' };
    }
    for (const key of normKeys) {
      if (key.length < 3 || !k.startsWith(key)) continue;
      const rawRest = restOf(raw, key);
      if (!isSequelRest(k.slice(key.length), rawRest)) continue;
      const w = pickWork(byNorm.get(key));
      if (!w) continue;
      return { w, label: labelOf(rawRest, raw) };
    }
    return null;
  };
};
