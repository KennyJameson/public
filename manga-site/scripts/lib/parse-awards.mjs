// Wikipedia の漫画賞ページ（action=parse の HTML）から「受賞作品へのリンク・年・部門/順位」を取り出す。
// ブラウザの DOM でも linkedom でも動くように、標準 DOM API だけを使う。
// 候補作・ノミネート・選考結果は除外（受賞・ランクインだけ）。年が読めないものは null のまま。
const SKIP = /概要|選考委員|選考方法|脚注|注釈|出典|参考|関連|外部|掲載誌|沿革|要領|実行委員|エントリー|賞金|歴史|経緯|について|問題点|影響|スタッフ|違い/;
const NG = /候補|選考結果|ノミネート|一次|二次|選外|次点|得点/;
const yearOf = (s) => {
  if (!s || /年代/.test(s) || /\d\s*[-–〜]\s*第?\d|から第/.test(s)) return null;
  const m = s.match(/(19[5-9]\d|20[0-4]\d)/);
  return m ? Number(m[1]) : null;
};
const tag = (e) => (e && e.tagName ? e.tagName.toUpperCase() : '');
const own = (e) =>
  [...e.childNodes]
    .filter((n) => !(n.nodeType === 1 && /^(UL|OL|DL)$/.test(tag(n))))
    .map((n) => n.textContent)
    .join('')
    .replace(/\s+/g, ' ');
const up = (e, names) => {
  for (let p = e.parentNode; p && p.nodeType === 1; p = p.parentNode) if (names.includes(tag(p))) return p;
  return null;
};
const cellsOf = (tr) => [...tr.children].filter((c) => /^(TD|TH)$/.test(tag(c)));
const dtOf = (el) => {
  const dd = up(el, ['DD']);
  if (!dd) return '';
  let p = dd.previousElementSibling;
  while (p && tag(p) !== 'DT') p = p.previousElementSibling;
  return p ? p.textContent.trim() : '';
};
const isHeading = (e) => /^H[2-4]$/.test(tag(e)) || (tag(e) === 'DIV' && /mw-heading/.test(e.getAttribute('class') || ''));

export function parseAwardDoc(doc) {
  for (const sel of ['.reflist', '.references', '.navbox', '#toc', '.toc', 'sup.reference', 'style']) {
    doc.querySelectorAll(sel).forEach((e) => e.remove());
  }
  const res = [];
  let h2 = '', h3 = '', skip = false;
  for (const el of doc.querySelectorAll('h2,h3,h4,tr,li')) {
    const t0 = tag(el);
    if (t0 === 'H2') { h2 = el.textContent; h3 = ''; skip = SKIP.test(h2); continue; }
    if (t0 === 'H3' || t0 === 'H4') { h3 = el.textContent; continue; }
    if (skip || SKIP.test(h3)) continue;
    if (t0 === 'LI' && up(el, ['TABLE'])) continue;
    const t = own(el);
    const dt = dtOf(el);
    if (NG.test(t) || NG.test(dt)) continue;
    let year = null, detail = '';
    if (t0 === 'LI') {
      year = yearOf(t);
      let bad = false;
      for (let a = up(el, ['LI']); a; a = up(a, ['LI'])) {
        const ot = own(a);
        if (NG.test(ot)) { bad = true; break; }
        year ??= yearOf(ot);
        if (!detail) { const m = ot.trim().match(/^(.{1,12}(部門|賞))[:：]?$/); if (m) detail = m[1]; }
      }
      if (bad) continue;
      year ??= yearOf(dt);
      if (year == null) {
        let s = el.parentNode?.previousElementSibling;
        for (let i = 0; s && i < 3 && year == null; i++, s = s.previousElementSibling) {
          if (isHeading(s)) break;
          year = yearOf(s.textContent.slice(0, 40));
        }
      }
      year ??= yearOf(h3) ?? yearOf(h2);
      if (!detail && dt && dt.length <= 15 && !yearOf(dt)) detail = dt;
    } else {
      const cells = cellsOf(el);
      const tb = up(el, ['TABLE']);
      const cap = tb?.querySelector('caption')?.textContent;
      year = yearOf((cells[0]?.textContent || '') + ' ' + (cells[1]?.textContent || '')) ?? yearOf(h3) ?? yearOf(h2) ?? yearOf(cap);
    }
    const links = [...el.querySelectorAll('a')].filter(
      (a) => /^(\.\/|\/wiki\/)[^:]+$/.test(a.getAttribute('href') || '') && (t0 !== 'LI' || up(a, ['LI']) === el),
    );
    for (const a of links) {
      let d = detail;
      if (t0 === 'TR') {
        const td = up(a, ['TD', 'TH']);
        const cells = cellsOf(el);
        const idx = cells.indexOf(td);
        const tb = up(el, ['TABLE']);
        const headRow = tb?.querySelector('tr');
        const hcells = headRow ? cellsOf(headRow) : [];
        const hdr = (hcells[idx]?.textContent || '').replace(/\[\d+\]/g, '').trim();
        if (NG.test(hdr)) continue;
        const first = (cells[0]?.textContent || '').trim();
        d = [
          /順位/.test(hcells[0]?.textContent || '') && /^\d+$/.test(first) ? `${first}位` : '',
          /部門|賞/.test(hdr) && hdr.length <= 20 ? hdr : '',
        ].filter(Boolean).join(' ');
      } else {
        const before = t.split(a.textContent)[0];
        const m = before.match(/([^、。:：『（]{1,15}(賞|部門))\s*[:：]?\s*『?$/);
        if (m) d = m[1].trim();
        else { const m2 = t.trim().match(/^([^、。:：『（]{1,15}賞)\s*[:：]/); if (m2) d = m2[1]; }
      }
      const href = a.getAttribute('href').replace(/^\.\/|^\/wiki\//, '').split('#')[0];
      let title;
      try { title = decodeURIComponent(href).replace(/_/g, ' '); } catch { continue; }
      res.push({ title, year, detail: d });
    }
  }
  return res;
}
