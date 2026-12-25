# 英語版（/en/）の英文を書く手順（定期実行用）

> 2026-12-20 作成。ユーザー指示:「記事の翻訳は来週の木曜から」「日本にしかない情報もいれたい」「作者の話とかは日本にしかないものも多い」「作者のコメントとかも」。
> 2026-12-24・25 の朝4:17に2本ずつ（担当E1・E2）で全作品を書き、その後は毎週木曜の1本（担当E3）が米国配信の再確認と新しく入った作品を担当する。

> 2026-12-22 ユーザー指示「英語もよろしく」: **次に始まる季節のアニメ（いまは2027冬）を最優先**。公式で放送日を確認した作品は自動で英語ページと作業リストの先頭に入る。毎日の1本（担当E4）が書き、季節の作品が終わったら人気順の残りに進む。

anime-net.com/en/<slug>/ の英語ページに、**英語で新しく書いた紹介文**と**米国で見られる配信先（公式確認済み）**を足す。
英文と米国配信の確認がそろった作品から、検索エンジンに載る（index）。

## 1. 作業する作品を選ぶ
> 2026-12-25 似たページを増やさないため、`write` は優先する季節の作品だけが作業リストに出る（ケニーさん決定）。`write` が無い日は書かずに終わる。`recheck` は今までどおり。設定は `src/data/index-freeze.json`。
1. WebFetch で `https://anime-net.com/data/en-queue.txt` を読む（「本文をそのまま返して」と頼む）。
   - タブ区切り: `rank key slug en ja todo start us`。先頭は優先する季節の作品（始まる日の順）、その後は人気順。
   - `todo`: `write`＝英文がまだ、`recheck`＝米国配信の再確認の時期（季節の作品は3日・14日、ほかは30日）。
   - `start`: 日本での開始日（公式確認済み）。ページの「When does it start?」とタイトルに自動で出るので、英文ファイルに日付の項目は要らない。
   - `us`: `announced`＝配信サービスの公式発表あり（`src/data/en-lineup.json`）、`us`・`none`＝確認済み、`unknown`＝まだ分からない。
2. 定期実行の指示にある範囲（例「write の1〜27件目」）を選ぶ。
3. 最新の main で `manga-site/src/data/en/<key>.json` がもうある作品は飛ばす（write の場合）。

## 2. 調べる
### 日本の情報（From Japan 用）
- まず手元のデータを読む: `src/data/intros/<key>.json`（日本語の紹介文と出典）、`https://anime-net.com/<slug>/anime/`（放送日・配信・スタッフ・受賞・ランキング順位）。
- 日本語で検索して確かめる（WebSearch、4〜8回が目安）: アニメ公式サイト、コミックナタリー・アニメイトタイムズ・オリコン・MANTANWEB などのニュース、出版社のページ。
- **作り手の話・コメント**を探す: 原作者・監督・キャラデザ・作曲家などの**日本語インタビュー**、アニメ化決定やシーズン開始時の**公式コメント**、単行本の**あとがき**や巻末コメントを紹介した記事、イベントでの発言の記事。
  検索例:「作品名 原作者 インタビュー」「作品名 監督 インタビュー」「作品名 アニメ化 コメント 作者」「作品名 あとがき」。
- **日本のXの反応**: WebSearch（`allowed_domains: ["x.com"]`）で「作品名 アニメ 感想」を2回まで。個々のポストは引用・埋め込みしない。どんな点がほめられているかを英語で1〜2文に要約するだけ。
- 海賊版サイト・違法アップロードは開かない、名前も書かない。噂・まとめサイト・個人ブログは出典にしない。

### 米国の配信（us）
- **配信サービス自身の作品ページだけ**で確認する（crunchyroll.com/series/…、netflix.com/title/…、hulu.com/series/…、disneyplus.com、primevideo.com / amazon.com の作品ページ、hidive.com など）。または配信サービスの公式ニュース・公式Xで「米国で配信」と明記されたもの。
- 第三者のまとめ（JustWatch・ニュース・Wikipedia）だけで書かない。見つけるきっかけには使ってよいが、必ず公式ページで確かめる。
- 米国で見られることが確認できたら `us` に書く（`checkedAt` は確認した日）。主要サービス（Crunchyroll・Netflix・Hulu・Disney+・Prime Video・HIDIVE）を見て**どこにも無い**と確認できたら `usNoneCheckedAt` に日付。どちらとも言えないときは両方書かない（ページは noindex のまま）。
- 料金・無料体験・キャンペーンは書かない。

#### これから始まる作品（季節の作品）の米国配信
- `src/data/en-lineup.json` に、配信サービスが発表した季節のラインナップ（サービス名・米国での開始日・公式の英語名）をまとめてある。ここにある作品（`us` 列が `announced`）は、放送が始まるまで **`us` も `usNoneCheckedAt` も書かない**。ページに「Coming to Crunchyroll on …」と自動で出て、英文がそろえば index になる。
- 載っていない作品（`unknown`）は、Netflix・Hulu・Disney+・Prime Video・HIDIVE・Crunchyroll の公式ページか公式ニュースを探す（Crunchyrollのニュース本文は WebFetch で読めないことが多い。WebSearch の `allowed_domains: ["crunchyroll.com"]` で題名を見る）。作品ページがまだ無くても、サービスの公式発表（米国を含む）で確認できたら en-lineup.json に足す。どこにも発表が無ければ `usNoneCheckedAt`（ページには「No US streaming service announced yet」と出る）。
- 新しい季節の発表（毎年3・6・9・12月の中旬）が出たら、`lineups` にその季節（`2027-spring` など）を1つ足す。発表文を2つ以上の媒体で照合し、`url` はサービスの公式発表、`sources` は読んだ記事。**米国が対象と書かれたものだけ**。
- 放送が始まって `recheck` に出たら、サービスの作品ページを確認して `us` に書く（以後は `us` が優先される）。

## 3. 英文を書く
読む人は **アメリカの英語圏アニメファン**。その作品が好きな人、どこかで見て気になった人が「ここに来れば全部わかる」と思える中身にする。

### 形（4〜6パート）
- 1つ目は必ず `Story`。**`From Japan` は必須**。残りは下の候補から合うものを選ぶ。
- 各パートに `heading`（8〜60文字、本文の要点を抜いた英語。作品名は入れない。"Everything you need to know" などの決まり文句は使わない）。
- 本文: 1パート **60〜200語**（From Japan は **120〜320語**）、全体で **400〜1,100語**。短い段落（改行 `\n` で段落を分けてよい）。

| kind | 書くこと |
|---|---|
| Story（必須・1番目） | 物語の入口。ネタバレなし |
| From Japan（必須） | 下の「日本にしかない情報」 |
| The creators | 原作者・制作会社・監督など。制作会社の代表作も一言 |
| The look | 作画・映像の評判（具体的な回・場面） |
| Awards | 賞の名前・年・部門 |
| History | 連載開始→アニメ化→続編・映画の流れ |
| Why it blew up | 何で火がついたか、数字 |
| Characters & cast | 主要キャラと日本の声優（英語吹替がわかれば併記） |
| Music | OP/ED・劇伴 |
| Anime vs. manga | アニメ化で変わった部分（ネタバレなし） |
| The world | 世界観・設定の面白さ |
| Who it’s for | 刺さる人のタイプ（最後に置くことが多い） |

### From Japan（日本にしかない情報）— 下から**3つ以上**、確かめられたものだけ
1. **作り手の話・コメント**（できるだけ入れる）: インタビュー・公式コメント・あとがきで語られた、作品が生まれたきっかけ、こだわり、苦労、キャラへの思いなど。**自分の英語で要約**し、誰がいつどこで話したかを書く（例: "In a 2021 interview with Comic Natalie, director …"）。そのまま訳した長い文は載せない。直接の引用は1作品1か所、15語以内、発言者と媒体を明記。
2. 日本での放送: 初回放送日・テレビ局・放送枠（例: "aired Fridays at 11:56 p.m. on MBS/TBS"）
3. 日本での人気: アニメネットの今期ランキング順位（`https://anime-net.com/anime/ranking/`、順位と時点を書く）、日本の興行収入・発行部数・売上
4. 日本のファンの反応: Xでどこが話題になっているかの要約（個人名・アカウント名は書かない）
5. 日本の賞・イベント・コラボ（日本限定のカフェ・展示・聖地など）
6. 日本語版の紹介文（`src/data/intros/<key>.json`）にある事実で、英語圏で知られていないもの

### 書き方のルール
- **翻訳ではなく英語で新しく書く**。日本語の紹介文・公式あらすじ・Wikipedia（英語版も）を写さない、言い換えだけにしない。
- 人名はローマ字・英語圏の順（Gege Akutami）。**読みは推測しない**：英語の記事（Anime News Network・公式英語サイトなど）で綴りを確かめる（WebFetch の要約は漢字の読みをよく間違える）。確かめられない人名は書かない。作品名・キャラ名は公式の英語表記があればそれを使う。日本語の文字（かな・漢字）は本文に入れない。
- **ネタバレ禁止**（重要人物の死、黒幕、結末）。
- 数字・賞・日付・発言は **調べた出典で確かめたものだけ**。推測で埋めない。「in Japan」「Japanese fans」のように日本の情報だとわかる書き方にする。
- 本文に料金・無料体験は書かない。どこで見られるかの案内は `us` に書く（「Netflixで世界配信」のような事実としての言及はよい）。ほかの作品をけなさない。

## 4. ファイルに書く（1作品1ファイル）
`manga-site/src/data/en/<key>.json`（key は en-queue の2列目。`new-` で始まるキーもそのまま使う）。Pythonで書く（indent=1・ensure_ascii=False・末尾改行）。
```json
{
 "title": "Jujutsu Kaisen",
 "sections": [
  { "kind": "Story", "heading": "A boy swallows a cursed finger", "text": "..." },
  { "kind": "From Japan", "heading": "What the creators said in Japan", "text": "..." }
 ],
 "us": [{ "service": "Crunchyroll", "url": "https://www.crunchyroll.com/series/...", "checkedAt": "2026-12-24", "source": "https://..." }],
 "sources": [{ "name": "Comic Natalie interview (Japanese)", "url": "https://natalie.mu/..." }],
 "updatedAt": "2026-12-24"
}
```
- `title` は公式の英語名（en-queue の en と同じなら省略可）。`us` か `usNoneCheckedAt` はどちらか一方。
- `sources` は2〜8件。From Japan で使った日本語の出典（インタビュー記事など）を必ず入れ、名前に "(Japanese)" を付ける。
- 書き終わったら `cd manga-site && node scripts/check-en.mjs` を実行し、OK になるまで直す。NG のまま push しない。

### recheck（米国配信の再確認）
- `todo` が `recheck` の作品は、`us` の各サービスの作品ページをもう一度開き、まだ配信していれば `checkedAt` を今日に、無くなっていれば消す。新しく増えたサービスがあれば足す。`usNoneCheckedAt` の作品は主要サービスをもう一度見る。
- 本文は直さなくてよい（明らかに古い事実＝新シーズン決定など があれば直す）。`updatedAt` も今日に。

## 5. main に入れる（ビルドを使わない）
Cloudflare Pages の無料枠（月500ビルド）を守るため、ビルドは走らせない。公開は毎朝3時の自動ビルドでまとめて（反映は翌朝）。
1. ブランチ `auto/en-YYYYMMDD-HHMM-<担当>` を作り、コミットメッセージの**先頭に必ず `[Skip CI]`**（例: `[Skip CI] 英語版の英文を27作品追加（2026-12-24・担当E1）`）。push 前に `git log -1 --format=%s` で確認。
2. push して main へのプルリクエストを作る（本文に作品名・slug・米国配信の結果の一覧）。アサインはユーザー本人（KennyJameson）。
3. `check-en.mjs` が OK なら、すぐにマージ: `gh api -X PUT repos/KennyJameson/public/pulls/<番号>/merge -f merge_method=squash -f commit_title="[Skip CI] 英語版の英文を27作品追加（YYYY-MM-DD・担当E1） (#<番号>)"`。**commit_title の先頭の `[Skip CI]` を必ず付ける**。
4. コンフリクトが起きたら `git merge origin/main` → `check-en.mjs` → push。

## 6. 報告
書いた作品数・作品名、米国配信が確認できた数（us / none / 未確認）、作り手の話が入った数、飛ばした作品と理由、プルリクエストのURL・マージしたかを短くまとめる。
