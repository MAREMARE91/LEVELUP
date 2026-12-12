# 二つ名（称号）生成システム

ステータスの振り方とレベルから、5レベルごとに二つ名を決めるしくみです。
アプリ本体（`../index.html`）には v0.9.0 から `dist/titles_embed.js` を埋め込んで使っています。

## ファイル

| ファイル | 中身 |
|---|---|
| `src/types.ts` | 型定義（StatKey・BuildKey・TitleSegment・TitlePart・GeneratedTitle など） |
| `src/generator.ts` | 生成エンジン。同じ入力なら必ず同じ結果（乱数・時刻は使わない） |
| `data/secret_titles.json` | 隠し称号5種 |
| `data/parts_tier_1_5.json` | Tier1〜5 の称号パーツ 420個（Prefix 20 + Core 64）× 5 |
| `data/parts_tier_6_10.json` | Tier6〜10 の称号パーツ 420個 |
| `data/title_parts.json` | 上の2つを検証してまとめた840個（自動で作られる） |
| `scripts/validate_and_merge.ts` | 検証と統合 |
| `scripts/simulate.ts` | シミュレーションテスト。結果は `simulation_result.txt` |
| `scripts/build_embed.ts` | アプリに埋め込む `dist/titles_embed.js` を作る（エンジン＋840パーツ＋隠し称号） |

## 動かし方（Node 22.6 以上）

```
node titles/scripts/validate_and_merge.ts
node titles/scripts/simulate.ts
node titles/scripts/build_embed.ts
```

## 決め方

- 称号は Lv5 から 5レベルごと。Tier は 100レベルごと（Lv5〜95 が Tier1、Lv900〜1000 が Tier10）。
- 評価の順番は **隠し称号 → Core → Prefix**。称号 = Prefix + Core。
- Core（ビルド）: total・top1〜3・min から
  - BALANCED: (top1−min)/total < 0.10。index は 0.025 刻み（0 が一番均等）
  - HYBRID: (top1−top2)/total < 0.15 かつ (top2−top3)/total ≥ 0.10。index は 0.0375 刻み
  - SINGLE: それ以外。(top1−top2)/total が <0.15 → 0、<0.30 → 1、<0.50 → 2、それ以上 → 3
- Prefix: 直近5レベルで一番伸びたステータス（同じなら累積が高い方）。集中度 1.00 → 0、≥0.80 → 1、≥0.60 → 2、それ以外 → 3。直近の伸びが無いときは、これまでに振ったポイントで代わりに決める。
- fullRubyText: ルビを「・」でつないで `称号（ルビ）`。ルビが無ければ称号だけ。

## 隠し称号（優先順）

1. 千年の刻を制せし原初の天帝（ミレニアム・デウス）: Lv1000
2. 完全なる均衡（パーフェクト・バランス）: Lv100以上の節目で5つが同じ値
3. 一点突破の極致（ワン・アンド・オンリー）: Lv100以上で1つだけ上げ、残り4つが初期値
4. 死線に舞う硝子の覇王（グラス・オーバーロード）: Lv300以上、STR+AGI が振ったポイントの80%以上、VIT が初期値
5. 争いを超越せし聖者（アブソリュート・セイント）: Lv300以上、STR が初期値、VIT+SEN が振ったポイントの80%以上

## 検証で調べていること

- 各ファイル420個・合計840個、各 Tier・各キーに4個ずつ
- Tier1〜2 はルビなし、Tier3 以降はパーツごとにルビあり（カタカナ・「・」・「ー」だけ）
- 文言の重複なし（隠し称号も含む）、空の文字なし、略記なし
- Core が「の」で始まらない。同じ Tier の Prefix × Core すべての組み合わせで
  「のの」・同じ漢字2文字の重なり・同じルビ単語の重なりがない

## アプリでの使い方（v0.9.0）

- ステータスを「確定」するたびに、そのときのレベルと振った数を `statLog` に保存します。
- 「直近5レベルの伸び」= 今のレベルから数えて5レベル以内に確定した分の合計です。v0.8.0 以前に振った分は記録がないので、累積の振り方で代わりに決めます。
- 入力の `stats` は初期値10を含めた今の値、`initialStats` は省略時すべて10です。
- 二つ名は上の帯（レベルの下）に出ます。変わったときはお知らせが出ます。
- 右の［称号確認］で、これまでに手に入れた二つ名・称号を一覧で見られます（v0.10.0から `titleLog` に記録）。
