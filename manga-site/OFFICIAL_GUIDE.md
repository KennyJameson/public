# 新作アニメの公式情報を更新する手順（毎日7時・19時の定期実行用）

anime-net.com（アニメネット）の作品ページと「放送・公開予定のアニメ」（/anime/upcoming/）に、
**アニメ公式サイトで確認した事実**（放送日・放送局・配信開始・配信サービス・キャスト・スタッフ）を載せる。
いちばん大事なのは **これから放送されるアニメ** と **今期放送中のアニメ**。1回の実行で **最大20作品**。

## 守ること
- 公式の文章・あらすじ・画像は写さない。日付・局名・サービス名・人名などの **事実だけ** を書く。
- 事実は **公式サイト・公式X・制作会社や出版社の発表（PR TIMES 含む）** で確かめる。ニュースサイト（アニメ!アニメ!、コミックナタリー、アニメイトタイムズ、ファミ通、映画.com など）は「発表を見つける」ために使い、公式で確かめられないときだけ出典にしてよい（配信サービスはニュースだけで書かない）。
- わからないことは書かない。日付が「2027年1月」までしか発表されていなければ `"2027-01"`、年だけなら `"2027"`。
- 海賊版サイトは開かない・名前を書かない。
- 料金・無料キャンペーンは書かない（vod.json で別に管理している）。

## 1. 新しい発表を探す（WebSearch、5回まで）
- 例: 「アニメ化決定」「TVアニメ 放送日 決定」「放送開始日 解禁」「アニメ 第2期 決定」「アニメ キャスト 解禁」「アニメ 配信 決定」。前回の実行から後に出た発表を優先する。
- 見つかった作品の key を調べる:
  1. `manga-site/src/data/official.json` にあれば、その key。
  2. WebFetch で `https://anime-net.com/data/official-queue.txt` を読み、題名が合えばその key（1列目）。
  3. WebFetch で `https://anime-net.com/search-index.json` から題名で探し、URL（/<slug>/）がわかったら `https://anime-net.com/<slug>/anime/` を開いて、その作品のリンクの `#Q数字` を key にする（「物理1行目」「hrefそのまま」と頼むと正確）。
  4. どこにも無い新作は **`new-英語名`**（小文字・ハイフン、例 `new-kaiju-no-8-season-3`）を key にして、`title`（日本語の正式な題名）・`en`（英語名、URLになる）・`type`（TVアニメ / アニメ映画 / OVA / Webアニメ）を書く。原作がサイトにある作品なら `basedOn: [{ "id": "原作のQ数字", "title": "原作名" }]` を書くと、その作品のページにまとまる（Q数字がわからなければ書かない）。
  - 続編（第2期など）は、サイトにある元の作品の key の `seasons` に期を足すのが基本。Wikidataに続編が別作品として載っている（作業リストにある）ときだけ、その key を使う。

## 2. 作業リストの作品を確認する
- `https://anime-net.com/data/official-queue.txt` を WebFetch で読む（タブ区切り: `key slug title type start officialSite checkedAt`）。上ほど確認が必要（未確認→確認が古い順）。
- 1と合わせて最大20作品。今日すでに確認した作品（checkedAt が今日）は飛ばす。
- 公式サイトは officialSite 列、無ければ WebSearch で「作品名 アニメ 公式サイト」。On Air / 放送情報 / Staff・Cast のページを WebFetch で読む（「ページに書かれている通りに列挙して、推測しないで」と頼む）。

## 3. ファイルに書く
### `manga-site/src/data/official.json`（`works` に key ごと）
```json
"Q116787865": {
 "officialSite": "https://...",
 "seasons": [
  { "label": "第3期", "start": "2026-10-02", "broadcast": "日本テレビ系 毎週金曜23時ほか", "streamStart": "2026年10月3日（土）0時から毎週配信", "free": ["ABEMA", "TVer"] },
  { "label": "第3期 第2クール", "start": "2027-04" }
 ],
 "cast": [{ "role": "猫猫", "name": "悠木碧" }],
 "staff": [{ "role": "原作", "name": "…" }, { "role": "監督", "name": "…" }, { "role": "アニメーション制作", "name": "…" }],
 "updates": [{ "date": "2026-12-17", "text": "第3期の放送日が決定" }],
 "checkedAt": "2026-12-17",
 "sources": [{ "name": "アニメ「…」公式サイト On Air", "url": "https://..." }]
}
```
- `seasons` は放送順。終わった期は消さない（放送が終わったら `end` に最終回の日付を書いてよい）。`label` は1期だけの作品なら省略。
- `cast` はメインキャスト最大8人、`staff` は 原作・監督・シリーズ構成・キャラクターデザイン・音楽・アニメーション制作 から公式にあるもの。
- `updates` は **新しく決まったこと・変わったことがあったときだけ** 1行足す（20字前後、自分の言葉で）。例「放送日が決定」「第2弾キャストを追加」「配信サービスが決定」「アニメ化が発表」。確認しただけで変化が無いときは足さず、`checkedAt` だけ今日にする。updates は新着ニュースと「NEW」マークに使われる。
- `checkedAt` は確認した日（日本時間）。

### `manga-site/src/data/availability.json`（配信サービス、同じ key）
```json
"Q116787865": { "checkedAt": "2026-12-17", "services": { "unext": "見放題", "dmmtv": "見放題" }, "others": ["Disney+", "FOD"], "sources": [{ "name": "…公式サイト On Air", "url": "https://..." }], "note": "第3期の配信先です。" }
```
- services のキーは vod.json のもの: `dmmtv` `unext` `danime` `prime` `lemino` `netflix` `hulu` `abema`（ABEMAプレミアム）。値は「見放題」「独占見放題」「レンタル」など公式の区分。それ以外のサービス名は `others`。期間限定の無料配信（ABEMA無料・TVer など）は official.json の `free` に書く。
- 公式に「配信」とだけあり見放題かレンタルかわからないものは書かない。
- 期ごとに配信先が違うときは、最新の期の配信先を書き、note を「第N期の配信先です。」にする。

## 4. プルリクエストを出してマージ
- ブランチ `auto/official-YYYYMMDD-HHMM` → `main`。タイトル「公式情報を更新（YYYY-MM-DD 7時 or 19時）」。本文に確認した作品と出典を箇条書き。
- JSON は `indent=1`・`ensure_ascii=False`・末尾改行。Python で読み書きして壊さない。
- Cloudflare Pages のチェックが成功したらマージしてよい（ユーザーの常設許可あり）。紹介文の定期実行とコンフリクトしたら、`git merge origin/main` → JSON を main 版に戻してスクリプトで自分の分だけ書き直す → コミット。
- ビルドは毎日3時の自動更新とマージ時に走るので、マージすれば新作のページと予定一覧に反映される。
