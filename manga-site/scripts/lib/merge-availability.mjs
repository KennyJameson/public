// 同じ作品の配信状況が2つ（availability.json と availability/<key>.json）あるときの決まり。
// src/lib/catalog.ts と scripts/lib/availability.mjs の両方で使う。
// 確認日（checkedAt）が新しいほうを使う。同じ日なら両方の配信先を合わせる（片方だけを使うと、確認済みの配信先がページから消えるため）。
export const mergeAvailability = (base, file) => {
  if (!base) return file;
  const a = base.checkedAt ?? '', b = file.checkedAt ?? '';
  if (a !== b) return b > a ? file : base;
  if (file.none) return base;
  if (base.none) return file;
  const others = [...new Set([...(base.others ?? []), ...(file.others ?? [])])];
  const sources = [...(base.sources ?? []), ...(file.sources ?? [])].filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i);
  // 区分が違うときは「見放題」とわかっているほうを使う（「配信」「配信（先行）」は区分がまだ分からないときの書き方）
  const services = { ...(base.services ?? {}) };
  for (const [k, v] of Object.entries(file.services ?? {})) if (!services[k] || !services[k].includes('見放題')) services[k] = v;
  return { ...base, ...file, services, others, sources };
};
