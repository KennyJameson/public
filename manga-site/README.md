# 正規版マンガナビ（仮）— 試作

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

### 無料キャンペーンの期限切れ対策
`offers.json` の `validUntil` を過ぎると、
1. 次のビルドで自動的に「無料」表示が消える
2. ビルドし直さなくても、閲覧時に JavaScript で表示を切り替える

### 未確認のストア（ボット対策で自動確認できず）
コミックシーモア／Kindle／LINEマンガ／DMMブックス／ジャンプBOOKストア／ゼブラック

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
