# アニメネット（anime-net.com）

海賊版を探している人を、正規版の「無料・お得に読める方法」へ案内するアフィリエイトサイトの試作です。

## 構成
- Astro（静的サイト生成）
- データは `src/data/` の JSON だけで管理（ページはデータから自動生成）

| テンプレート | URL | ファイル |
|---|---|---|
| サイトトップ | `/` | `src/pages/index.astro` |
| 作品トップ | `/works/jujutsu-kaisen/` | `src/pages/works/[slug]/index.astro` |
| 巻ページ（全30巻） | `/works/jujutsu-kaisen/1/` | `src/pages/works/[slug]/[vol].astro` |

## データ
| ファイル | 中身 | 出典 |
|---|---|---|
| `jujutsu-kaisen.json` | 作品情報・解説（解説は下書き＝要監修） | ファミ通、アニメ公式サイト |
| `jujutsu-kaisen.volumes.json` | 全30巻の収録話（第1〜271話） | めちゃコミック 話一覧（2026-12-06確認） |
| `jujutsu-kaisen.offers.json` | ストアごとの無料範囲・価格・期限 | 各ストア公式ページ（2026-12-06確認） |
| `stores.json` | ストアの基本情報 | — |
| `jujutsu-kaisen.anime.json` | アニメの配信状況・漫画との対応（期／編ごと） | Netflix公式X、配信まとめ記事、対応表記事（2026-12-06確認・二次情報あり） |
| `vod.json` | 動画配信サービスの料金・無料体験 | 配信まとめ記事（要公式確認） |

### 無料キャンペーンの期限切れ対策
`offers.json` の `validUntil` を過ぎると、
1. 次のビルドで自動的に「無料」表示が消える
2. ビルドし直さなくても、閲覧時に JavaScript で表示を切り替える

### 未確認のストア（ボット対策で自動確認できず）
コミックシーモア／Kindle／LINEマンガ／DMMブックス／ジャンプBOOKストア／ゼブラック

## アニメ配信（優先表示）
- 作品トップの最上部に「どこで見れる？」比較表と「漫画の何巻がアニメの何話？」表
- 巻ページに「この巻はアニメだと何話？」＋見放題サービスのボタン。未アニメ化の巻は漫画へ誘導
- 1話ごとの細かい対応は1巻のみ（`volumeEpisodes`）。ほかの巻は期・編の単位
- 作品トップに「動画配信サービスの最新キャンペーン」（`vod.json` の `campaigns`。`validUntil` を過ぎると自動で非表示）
- Netflix は公式アフィリエイトを確認できていない（掲載はするが報酬は出ない可能性）

## ルール
- 海賊版サイトの名前・URL・アクセス方法は載せない
- 本編のコマ画像は載せない（表紙は Amazon / 楽天 の API 画像に差し替え予定）
- 解説がない巻ページは `noindex`
- 全ページに PR 表記

## 開発
```
npm install
npm run dev      # http://localhost:4321
npm run build    # dist/ に出力
```

## 作品データの自動更新（Cloudflare Pages）

ビルドのたびに Wikidata・楽天ブックスから最新データを取ってから、サイトを作り直します。

1. Pages の「ビルド設定」
   - ルートディレクトリ: `manga-site`
   - ビルドコマンド: `npm run build:cf`
   - 出力ディレクトリ: `dist`
2. Pages の「環境変数」に `RAKUTEN_APP_ID`・`RAKUTEN_ACCESS_KEY`（任意で `RAKUTEN_AFFILIATE_ID`）を登録（暗号化）
3. Pages の「デプロイフック」を作成し、URLを控える
4. Workers を1つ作り、`cloudflare/daily-rebuild-worker.js` を貼り付け、シークレット `DEPLOY_HOOK_URL` に3のURLを登録、Cron `0 18 * * *`（日本時間 3:00）を追加
   - 朝3時の更新が出ない時は、まずこの Worker の「設定 > トリガーイベント」に Cron が残っているかを見る（2026-12-23 に消えていて、3時のビルドが走らなかった）

5. 今期アニメランキング（/anime/ranking/）用の環境変数（どれも任意。無い数字は外して、ある数字だけで100点にする）
   - `YOUTUBE_API_KEY`：Google Cloud で YouTube Data API v3 を有効にして作ったAPIキー（無料枠 1日1万ユニット。1日数ユニットしか使わない）
   - `GA4_SA_KEY`：サービスアカウントのJSONキー（中身をそのまま）。GA4の「閲覧者」とSearch Consoleの「ユーザー（制限付き）」にこのアカウントのメールを追加
   - `GA4_PROPERTY_ID`：GA4のプロパティID（数字）／`SC_SITE_URL`：Search Consoleのプロパティ（既定 `sc-domain:anime-net.com`）

6. お問い合わせフォーム（/contact/、`functions/api/contact.js`）。無料：Cloudflare Email Service は無料プランだと「確認済みの宛先」にだけ送れる（自分宛てなのでOK）。Turnstile も無料
   - Email Service（メール送信）に `anime-net.com` を登録（DNSレコードは自動追加）し、宛先 `animenet.japan@gmail.com` を確認済みにする
   - Turnstile のウィジェットを作成（ホスト名 `anime-net.com`・`anime-net.pages.dev`）
   - Pages の環境変数：`PUBLIC_TURNSTILE_SITE_KEY`（サイトキー）、シークレット `TURNSTILE_SECRET`・`CF_ACCOUNT_ID`・`CF_EMAIL_TOKEN`（メール送信の権限を付けたAPIトークン）。任意で `CONTACT_TO`・`CONTACT_FROM`
   - 未設定のあいだは送信すると「準備中」と表示される

配信状況の確認待ちリストは手元で `npm run fetch && npm run queue` を実行すると `review-queue.csv` に出ます。
公式ページで確認した作品は `src/data/availability.json` に追記してください。

## 作品データの点検

ビルドの最後に `scripts/check-data.mjs` が、作品の取り違え・放送日や期の矛盾・配信先の食い違いを探して `/data/data-check.json` に書き出します（外部接続なし、見つけてもビルドは止めない）。毎朝の定期実行がこれを読み、公式サイトで確かめて直します。手順は `DATA_CHECK_GUIDE.md`。
