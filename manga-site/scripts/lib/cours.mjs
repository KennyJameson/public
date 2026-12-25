// 話数と放送期間のつじつまが合うかを確かめ、何クールかを出す。
// 毎週1話ずつ放送した作品だけ「合う」とみなす（途中で休みが長い分割クール・一挙配信・毎日放送の短編などは null）。
const DAY = 86400e3;
export function checkRun(episodes, start, end) {
  if (!episodes || start?.length !== 10 || end?.length !== 10) return null;
  const weeks = Math.round((Date.parse(end) - Date.parse(start)) / DAY) / 7 + 1;
  // 総集編などの休みの分だけ許す。週の数より多い作品は、未放送の話（Blu-rayだけの話など）が混ざっていることがあるので使わない
  if (episodes < 3 || episodes > weeks + 0.5 || episodes < weeks * 0.8) return null;
  const c = Math.round(weeks / 13);
  const cours = c >= 1 && c <= 4 && Math.abs(weeks / 13 - c) <= 0.3 && episodes >= c * 9 && episodes <= c * 14 ? c : null;
  return { cours };
}
