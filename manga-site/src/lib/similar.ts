// 「次に見るなら」：雰囲気の近い作品を選ぶ（作品ページのいちばん下）
//   1. 紹介文（あらすじ・おすすめ・タグ）と Wikidata のジャンルから、作品ごとに「テーマ」（学園・頭脳戦・音楽 など）を付ける
//   2. 珍しいテーマが重なるほど高い点にする（「バトル」だけの一致はほとんど点にならない）
//   3. 同じ監督・同じ作者・同じ制作会社は、テーマが重なったうえでの加点だけにする
//   4. 年代・見る人の層（子ども向け／大人向け）・今の人気で調整する
// 並べるのは紹介文がある作品だけ。作品が増えたり紹介文が増えたりすると、ビルドのたびに自動で選び直される
import { franchises, introOf, animeOf, mangaHref, workHref, indexableParent, type Franchise } from './franchise';
import { genresOf, authorsOf, startOf, recentViewsOf, popularityOf } from './extras';
import { studioOf, sameStudioOf, vodsOf, vodLabel } from './studios';
import { pvOfFranchise } from './pv';

/** テーマ：[表示名, 言葉（タグ・あらすじ・おすすめ・ジャンルに出てきたら付ける）] */
const THEMES: [string, RegExp][] = [
  ['異世界', /異世界|転移/],
  ['転生', /転生|生まれ変わ|前世/],
  ['悪役令嬢・婚約', /悪役令嬢|婚約破棄|令嬢もの|乙女ゲーム|聖女/],
  ['成り上がり', /成り上が|追放|最弱|落ちこぼれ|下克上|見下され/],
  ['最強主人公', /最強主人公|無双|俺TUEEE|無自覚最強|チート|規格外/],
  ['魔法学校', /魔法学[校院園]|魔術学院|魔法科/],
  ['魔法・魔女', /魔法使い|魔女|魔術師|魔導/],
  ['魔法少女', /魔法少女|変身ヒロイン|プリキュア/],
  ['冒険ファンタジー', /冒険者|冒険ファンタジー|王道ファンタジー|ハイ・ファンタジー|勇者|魔王|ダンジョン|ドラゴン/],
  ['旅', /旅もの|ロードムービー|旅を続け|旅する|旅に出|旅へ|旅の|旅が/],
  ['ダークファンタジー', /ダーク・?ファンタジー/],
  ['ダークな世界観', /ダーク|残酷|グロ|容赦の?な|シリアス|絶望/],
  ['人外との戦い', /呪い|呪術|鬼を|鬼と|悪魔|巨人[がの](?!星)|喰種|怪獣|退魔|祓|怪異|使徒/],
  ['能力バトル', /能力バトル|異能|能力者|超能力|特殊能力|頭脳戦バトル/],
  ['頭脳戦', /頭脳戦|心理戦|読み合い|駆け引き|騙し合|だまし合|ギャンブル|賭け/],
  ['デスゲーム', /デスゲーム|命がけのゲーム|命をかけたゲーム|サバイバルゲーム|殺し合い/],
  ['剣戟・時代劇', /剣戟|チャンバラ|時代劇|侍|剣客|幕末|浪人剣/],
  ['忍者', /忍者|忍び/],
  ['歴史', /歴史(?!的な|を振)|戦国|三国志|江戸時代|明治|大正|平安|鎌倉|室町|ヴァイキング/],
  ['戦記・軍略', /戦記|軍略|軍師|戦争ドラマ|傭兵|ミリタリー|反戦/],
  ['後宮・宮廷', /後宮|宮廷|皇帝|王宮|皇后/],
  ['謎解き', /ミステリ|謎解き|名?探偵|推理|事件の真相/],
  ['サスペンス', /サスペンス|スリラー|スリル|考察|伏線/],
  ['ホラー', /ホラー|怖い話|恐怖|ゾンビ/],
  ['妖怪・あやかし', /妖怪|あやかし|妖[がとの]|怪異/],
  ['吸血鬼', /吸血鬼|ヴァンパイア/],
  ['復讐', /復讐|復讐劇|仇/],
  ['殺し屋・裏社会', /殺し屋|暗殺|裏社会|マフィア|極道|ヤクザ|ギャング/],
  ['スパイ・警察', /スパイ|諜報|公安|刑事|警察|捜査/],
  ['タイムリープ', /タイムリープ|タイムスリップ|ループ|やり直し|過去に戻|過去を変え|過去へ|時間を(超|越|戻|さかのぼ)|タイムマシン/],
  ['ロボット', /ロボット(もの|アニメ|に乗|バトル)|スーパーロボット|リアルロボット|モビルスーツ|パイロット/],
  ['宇宙', /宇宙(?!人)|スペースオペラ|銀河/],
  ['近未来SF', /近未来|サイバーパンク|ディストピア|アンドロイド|人工知能|電脳|SF/],
  ['終末世界', /終末|文明が|人類滅亡|荒廃/],
  ['VR・ゲーム世界', /VR|MMO|ゲーム世界|ゲームの世界/],
  ['音楽・バンド', /バンド|吹奏楽|軽音|ピアノ|オーケストラ|音楽もの|演奏/],
  ['アイドル・芸能界', /アイドル|芸能界|声優を目指|ライブシーン/],
  ['ものづくり・創作', /ものづくり|創作|漫画家|アニメ制作|クリエイター|美大|イラストレーター|デザイナー/],
  ['野球', /野球|甲子園/],
  ['サッカー', /サッカー/],
  ['バスケ・バレー', /バスケ|バレーボール|排球/],
  ['スポーツ', /スポーツ|スポ根|部活もの|テニス|水泳|陸上|自転車競技|柔道|ボクシング|フィギュアスケート|バドミントン|卓球|ラグビー|競馬|全国大会|インターハイ/],
  ['格闘', /格闘|武術|肉弾バトル|総合格闘/],
  ['カーレース', /カーレース|公道バトル|レーサー|レーシング/],
  ['ヤンキー', /ヤンキー|不良(?!品)|暴走族/],
  ['ラブコメ', /ラブコメ/],
  ['じれったい恋', /じれったい|もどかしい|両片思い|片思い|すれ違い|甘酸っぱい/],
  ['少女漫画の恋', /少女漫画|溺愛|胸キュン|胸がきゅん/],
  ['大人の恋', /大人の恋|大人のラブ|社会人の恋|オフィスラブ|不倫/],
  ['恋愛', /恋愛|純愛|ラブストーリー|初恋/],
  ['百合', /百合|ガールズラブ/],
  ['BL', /ボーイズラブ|やおい|BL/],
  ['ハーレム', /ハーレム|ヒロイン多数/],
  ['日常・ほのぼの', /日常系|日常コメディ|ほのぼの|癒や?し|ゆるい|まったり|のんびり|CGDCT|ほっこり/],
  ['スローライフ', /スローライフ|田舎暮らし|領地/],
  ['キャンプ・アウトドア', /キャンプ|登山|釣り|アウトドア/],
  ['グルメ', /グルメ|料理|飯テロ|食堂|レストラン|食べ歩き/],
  ['お仕事', /お仕事|会社員|社会人|職業もの|プロの仕事|サラリーマン/],
  ['医療', /医療|医師|外科|病院|看護|薬師|薬学/],
  ['学園', /学園|高校|生徒会|学院|クラスメイト/],
  ['青春', /青春/],
  ['家族の絆', /家族(?!で|向け|に人気)|疑似親子|子育て|兄妹|姉妹|兄弟/],
  ['泣ける', /泣ける|切ない|感動|涙/],
  ['ギャグ', /ギャグ|パロディ|ドタバタ|ハイテンション|ツッコミ/],
  ['仲間と冒険', /仲間との絆|仲間の絆|仲間と.{0,8}(冒険|旅)|海賊|トレジャー|アドベンチャー|冒険(?!者)/],
  ['熱血バトル', /王道バトル|熱血|王道少年|努力.{0,3}友情|熱いバトル/],
  ['アクション', /アクション|バトル/],
  ['動物', /動物|猫が|犬が|ペット|もふもふ/],
  ['群像劇', /群像劇/],
  ['政治・社会派', /政治|社会派|陰謀/],
  ['女の子の友情', /少女同士の絆|女の子たち|女子高生たち|少女たちの/],
];
/** 数が多く「似ている理由」になりにくいテーマ（点を軽くし、これだけの一致は足りないときの埋め合わせにする） */
const BROAD = new Set(['アクション', '学園', '青春', '恋愛', '家族の絆', '泣ける', 'サスペンス', '仲間と冒険', 'お仕事', '近未来SF', '人外との戦い', 'ギャグ', '旅', 'ダークな世界観', '群像劇', '日常・ほのぼの']);
const ACTIVE = ['アクション', '能力バトル', '熱血バトル', '人外との戦い', 'ダークファンタジー', '剣戟・時代劇', '格闘'];
const KIDS = /子ども向け|子供向け|子供番組|親子で|幼児|ファミリー映画/;
/** 紹介文に「子ども向け」と書いていない長寿の子ども向けシリーズ（作品名で判定） */
const KIDS_TITLE = /プリキュア|ドラえもん|クレヨンしんちゃん|アンパンマン|ちびまる子|サザエさん|おじゃる丸|忍たま|忍者乱太郎|デジモン|DIGIMON|デジタルモンスター|ポケットモンスター|妖怪ウォッチ|しまじろう|パウ・パトロール|きかんしゃトーマス|爆丸|ベイブレード|おしりたんてい|ムーミン|オバケのQ太郎|ハットリくん|キテレツ|チンプイ|星のカービィ|プリパラ|アイカツ/;
const ADULT = /ヘンタイ|エッチ|アダルトゲーム|お色気|過激な描写|成人向け|美少女ゲーム/;

type Feat = {
  f: Franchise; themes: Map<string, number>; norm: number; directors: string[]; authors: string[]; studios: string[];
  year: number | null; kids: boolean; adult: boolean; likes: string; heat: number;
  /** 戦う・激しい作品 */ active: boolean; /** 並べてよい（紹介文があり、検索に出している） */ ready: boolean; pv: boolean;
};
const people = (s: string) => s.split(/[／、・\/,]/).map((x) => x.replace(/[（(].*?[）)]/g, '').replace(/さん$/, '').trim()).filter((x) => x.length >= 2);

const build = (f: Franchise): Feat => {
  const intro = introOf(f);
  // 紹介文がまだ無い作品は、ジャンルだけで「次に見るなら」を選ぶ（候補としては出さない）
  const secs = intro?.sections ?? [];
  const visuals = secs.flatMap((s) => s.visuals ?? []);
  const tags = visuals.flatMap((v) => (v.kind === 'tags' ? v.items : [])).join('\n');
  const genres = genresOf(f).join('\n');
  const story = secs.length ? secs.filter((s) => s.type === 'story' || s.type === 'world').map((s) => `${s.heading}\n${s.text}`).join('\n') : intro?.text ?? '';
  const rec = secs.filter((s) => s.type === 'recommend').map((s) => `${s.heading}\n${s.text}`).join('\n');
  // 「『〇〇』が好きな人に」の作品名は、テーマの言葉としては数えない
  const plain = (s: string) => s.replace(/『[^』]*』/g, '');
  const themes = new Map<string, number>();
  for (const [name, re] of THEMES) {
    const w = (re.test(tags) ? 1 : 0) + (re.test(genres) ? 0.7 : 0) + (re.test(plain(rec)) ? 0.5 : 0) + (re.test(plain(story)) ? 0.5 : 0);
    if (w) themes.set(name, Math.min(w, 1.5));
  }
  const all = `${tags}\n${genres}\n${rec}`;
  const start = startOf(f);
  const animeStart = animeOf(f).map((w) => w.start).filter(Boolean).sort().pop();
  return {
    f, themes, norm: 0,
    directors: [...new Set(visuals.flatMap((v) => (v.kind === 'staff' ? v.rows.filter((r) => /監督/.test(r.role) && !/作画|音響|美術|撮影|助/.test(r.role)).flatMap((r) => people(r.name)) : [])))],
    authors: authorsOf(f),
    studios: [...new Set(animeOf(f).flatMap((w) => w.studios))].filter((s) => studioOf(s)),
    year: Number((animeStart ?? start)?.slice(0, 4)) || null,
    kids: KIDS.test(all) || KIDS_TITLE.test(f.title), adult: ADULT.test(all),
    likes: rec,
    active: ACTIVE.some((t) => themes.has(t)),
    ready: !!intro && indexableParent(f), pv: !!pvOfFranchise(f),
    heat: Math.log10(10 + recentViewsOf(f)) + Math.min(popularityOf(f) / 20000, 1.5),
  };
};
const feats = new Map<string, Feat>();
for (const f of franchises) { const x = build(f); if (x.themes.size) feats.set(f.key, x); }

const df = new Map<string, number>();
for (const x of feats.values()) if (x.ready) for (const t of x.themes.keys()) df.set(t, (df.get(t) ?? 0) + 1);
const idf = (t: string) => Math.log(1 + feats.size / (df.get(t) ?? 1)) * (BROAD.has(t) ? 0.6 : 1);
for (const x of feats.values()) x.norm = Math.sqrt([...x.themes].reduce((s, [t, w]) => s + (w * idf(t)) ** 2, 0));

export type NextPick = { f: Franchise; href: string; reasons: string[]; hook: string | null; vod: string | null; score: number };
const cache = new Map<string, NextPick[]>();
export const nextPicksOf = (f: Franchise, n = 6): NextPick[] => {
  const hit = cache.get(f.key);
  if (hit) return hit.slice(0, n);
  const me = feats.get(f.key);
  const out: NextPick[] = [];
  if (me) {
    // すぐ上の「〇〇の作品」（制作会社）に出している作品は、ここでは出さない
    const shown = new Set(sameStudioOf(f).flatMap((x) => x.picks.map((p) => p.f.key)));
    const list = [...feats.values()].flatMap((o) => {
      if (o.f.key === f.key || shown.has(o.f.key) || !o.ready || (o.adult && !me.adult)) return [];
      const common = [...me.themes].filter(([t]) => o.themes.has(t)).map(([t, w]) => ({ t, v: w * o.themes.get(t)! * idf(t) ** 2 })).sort((a, b) => b.v - a.v);
      const director = me.directors.find((d) => o.directors.includes(d));
      const author = me.authors.find((a) => o.authors.includes(a));
      const liked = me.likes.includes(`『${o.f.title}』`) || o.likes.includes(`『${f.title}』`);
      const sharp = common.filter((c) => !BROAD.has(c.t));
      if (!author && !liked && !common.length) return [];
      const close = !!author || liked || (sharp.length >= 1 && common.length >= (introOf(f) ? 2 : 1)) || common.length >= 3;
      if (!close && (me.active !== o.active || me.kids !== o.kids)) return [];
      let s = common.reduce((a, c) => a + c.v, 0) / (me.norm * o.norm);
      if (liked) s += 0.3;
      if (author) s += 0.2;
      if (director) s += 0.12;
      if (me.studios.some((x) => o.studios.includes(x))) s += 0.05;
      if (me.year && o.year) s *= Math.max(0.5, 1 - Math.max(0, Math.abs(me.year - o.year) - 3) * 0.02);
      if (me.active !== o.active) s *= 0.7;
      if (me.kids !== o.kids) s *= 0.5;
      if (f.mangaOnly !== o.f.mangaOnly && !f.mangaOnly) s *= 0.6;
      s *= 0.55 + o.heat * 0.13;
      if (o.pv) s *= 1.25; // その場で公式PVを見られる作品を優先
      if (me.kids && !o.kids) s -= 20; // 子ども向けの作品には、まず子ども向けの作品を
      if (!close) s -= 10; // ゆるい一致だけの作品は、近い作品が6つに足りないときだけ使う
      const reasons = [author && `同じ作者（${author}）`, director && `同じ監督（${director}）`, ...[...sharp, ...common.filter((c) => BROAD.has(c.t))].map((c) => c.t)].filter(Boolean).slice(0, 2) as string[];
      return [{ f: o.f, href: o.f.mangaOnly ? mangaHref(o.f) : workHref(o.f), reasons, hook: introOf(o.f)?.sections?.[0]?.heading ?? null, vod: vodLabel(vodsOf(o.f)), score: s }];
    }).sort((a, b) => b.score - a.score);
    // 同じ作者の作品ばかりにならないように2つまで
    let sameAuthor = 0;
    for (const p of list) {
      if (p.reasons[0]?.startsWith('同じ作者') && ++sameAuthor > 2) continue;
      out.push(p);
      if (out.length >= 12) break;
    }
  }
  cache.set(f.key, out);
  return out.slice(0, n);
};
/** 点検用（scripts から使う） */
export const themesOf = (f: Franchise) => [...(feats.get(f.key)?.themes.keys() ?? [])];
