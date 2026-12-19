// どのページにどんなOGP画像を付けるか（indexしているページだけ）。/og/<id>.png
import { franchises, indexableParent, bestVodOf, vodGroupsOf, animeOf, type Franchise } from './franchise';
import { vodInfo, vodOrder } from './anime';
import { officialOf } from './official';
import { parentLastmod } from './lastmod';
import { latestOf, hasLatestPage } from './latest';
import { sequelOf, sequelLabel, statusText, ymdLabel } from './sequels';
import { dateLabel } from './offers';
import type { OgCard } from './og';

const checked = (d: string | null | undefined) => (d ? `${dateLabel(d)}に確認` : undefined);
const names = (keys: string[]) => keys.map((k) => vodInfo[k]?.name).filter(Boolean).join('・');

const parentCard = (f: Franchise): OgCard => {
  const best = bestVodOf(f, vodOrder);
  const checkedVod = vodGroupsOf(f).length > 0;
  const stream = animeOf(f).flatMap((w) => officialOf(w)?.seasons ?? []).flatMap((s) => s.stream ?? []).find((x) => x.day && x.time);
  const chips: OgCard['chips'] = [];
  if (best.length) chips.push({ text: `見放題 ${names(best)}` });
  if (stream) chips.push({ text: `毎週${stream.day}曜 ${stream.time}〜`, tone: 'orange' });
  return { kicker: checkedVod ? 'どこで見れる？配信まとめ' : f.mangaOnly ? '漫画の作品情報' : 'あらすじと作品情報', title: f.title, chips, date: checked(parentLastmod(f)) };
};
const nextCard = (f: Franchise): OgCard => {
  const s = sequelOf(f)!;
  return { kicker: '続編情報', title: `${f.title}\n${sequelLabel(s)}はいつ？`, chips: [{ text: s.status === 'dated' ? `${ymdLabel(s.start)}から放送予定` : statusText(s), tone: 'orange' }], date: checked(s.checkedAt) };
};
const latestCard = (f: Franchise): OgCard => {
  const l = latestOf(f)!;
  const m = l.series[0];
  return { kicker: '最新刊は何巻？', title: f.title, chips: [{ text: `最新刊 ${m.latest.vol}巻`, tone: 'orange' }], date: checked(l.checkedAt) };
};

export const ogCards = (): { id: string; card: OgCard }[] => {
  const out: { id: string; card: OgCard }[] = [];
  for (const f of franchises) {
    if (indexableParent(f)) out.push({ id: f.slug, card: parentCard(f) });
    if (sequelOf(f)) out.push({ id: `${f.slug}-next`, card: nextCard(f) });
    if (hasLatestPage(f)) out.push({ id: `${f.slug}-saishinkan`, card: latestCard(f) });
  }
  return out;
};
/** ページから使う：画像があればそのパス、無ければ undefined（サイト共通の画像になる） */
export const ogPathOf = (f: Franchise, kind: 'parent' | 'next' | 'saishinkan') =>
  kind === 'parent' ? (indexableParent(f) ? `/og/${f.slug}.png` : undefined) : kind === 'next' ? (sequelOf(f) ? `/og/${f.slug}-next.png` : undefined) : hasLatestPage(f) ? `/og/${f.slug}-saishinkan.png` : undefined;
