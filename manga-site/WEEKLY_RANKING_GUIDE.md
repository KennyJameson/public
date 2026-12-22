# 今週のランキング（毎週日曜）

毎週日曜の夕方に、アニメランキングTOP10の記事と画像を作って公開する。2026-12-22 ユーザー決定「確認なしで、今後ずっと自動公開」（記事とBluesky。公式画像の切り抜きも含む）。同日、X・インスタへの投稿も「今後ずっと確認なし」で承認。TikTok・YouTube は含まない。

- 順位は `/anime/ranking/` の総合順位そのもの（その日の朝のビルドの値）。**自分で並べ替えない・点数を変えない。**
- 12・3・6・9月は次の季節の「期待度ランキング」、それ以外は放送中の「今週のランキング」に自動で変わる。
- 先週比（▲▼→NEW）は、前の回のTOP10（`src/data/weekly-ranking/`）と比べる。季節が変わった回は矢印なし。
- 有料のもの（Claude API・画像や動画の生成・X API）は使わない。

## 手順

1. main の最新からブランチ `weekly-ranking-YYYYMMDD` を作り、`cd manga-site && npm ci`。今日の記事がもうあれば何もせず終わる。
2. `NODE_USE_ENV_PROXY=1 node scripts/weekly-ranking.mjs draft`
   - https://anime-net.com/data/ranking-top.json を読み、順位の記録と記事の下書きを作る。先週からの動きと、公式画像がまだ無い作品（★）が出る。
   - 「データが古い」「読めない」と出たら、記事は出さずに報告して終わる。
3. ★の作品の公式画像を足す（下の「公式画像」）。見つからなければ画像なしのままでよい（オレンジの枠になる）。
4. `src/data/weekly-ranking/<日付>.json` の `points` に、画像の「ランキングから見えること」を3つ書く（1つ26字くらいまで）。
5. `src/data/news/<日付>-weekly-anime-ranking.json` の TODO を書く（下の「記事の書き方」）。
6. `NODE_USE_ENV_PROXY=1 node scripts/weekly-ranking.mjs card` で画像を作り、出てきた jpg を **Read で開いて目で確かめる**：文字のはみ出し、作品と絵の取り違え、顔が切れていないか、©の抜け。直したら card をもう一度動かす。
7. `node scripts/check-news.mjs` と `npx astro build` を通す。通らないときはマージせず、原因を報告する。
8. 変えてよいのは `src/data/weekly-ranking/`・`src/data/news/`（今日の記事だけ）・`src/data/ranking-images.json`・`scripts/ranking-card/cut/`・`public/images/news/`（今日の画像だけ）。サイトのコードは変えない。`src/data/catalog/` と `public/data/` はコミットしない。
9. コミットの先頭に `[Skip CI]` を付けて push → main へのPR（アサインだけ）→ squash マージ。**マージの題名は「今週のランキング（YYYY-MM-DD）」、本文も明示して、どちらにも `[Skip CI]` を付けない**（本番ビルドが1回だけ走る）。
10. 公開を確かめる：`https://anime-net.com/news/<slug>/` が200になるまで、30〜50分かかることがある。21:19 の自動投稿が新着ニュースとして Bluesky に出す（Threads もつながっていれば同じ）。Bluesky・Threads には自分で投稿しない。

## 記事の書き方

- title（20〜70字）：「2027冬アニメ期待度ランキングTOP10！（いちばんの動き）」。放送中は「今週のアニメランキングTOP10【2027冬・1月10日】（いちばんの動き）」。毎週同じ題名にしない。
- short（25字以内）・description（60〜200字、何のランキングか・1位・いつ時点か）。
- lead（1〜2段落）：1位と、先週からのいちばん大きな動き。動画は1位の公式PV（下書きに入っている。無い場合は `video` を消したまま）。
- sections：最初の TODO を2〜3個の見出しに分けて書く。例「いちばん上がった作品」「新しくTOP10に入った作品」「新作だけで見ると」。それぞれ作品ページへのボタン（cta）を付ける。最後の「点数は公開データから自動で計算」は変えない。
- 本文は全部で400字以上。書いてよいのは、draft が出した数字、サイトのデータ（official.json など）で確かめた放送日・配信先、公式サイトの事実だけ。
- **順位が動いた理由を決めつけない**。「PVが公開された週に上がりました」のように、確かめた事実を並べるだけにする。draft の「Wikipedia」「Annict」の伸びは理由の手がかりに使える。
- NEW は「前の回のTOP10にいなかった」という意味。「初登場」とは書かない（前に入っていたことがあるかもしれない）。
- 動きが無い週は、無理に盛り上げず「TOP3は先週と同じ」と書き、11位から下や新作の順位を紹介する。
- ネタバレ・作品の悪口・「覇権」などの決めつけ・料金や無料キャンペーンは書かない。

## 公式画像（PR TIMES だけ。NEWS_GUIDE.md 5-3 の例外）

1. WebSearch（allowed_domains: prtimes.jp）で「作品名 TVアニメ キービジュアル」を探し、リリースを WebFetch で読む。聞くこと：画像のURL全部・何の画像か・権利表記の全文・使用条件。prtimes.com に転送されたら、そのURLで読み直す。
2. 選ぶのはアニメのキービジュアルやキャラクターの絵。**使わない**：声優などの人物写真、漫画の表紙・コマ、商品写真、使用条件に合わないもの、©が分からないもの、別の作品のもの。
3. 画像を縮小版（URLの最後を `?width=700&format=jpeg`）で保存して Read で見て、キャラクターの顔が大きく入る位置を決める。
4. `NODE_USE_ENV_PROXY=1 node scripts/add-ranking-image.mjs <作品ID> <画像URL> <左,上,幅> --credit "©…" --release <リリースのURL> --work "作品名" --name "画像の中の|作品名"`
   - 位置は0〜1の割合。`--name` の `|` は改行。`--release` は prtimes.jp の形で書く。
5. 一度足した画像は次の週からも使う。新しいキービジュアルが出ていたら入れ替えてよい。
6. 権利元や PR TIMES から連絡が来たら、`ranking-images.json` の credit・release と切り抜き画像を消し、記事の画像も作り直す（ユーザーに報告）。

## X・インスタの予約（Buffer コネクタ、日曜21:19）

記事のマージが済んだら予約する。**記事を出せなかった週は、X・インスタにも出さない。**

1. ToolSearch で Buffer の `list_posts`・`upload_asset`・`create_post` を読み込む。無いときは予約せず、画像と文章を報告に付けて「今回は手で投稿をお願いします」と伝える。
2. `list_posts` で、X・インスタの今日21:19前後に予約や投稿済みがないか見る。ランキングがもうあれば作らない（二重投稿しない）。別の投稿が入っていたら、消さずに報告する。予約は1つのSNSで10件まで。
3. `upload_asset` に `file`（SNS用 jpg の名前と、`stat -c%s` で出した正確なサイズ）を渡し、返ってきたURLへ `curl -X PUT` で送る。
4. `create_post` で1つずつ予約する。組織 `6b2a78d1e37293f8114b2b50`、X `6b2a79a801be4a856cb17076`（@animenetcom）、インスタ `6b2a7a5b01be4a856cb17a14`（animenetcomofficial）。`schedulingType: automatic`、`mode: customScheduled`、`dueAt: YYYY-MM-DDT21:19:00+09:00`。インスタは `metadata.instagram` に `type: post` と `shouldShareToFeed: true`。画像に AIキャラ「みお」がいるので、AI生成の表示を付ける項目があれば付ける。
5. 21:19 を過ぎていたら、今日の22:19までで5分以上先の時刻にする。それも過ぎていたら予約しない。
6. `list_posts` で、2つとも画像つきで入ったことを確かめる。エラーのときは同じ予約をくり返さず、まず入っていないか確かめる。

文章：
- X：1位と、いちばん大きな動きを1〜2行。リンクは `https://anime-net.com/anime/ranking/`（記事の公開待ちでも必ず開ける）。ハッシュタグは2つまで。全角140字の制限（リンクは半角23字ぶん）に収める。
- インスタ：TOP3と動きを数行。URLは押せないので「プロフィールのリンクから」と書く。ハッシュタグは5つまで。最後に「画像：PR TIMES掲載の各社プレスリリースより／©は画像内に表示」と書く。
- 書いてよい事実は記事と同じ。YouTube用の文章を頼まれても「毎週、アニメランキング発表中」とは書かない。

## 報告（日本語で短く）

1位・いちばん上がった作品・新しく入った作品、記事のURL、画像を足した作品と見つからなかった作品、PRのURL、X・インスタの予約（時刻と文章。できなかったときは理由）。SNS用の画像（`/tmp/weekly-ranking/…jpg`）は、プロジェクトの共有フォルダ `x-post/weekly-ranking/` に置いて報告に添付する。
