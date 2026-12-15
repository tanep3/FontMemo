# FontMemo CLI

FontMemo のコマンドライン版です。Web 版と同じ組版エンジン（`web/src/core`）とフォント情報（`web/src/fonts`）を使い、文章とフォントの指定から、印刷幅ぴったりの PNG（サーマル印刷向けに二値化済み）を生成します。ターミナルからも、AI エージェント（Muse）からも使えます。

描画には `@napi-rs/canvas`（Skia 系）を使います。ブラウザは不要です。

## インストール

リポジトリをクローンした状態で：

```sh
cd cli
npm install
npm run build
npm link        # `fontmemo` コマンドを PATH に登録（任意）
```

`npm link` をしない場合は `node cli/dist/fontmemo.mjs ...` でも実行できます。

## 使い方

```sh
# 文章を PNG にする（既定値は ~/.config/fontmemo/config.json から）
fontmemo render -t "日記のひとこと" --font rii-pop-kaku --size 40 --width 576 -o memo.png

# 標準入力からも渡せます（-o を省略すると PNG は標準出力へ）
echo "買い物リスト" | fontmemo render --font yomogi > list.png

# 横印刷（バナー風）
fontmemo render -t "おたんじょうび おめでとう" --font mochiy-pop-one --landscape -o banner.png

# フォント管理
fontmemo fonts list                 # 一覧（同梱 → 取り込み順）
fontmemo fonts add ~/fonts/myfont.ttf   # 取り込み（.ttf/.otf/.woff/.woff2、ZIP も可）
fontmemo fonts remove myfont        # 取り込みフォントの削除（同梱は削除不可）

# フォントのサンプル
fontmemo fonts sample rii-pop-kaku -o sample.png   # 1書体のプレビュー
fontmemo fonts sample --all -o sheet.png           # 全書体の比較シート
fontmemo fonts sample yomogi --text "好きな言葉" --size 56
```

## 置き場所

- フォントと設定は **`~/.config/fontmemo/`** に集約します
  - `fonts/` — 取り込んだフォント
  - `config.json` — 既定値（フォント・サイズ・幅・行間・マージン・配置）。初回実行時に既定値で自動作成されます
- 同梱フォント6書体はリポジトリ側（`web/public/fonts/`）に置いたまま使います。そのため CLI はリポジトリのフォルダ構成の中で動かしてください
- 置き場所は環境変数 `FONTMEMO_CONFIG_DIR` で変更できます

## 仕様メモ（v1）

- スタイル指定は文章全体への単一指定のみ（部分ごとのフォント変更は Web 版の機能です）
- 取り込みフォントはファイル単位で1書体として扱います（ID はファイル名から自動生成）。同名 ID の同梱フォントがある場合、取り込み側が優先されます
- TTC（フォントコレクション）は未対応です
- `fonts sample` の PNG はプレビュー用なので二値化しません（印刷用は `render` を使ってください）
