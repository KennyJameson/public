// ニュース記事（src/data/news/<slug>.json と英語版 src/data/news-en/<slug>.json）が NEWS_GUIDE.md のルールどおりか確かめる。
// 定期実行は push する前に必ず実行し、NG の記事は出さない（直せないなら消して次の回に回す）。
// 使い方: node scripts/check-news.mjs   → 問題があれば一覧を出して終了コード1
import { readFile, readdir, stat } from 'node:fs/promises';

const DIR = 'src/data/news';
const EN_DIR = 'src/data/news-en';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/;
const TWEET = /^https:\/\/x\.com\/[A-Za-z0-9_]+\/status\/\d+$/;
const PUBLISHED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/;
const https = (u) => typeof u === 'string' && /^https:\/\/[^\s]+$/.test(u);
const str = (v) => typeof v === 'string' && v.trim().length > 0;
const len = (v) => [...String(v ?? '')].length;
const todayJst = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const ITEM_KEYS = ['slug', 'date', 'tag', 'franchise', 'title', 'searchTitle', 'headline', 'subject', 'short', 'description', 'officialPost', 'officialTop', 'video', 'images', 'lead', 'factsTitle', 'facts', 'studios', 'links', 'sections', 'publishedAt', 'xPosts', 'sns', 'checkedAt', 'sources', 'credit'];
const TAGS = ['アニメ化決定', '放送決定', '放送日決定', '続編決定', '新作映画', '新PV', 'キャスト発表', '主題歌', '配信決定', 'イベント', '新作漫画', 'ゲーム', '第1話', 'ランキング', 'その他'];
/** 第1話の反応まとめ（EP1_GUIDE.md）。英語版は作らない。感想は放送の数日後に足すので、最初は0件でよい */
const EP1 = '第1話';
/** 毎週日曜の今週のランキング（WEEKLY_RANKING_GUIDE.md）。自社の集計なので、公式X・英語版・公式の出典は無くてよい。画像は複数作品の権利表記（credits）つき */
const RANKING = 'ランキング';
const EP1_MIN = 3; // 題名に「反応・感想」と書いてよい件数
const EN_KEYS = ['slug', 'work', 'tag', 'title', 'searchTitle', 'headline', 'description', 'videoTitle', 'videoChannel', 'imageAlts', 'lead', 'factsTitle', 'facts', 'linkNames', 'sections', 'sourceNames', 'checkedAt'];

const errors = [];
const readJson = async (path, err) => {
  try { return JSON.parse(await readFile(path, 'utf8')); } catch (e) { err(`JSONが読めない: ${e.message}`); return null; }
};

// 手書きの news.json（slug と Xの反応の重複チェックにだけ使う）
const legacy = (JSON.parse(await readFile('src/data/news.json', 'utf8')).items ?? []);
const files = (await readdir(DIR).catch(() => [])).filter((f) => f.endsWith('.json'));
const enFiles = new Set((await readdir(EN_DIR).catch(() => [])).filter((f) => f.endsWith('.json')));

const seenPost = new Map(); // ポストID → 記事slug
const postId = (u) => (String(u).match(/status\/(\d+)/) ?? [])[1];
for (const n of legacy) for (const u of n.xPosts ?? []) if (postId(u)) seenPost.set(postId(u), n.slug);

for (const f of files) {
  const err = (m) => errors.push(`news/${f}: ${m}`);
  const n = await readJson(`${DIR}/${f}`, err);
  if (!n) continue;
  const slug = f.replace(/\.json$/, '');
  for (const k of Object.keys(n)) if (!ITEM_KEYS.includes(k)) err(`知らない項目: ${k}`);
  if (n.slug !== slug) err(`slug（${n.slug}）とファイル名が違う`);
  if (!SLUG.test(slug)) err('slug は「YYYY-MM-DD-英小文字とハイフン」（例 2026-12-20-dandadan-movie）');
  if (legacy.some((x) => x.slug === slug)) err('同じ slug が news.json にもある');
  if (!DATE.test(n.date ?? '') || n.date > todayJst) err('date は発表日 YYYY-MM-DD（未来の日付は不可）');
  if (DATE.test(n.date ?? '') && !slug.startsWith(n.date)) err('slug の先頭は date と同じ日付');
  if (!TAGS.includes(n.tag)) err(`tag は ${TAGS.join('／')} のどれか（今 ${n.tag}）`);
  if (n.tag !== RANKING && !/^[a-z0-9-]+$/.test(n.franchise ?? '')) err('franchise は作品ページのslug（/<slug>/ の部分）');
  if (!str(n.title) || len(n.title) < 20 || len(n.title) > 70) err(`title は20〜70字（今 ${len(n.title)}字）`);
  if (n.searchTitle !== undefined && (!str(n.searchTitle) || len(n.searchTitle) > 45)) err('searchTitle は45字以内（検索結果に出す題名。書かなければ title が出る）');
  if (!str(n.headline) || len(n.headline) > 45) err(`headline は45字以内（今 ${len(n.headline)}字）`);
  if (!str(n.subject) || len(n.subject) > 30) err('subject（何の作品の話か）は30字以内');
  if (!str(n.short) || len(n.short) > 25) err(`short は25字以内の一言（今 ${len(n.short)}字）`);
  if (!str(n.description) || len(n.description) < 60 || len(n.description) > 200) err(`description は60〜200字（今 ${len(n.description)}字）`);
  const isRank = n.tag === RANKING;
  if (isRank !== slug.endsWith('-weekly-anime-ranking')) err(`tag「${RANKING}」の記事だけ、slug の最後を -weekly-anime-ranking にする`);
  if (JSON.stringify(n).includes('TODO')) err('TODO が残っている');
  // 必須の2点：公式PV・公式ツイート（Xの反応は公開の約3時間後から探して足すので、無くてもよい）
  const v = n.video ?? {};
  if (!isRank || n.video) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(v.id ?? '')) err('video.id（公式YouTubeの動画ID 11文字）が無い');
  if (!str(v.title) || !str(v.channel)) err('video.title と video.channel（公式チャンネル名）が必要');
  }
  if (v.date !== undefined && !DATE.test(v.date)) err('video.date は YYYY-MM-DD');
  // 第1話のまとめだけは、公式Xのポストが無くてもよい（放送翌日は検索にまだ出ない。見つかったら感想と一緒に足す）
  if (!isRank && !(n.tag === EP1 && n.officialPost === undefined) && !TWEET.test(n.officialPost ?? '')) err('officialPost（公式Xの発表ポスト https://x.com/<id>/status/<数字>）が無い');
  const xp = n.xPosts ?? [];
  if (!Array.isArray(xp) || xp.length > 6) err(`xPosts（Xの反応）は6件まで（今 ${Array.isArray(xp) ? xp.length : '?'}件）`);
  if (n.publishedAt !== undefined && (!PUBLISHED.test(n.publishedAt) || !(Date.parse(n.publishedAt) <= Date.now() + 3600 * 1000))) err('publishedAt は書いた日時（日本時間）YYYY-MM-DDTHH:MM+09:00。未来は不可');
  const noReactions = !(Array.isArray(xp) && xp.length);
  if (noReactions && n.publishedAt === undefined) err('Xの反応なしで出す記事には publishedAt が必要（あとから反応を探す目印）');
  if (noReactions && /Xの(?:反応|感想)|への反応/.test(JSON.stringify(n))) err('xPosts が無いのに、文章で「Xの反応」に触れている');
  const isEp1 = n.tag === EP1;
  if (isEp1 !== slug.endsWith('-ep1')) err(`tag「${EP1}」の記事だけ、slug の最後を -ep1 にする`);
  if (isEp1 && Array.isArray(xp)) {
    const says = /反応|感想|評判|評価/.test(`${n.title}${n.headline}${n.short}${n.description}`);
    if (xp.length < EP1_MIN && says) err(`感想が${EP1_MIN}件そろうまで、題名・見出し・説明に「反応・感想」と書かない（今 ${xp.length}件）`);
    if (xp.length >= EP1_MIN && !/反応|感想/.test(n.title ?? '')) err('感想がそろったら、題名に「感想」か「反応」を入れる');
    if (xp.length > 0 && xp.length < EP1_MIN) err(`感想は${EP1_MIN}件以上そろってから載せる（今 ${xp.length}件）`);
  }
  for (const u of Array.isArray(xp) ? xp : []) {
    if (!TWEET.test(u)) err(`xPosts のURLの形がおかしい: ${u}`);
    if (postId(u) && postId(u) === postId(n.officialPost)) err('xPosts に公式の発表ポストが入っている');
    const prev = seenPost.get(postId(u));
    if (prev && prev !== slug) err(`xPosts のポストが別の記事（${prev}）でも使われている: ${u}`);
    if (postId(u)) seenPost.set(postId(u), slug);
  }
  // SNSに流すかの点数（NEWS_GUIDE.md 5-5）。2026-12-23 からの記事は必須（第1話まとめ・ランキングは無くてよい）
  if (n.sns !== undefined && !(Array.isArray(n.sns) && n.sns.length === 3 && n.sns.every((x) => [0, 1, 2].includes(x)))) err('sns は [知名度, 話題の大きさ, 意外さ]（各0〜2点）');
  if (n.sns === undefined && !isEp1 && !isRank && (n.publishedAt ?? '') >= '2026-12-23') err('sns（SNSに流すかの点数）が無い（NEWS_GUIDE.md 5-5）');
  // プレスリリース（PR TIMES）の公式画像。無くてもよい
  const imgs = n.images ?? [];
  if (!Array.isArray(imgs) || imgs.length > 2) err('images は2枚まで');
  for (const [i, m] of (Array.isArray(imgs) ? imgs : []).entries()) {
    if (m?.src !== `/images/news/${slug}-${i + 1}.webp`) err(`images[${i}].src は /images/news/${slug}-${i + 1}.webp（scripts/add-news-image.mjs で作る）`);
    else {
      const st = await stat(`public${m.src}`).catch(() => null);
      if (!st) err(`images[${i}] のファイルが無い: public${m.src}`);
      else if (st.size > 300 * 1024) err(`images[${i}] が重い（${Math.round(st.size / 1024)}KB、300KBまで）`);
    }
    if (!(m?.width >= 400) || !(m?.height > 0)) err(`images[${i}] の width・height（横400px以上）が必要`);
    if (!str(m?.alt)) err(`images[${i}].alt（何の画像か）が必要`);
    if (isRank) {
      if (m?.credits && !m.credits.every((c) => str(c.work) && /[©ⓒ]|\([cC]\)/.test(c.credit ?? '') && /^https:\/\/prtimes\.jp\/main\/html\/rd\/p\/[\d.]+\.html$/.test(c.release ?? ''))) err(`images[${i}].credits に、作品名・権利表記（©…）・PR TIMES のURLが必要`);
      if ((m?.credits?.length ?? 0) > 10 || !str(m?.credit)) err(`images[${i}].credit が無い`);
      continue;
    }
    if (!/[©ⓒ]|\([cC]\)/.test(m?.credit ?? '')) err(`images[${i}].credit に、リリースに書かれた権利表記（©…）が必要`);
    if (!str(m?.from)) err(`images[${i}].from（リリースを出した会社名）が必要`);
    if (!/^https:\/\/prtimes\.(?:jp|com)\/main\/html\/rd\/p\/[\d.]+\.html$/.test(m?.release ?? '')) err(`images[${i}].release は PR TIMES のリリースのURL`);
    else if (!(n.sources ?? []).some((s) => s?.url === m.release)) err(`images[${i}].release のURLを sources にも入れる`);
  }
  // 本文
  if (!Array.isArray(n.lead) || n.lead.length < 1 || n.lead.length > 3 || !n.lead.every(str)) err('lead は1〜3段落');
  if (n.facts !== undefined && (!Array.isArray(n.facts) || n.facts.length < 3 || !n.facts.every((r) => Array.isArray(r) && r.length === 2 && r.every(str)))) err('facts は [項目, 中身] を3つ以上');
  if (n.studios !== undefined && (!Array.isArray(n.studios) || !n.studios.length || !n.studios.every(str) || n.studios.some((x) => /まだ|未発表|未定/.test(x)))) err('studios は制作会社名（文字列）の配列。未発表なら入れない');
  const secs = n.sections ?? [];
  if (!Array.isArray(secs) || secs.length < 2 || secs.length > 6) err(`sections は2〜6個（今 ${secs.length}）`);
  for (const [i, s] of (Array.isArray(secs) ? secs : []).entries()) {
    if (!str(s?.h) || len(s.h) > 30) err(`sections[${i}].h は30字以内の見出し`);
    if (!(s?.p?.length || s?.ol?.length)) err(`sections[${i}] に本文（p か ol）が無い`);
    if (s?.cta && (!str(s.cta.name) || !/^\/[^\s]*$/.test(s.cta.href ?? ''))) err(`sections[${i}].cta はサイト内リンク（/ で始まる href）`);
  }
  const body = [...(n.lead ?? []), ...(Array.isArray(secs) ? secs : []).flatMap((s) => [...(s?.p ?? []), ...(s?.ol ?? [])])].join('');
  const minBody = isEp1 ? 200 : 400;
  if (len(body) < minBody) err(`本文（lead＋sections）が短い（今 ${len(body)}字、${minBody}字以上）`);
  if (isRank && n.facts?.length !== 10) err('ランキングの facts は10作品');
  if (isRank && !imgs.length) err('ランキング画像が無い（scripts/weekly-ranking.mjs card）');
  if (!isRank && !(Array.isArray(secs) && secs.some((s) => s?.cta?.href?.startsWith(`/${n.franchise}/`)))) err(`作品ページ（/${n.franchise}/…）へのボタンが本文に無い`);
  const links = n.links ?? [];
  if (!isRank && (!Array.isArray(links) || links.length < 1 || !links.every((l) => str(l?.name) && https(l?.url)))) err('links に公式サイト・公式Xのボタン（name と https の url）が必要');
  if (!DATE.test(n.checkedAt ?? '') || n.checkedAt > todayJst) err('checkedAt は確認した日 YYYY-MM-DD');
  const src = n.sources ?? [];
  if (!Array.isArray(src) || src.length < 2 || src.length > 8 || !src.every((s) => str(s?.name) && https(s?.url))) err('sources は name と https の url を2〜8件');
  if (!isRank && Array.isArray(src) && !src.some((s) => /公式/.test(s?.name ?? ''))) err('sources に公式（名前に「公式」が入るもの）が1件以上必要');

  // 英語版
  if ((isEp1 || isRank) && !enFiles.has(f)) continue;
  if (!enFiles.has(f)) { err(`英語版 news-en/${f} が無い`); continue; }
  const eerr = (m) => errors.push(`news-en/${f}: ${m}`);
  const e = await readJson(`${EN_DIR}/${f}`, eerr);
  if (!e) continue;
  for (const k of Object.keys(e)) if (!EN_KEYS.includes(k)) eerr(`知らない項目: ${k}`);
  if (e.slug !== slug) eerr('slug が日本語版と違う');
  for (const k of ['work', 'tag', 'title', 'headline', 'description']) if (!str(e[k])) eerr(`${k} が無い`);
  if (!Array.isArray(e.lead) || !e.lead.length) eerr('lead が無い');
  if (!Array.isArray(e.sections) || e.sections.length < 2) eerr('sections は2個以上');
  if (Array.isArray(e.linkNames) && e.linkNames.length !== links.length) eerr('linkNames の数が日本語版 links と違う');
  if (Array.isArray(e.sourceNames) && e.sourceNames.length !== src.length) eerr('sourceNames の数が日本語版 sources と違う');
  if (imgs.length && !(Array.isArray(e.imageAlts) && e.imageAlts.length === imgs.length && e.imageAlts.every(str))) eerr('imageAlts（画像の説明・英語）を images と同じ数だけ入れる');
  if (Array.isArray(e.facts) && Array.isArray(n.facts) && e.facts.length < n.facts.length - 1) eerr('facts が日本語版より少なすぎる');
  const { slug: _s, ...rest } = e;
  if (CJK.test(JSON.stringify(rest))) eerr('日本語の文字がある（英語かローマ字にする）');
  if (noReactions && /\breactions?\b/i.test(JSON.stringify(rest))) eerr('xPosts が無いのに、文章で reactions に触れている');
  if (!DATE.test(e.checkedAt ?? '')) eerr('checkedAt は YYYY-MM-DD');
}

if (errors.length) {
  console.log(`NG ${errors.length}件`);
  for (const e of errors) console.log(`- ${e}`);
  process.exit(1);
}
console.log(`OK（自動ニュース ${files.length}本・英語版も確認）`);
