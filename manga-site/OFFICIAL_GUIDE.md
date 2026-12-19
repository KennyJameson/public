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

## 0. 今期・来期のアニメを最優先（2026-12-18 追加）
- 「今期アニメ一覧」（/anime/2027-winter/ など、季節ごとに自動で作られる）と「今日のアニメ・曜日別」（/anime/schedule/）は、この確認結果だけで作られる。
- **来期（次の季節）と今期の作品** を最優先で確認する。特に **配信サービス（availability.json）と毎週の配信（stream）** が空の作品を先に埋める。
- 来期の作品一覧は 映画.com（`https://anime.eiga.com/program/season/2027-winter/` の年・季節を変える）で探せる。official.json に無い続編（第2期・最終章など）もここで見つけて、元の作品の key の `seasons` に足す。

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
  { "label": "第3期", "start": "2026-10-02", "broadcast": "日本テレビ系 毎週金曜23時ほか", "streamStart": "2026年10月3日（土）0時から毎週配信", "free": ["ABEMA", "TVer"],
    "stream": [{ "service": "abema", "day": "金", "time": "23:30", "tag": "最速" }, { "service": "danime", "day": "土", "time": "24:00" }] },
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
- `stream` は **毎週の配信**。公式の「配信情報」に「毎週◯曜◯時〜」と書かれているものだけ。`service` は vod.json のキー（`dmmtv` `unext` `danime` `prime` `lemino` `netflix` `hulu` `abema`）か、それ以外はサービス名。`day` は「月」〜「日」、`time` は「24:00」「25:30」のように深夜は24時以降で書く。公式に「最速」「独占」「先行」とあれば `tag` に書く（書いてなければ付けない）。全部書かなくてよい：**最速・独占の配信を先に**、あとは主なものを最大4つ。曜日・時間が書いていなければ `stream` は書かない（放送の「毎週◯曜◯時」から自動で曜日を出す）。
- `broadcast` は「毎週◯曜◯時」を必ず含める（曜日別スケジュールに使う）。深夜は公式どおり「毎週金曜深夜1時23分」でよい。
- `cast` はメインキャスト最大8人、`staff` は 原作・監督・シリーズ構成・キャラクターデザイン・音楽・アニメーション制作 から公式にあるもの。
- `updates` は **新しく決まったこと・変わったことがあったときだけ** 1行足す（20字前後、自分の言葉で）。例「放送日が決定」「第2弾キャストを追加」「配信サービスが決定」「アニメ化が発表」。確認しただけで変化が無いときは足さず、`checkedAt` だけ今日にする。updates は新着ニュースと「NEW」マークに使われる。
- `checkedAt` は確認した日（日本時間）。

### `manga-site/src/data/availability.json`（配信サービス、同じ key）
```json
"Q116787865": { "checkedAt": "2026-12-17", "services": { "unext": "見放題", "dmmtv": "見放題" }, "others": ["Disney+", "FOD"], "sources": [{ "name": "…公式サイト On Air", "url": "https://..." }], "note": "第3期の配信先です。" }
```
- services のキーは vod.json のもの: `dmmtv` `unext` `danime` `prime` `lemino` `netflix` `hulu` `abema`（ABEMAプレミアム）。値は「見放題」「独占見放題」「レンタル」など公式の区分。それ以外のサービス名は `others`。期間限定の無料配信（ABEMA無料・TVer など）は official.json の `free` に書く。
- 公式に「配信」とだけあり見放題かレンタルかわからないものは、値を **「配信」** にして書く（2026-12-18 変更。何も書かないと「今期アニメ一覧」で配信先が空になるため）。「レンタル」「都度課金」とあるものはそのとおり書く。
- 期ごとに配信先が違うときは、最新の期の配信先を書き、note を「第N期の配信先です。」にする。

## 4. プルリクエストを出してマージ
- ブランチ `auto/official-YYYYMMDD-HHMM` → `main`。タイトル「公式情報を更新（YYYY-MM-DD 7時 or 19時）」。本文に確認した作品と出典を箇条書き。
- JSON は `indent=1`・`ensure_ascii=False`・末尾改行。Python で読み書きして壊さない。
- Cloudflare Pages のチェックが成功したらマージしてよい（ユーザーの常設許可あり）。紹介文の定期実行とコンフリクトしたら、`git merge origin/main` → JSON を main 版に戻してスクリプトで自分の分だけ書き直す → コミット。
- ビルドは毎日3時の自動更新とマージ時に走るので、マージすれば新作のページと予定一覧に反映される。

## 5. 続編の発表状況（sequels.json、2026-12-19 追加）
「◯◯ 3期はいつ？」ページ（/<slug>/next/）は `manga-site/src/data/sequels.json` だけで作られる。毎回の実行で、1〜4 と合わせて **続編の発表があった作品** と **checkedAt が30日より古い作品** を確認する（1回最大5作品）。
- 探し方: 手順1の検索に「第3期 制作決定」「続編 制作決定」「第2クール 放送時期」を含める。続編の発表を見つけたら、その作品を sequels.json に足す・直す。
- キー: 作品の親ページのキー（原作のWikidata ID）か、`/<slug>/anime/` にあるアニメの `#Q数字` のどちらか。
```json
"Q115792176": {
 "next": 3, "label": "3期", "status": "dated", "announcedAt": "2026-03-27", "start": "2027-10", "broadcast": "日本テレビ系",
 "coveredTo": { "volume": 7, "note": "第60話まで" },
 "seasons": [{ "label": "1期", "start": "2023-09-29", "episodes": 28 }, { "label": "2期", "start": "2026-01-16", "episodes": 10 }],
 "checkedAt": "2026-12-19",
 "sources": [{ "name": "TVアニメ「…」公式サイト", "url": "https://..." }]
}
```
- `status`: `unannounced`（次の期は未発表）/ `announced`（制作決定・時期は未発表）/ `dated`（放送時期が決定。`start` に "2027-10" や "2027" のように、わかっている細かさで）。
- 次の期が放送を始めたら、その期を `seasons` に足し、`next` を1つ増やして `status` を `unannounced` に戻す（新しい続編の発表があればそれに合わせる）。
- `coveredTo`（アニメが原作の何巻まで）は、公式・出版社・信頼できるニュースで確かめられたときだけ書く。推測では書かない。
- `seasons` の話数は公式や信頼できるニュースで確かめた数字だけ。わからなければ `episodes` を書かない。
- 出典（`sources`）は公式サイトを先に。発表を伝えたニュース記事を足してよい。

## 6. 制作会社の紹介文（studio-intros.json、2026-12-19 追加）
制作会社ページ（/studio/<名前>/）の「◯◯ってどんな会社？」は `manga-site/src/data/studio-intros.json` で出る。1〜5 が終わって時間が残っていたら、**紹介文がまだ無い制作会社を1回2社まで** 書く。
- 順番: https://anime-net.com/studio/ の上から（人気の制作会社順）。すでに `studios` にあるキーは飛ばす。
- キー: ページのURLの名前（例 `/studio/MAPPA/` → `"MAPPA"`、`/studio/A-1-Pictures/` → `"A-1-Pictures"`。空白はハイフン）。
```json
"MAPPA": {
 "text": "2011年設立のアニメ制作会社。…（2〜3文）",
 "sources": [{ "name": "MAPPA 公式サイト", "url": "https://..." }, { "name": "Wikipedia", "url": "https://ja.wikipedia.org/wiki/..." }],
 "checkedAt": "2026-12-19"
}
```
- 書くこと: 設立年・本社・代表作（2〜3本）・得意な作風（公式や信頼できる記事で言われていること）。読者が「次にこの会社の作品を見てみよう」と思える、やさしい文章で。
- 公式サイトやWikipediaの文章は写さない。事実だけを使ってオリジナルの文章にする。推測や評価の断定（「業界一」など）は書かない。
- 出典は公式サイトを先に。checkedAt は確認した日。

## 7. 公式PV（pv.json、2026-12-19 追加）
アニメページ（/<slug>/anime/）の一番上の「公式PV」と、「見る順番」のサムネイルは `manga-site/src/data/pv.json` だけで作られる。YouTubeの公式埋め込みなので、画像や動画をダウンロード・保存しない。毎回の実行で、1〜5 で確認した作品のPVも探す（**新作・放送予定の作品を優先**、1回最大10作品）。PVの再生数は今期アニメランキング（/anime/ranking/）の点数にも使うので、**今期・来期の作品はPVを必ず探す**（2026-12-19 追加）。
- 使ってよいのは **公式チャンネルの動画だけ**：アニメ公式・制作会社・配給・放送局・配信サービス・出版社（例: TOHO animation チャンネル、アニプレックス、KADOKAWAanime、MBS、ABEMA、集英社）。ファンの転載・MAD・切り抜き・ゲームのPV・海外の無断転載は使わない。公式サイトにPVとして埋め込まれている動画なら確実。
- 探し方: WebSearch（allowed_domains に youtube.com）で「作品名 PV 公式」「作品名 第N期 PV」「作品名 本予告」。公式サイトの「PV」「Movie」ページも見る。
- 確認: WebFetch で `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=動画ID&format=json` を開き、`author_name`（チャンネル名）と `title` を見る。**公式チャンネルでなければ使わない。401や404は埋め込み禁止か削除なので使わない。** youtube.com の動画ページはクラウドから読めないことが多いので、oEmbed を使う。1つずつ順番に開く（同時に開くと制限される）。
- 公開日（`date`）は、WebSearch の結果や公式サイト・公式Xの告知でわかるときだけ書く（日本時間 "2026-12-20"）。わからなければ書かない。
- キーは official.json と同じ **アニメ作品の Q数字**（`/<slug>/anime/` のリンクの `#Q数字`）。Wikidataに無い新作は official.json と同じ `new-英語名`。
```json
"Q98836216": {
 "checkedAt": "2026-12-19",
 "videos": [
  { "id": "ruX3rIj3--w", "title": "第3期「死滅回游 前編」PV第1弾", "channel": "TOHO animation チャンネル", "date": "2025-12-20" },
  { "id": "aybr_9MzKXI", "title": "第2期「懐玉・玉折」PV第1弾", "channel": "TOHO animation チャンネル", "date": "2023-03-25" }
 ]
}
```
- 1作品 **最大3本**。新しい順に：最新の期の本PV → ティザーPV → 前の期のPV。CM・ノンクレジットOP・キャラPVより本PVを優先。
- `title` は「第3期 本PV」「予告」のように **自分の言葉で短く**（作品名は入れない。ページで作品名を前に付ける）。
- 公式PVが見つからなかった作品は `"videos": []` と `checkedAt` だけ書く（「PVなし」と表示され、次の確認は90日後でよい）。
- 新しいPVが出たら（第2弾PV・放送直前PVなど）、古い方を外して入れ替える。

## 8. 主題歌・各話リスト（theme-songs.json / episodes.json、2026-12-19 追加）

アニメタブの「主題歌」「各話リスト」に出る。どちらもキーはWikidataのアニメID（Q123）。**事実だけ**を書き、歌詞・あらすじ・画像は写さない。

### 主題歌（src/data/theme-songs.json）
- 公式サイトの MUSIC／ON AIR ページで、シーズン（クール）ごとの OP・ED（劇場版は「主題歌」）の曲名と歌手を確認する。
- `groups` に `{ "label": "第2期「渋谷事変」（2023年）", "date": "2023-08", "songs": [...] }` を足す。`date` は並べ替え用（放送開始の年月）。
- `songs` は `{ "type": "OP", "title": "曲名", "artist": "歌手", "mv": { "id": "YouTubeの動画ID", "channel": "チャンネル名" } }`。
- MV は **歌手の公式チャンネルのMV > アニメ公式チャンネルのノンクレジット映像** の順で探す。公式でない動画（切り抜き・AMV・歌ってみた）は絶対に使わない。見つからなければ `mv` を書かない（「MV準備中」と出る）。
- `checkedAt` を確認した日に。

### 各話リスト（src/data/episodes.json）
- 公式サイトの「各話あらすじ／STORY」ページで、話数とサブタイトルだけを写す（あらすじ本文は書かない）。
- `seasons` に `{ "label": "第3期 死滅回游 前編", "broadcastNote": "2026年1月〜3月 毎週木曜深夜0時26分（MBS/TBS系）", "episodes": [{ "no": 48, "title": "執行", "date": "2026-01-08" }] }`。
- `date` は公式に放送日がわかる回だけ（深夜枠は公式表記の曜日の日付）。わからなければ書かない。放送中の作品は、次に放送される回に自動で色がつく。
- `source` に確認したページ名とURLを書く。

### キャスト（声優）・次の放送まで
- キャストは Wikidata から毎日自動（scripts/fetch-cast.mjs）。official.json の `cast` を書くとそちらが先に出る。
- 「次の放送まで」は official.json の `seasons[].start`（日付まで）と `broadcast` の「毎週◯曜◯時」から自動で計算する。`broadcast` は最初に主な放送局と「毎週◯曜◯時◯分」を書くこと（例：「MBS/TBS系 毎週木曜深夜0時26分」）。
