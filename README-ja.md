# pi-img-preview

[English](README.md) · [한국어](README-ko.md) · **日本語** · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

ターミナル固有のグラフィックスプロトコルを使わずに、[Pi コーディングエージェント](https://pi.dev) のエディター上部でローカル画像をプレビューできます。下書き内の画像パスは 1 行のラベルとして並びます。**F8** を押すか、Pi の全画面モードでラベルをクリックするとプレビューが開きます。

**ステータス:** 0.2.0 は npm で公開済みです。macOS と Linux に対応し、Node.js 22.19 以上が必要です。Pi 1.5.2 を使って開発しました。Windows 固有のパス表記には対応していません。

## インストール

```sh
pi install npm:pi-img-preview
```

アンインストールするには `pi remove npm:pi-img-preview` を実行してください。

### ソースから試す

ソースを取得し、そのディレクトリで以下を実行します。

```sh
npm ci --ignore-scripts
npm run build
pi -e ./dist/index.js
```

`-e` で拡張機能を読み込むのは今回の起動時だけです。ビルドした拡張機能を引き続き使うには、ビルド後に `pi install /absolute/path/to/checkout` を実行します。削除するには `pi remove /absolute/path/to/checkout` を実行します。再ビルドや更新のあとは Pi を再起動してください。動作確認に使ったバージョンでは、`/reload` を実行しても以前のモジュールがメモリに残ることがあります。

## 使い方

1. Pi で **Ctrl+V** を押して画像を貼り付けるか、ローカル画像ファイルをターミナルにドラッグ＆ドロップするか、パスを入力します。
2. **F8** を押すと最初の画像が開きます。もう一度押すと次の画像に進み、最後の画像のあとにもう一度押すと閉じます。メディアキーのあるキーボードでは **Fn+F8** が必要な場合があります。
3. 全画面モード（`pi --tui-mode fullscreen`）では、ラベルをクリックしてプレビューを開閉できます。表示しきれないラベルがある場合は、行の端にある `←` または `→` をクリックしてページを切り替えます。通常モードでは **F8** を使ってください。

画像領域を省いた操作部分の例です。

```text
[expanded image]
▾ landscape.png  ▸ portrait.png  ▸ with spaces.png  ▸ tiny.png
```

ラベルは下書きに現れる順に 1 行に並び、収まらない分はページを切り替えて表示します。プレビューは一度に 1 枚だけ開けます。

```text
[expanded image]
← ▸ portrait.png  ▾ with spaces.png  →
```

ラベルが付く画像は最大 4 枚です。**F8** でプレビューを開くと、必要に応じて対象のラベルが表示されるページに切り替わります。プレビューは利用可能な幅に収まり、エディターとフッター用のスペースを確保します。パスを削除するか下書きを送信すると、そのプレビューは消えます。この拡張機能は**下書きや送信内容を書き換えません**。クリップボードは読み取らず、モデルに送るリクエストに画像を添付することもありません。

### パスの例

```text
./screenshot.png
@./photo.jpg
"/Users/me/Pictures/photo with spaces.png"
/Users/me/Pictures/photo\ with\ spaces.png
~/Pictures/animation.gif
file:///Users/me/Pictures/photo%20one.webp
Compare ./overview.png, then ./detail.png.
![overview](./overview.png)
--image=./photo.jpg
'./overview.png''./detail.png'
```

相対パスはセッションの作業ディレクトリを基準とします。文中に空白を含むパスを書くときは、パス全体を引用符で囲むか、各空白の前に `\` を付けてください。Finder から取り込んだ絶対パスは、単独の行であれば引用符なしでも認識されます。シェルコマンドは実行せず、変数やグロブの展開も行いません。画像ファイル名の末尾に句読点がある場合は、そのままのパスを先に試し、存在しない場合に限って末尾の句読点を除いたパスを試します。

Finder からのドロップでパスに `comappleCloudDocs` が含まれることがあります。この場合、`com~apple~CloudDocs` 以下にあるファイルを代わりに使うことがあります。補正はプレビューにのみ適用されます。送信後に Pi がそのファイルを読む必要がある場合は、下書きのパスを修正してください。リモート URL からの取得は行いません。SSH 経由で使う場合、パスは Pi を実行しているマシン上に存在する必要があります。

### プレビューが出ないとき

デコードが終わるまで少し待ってください。残しておきたい下書きは先に保存し、空のエディターで `/img-preview-status` を実行します。拡張機能が有効かどうか、一覧にある画像の数、最後のデコード結果と代替パスの使用有無を確認できます。ローカルパスやファイル名は表示されません。

画像形式はファイルの内容から判定します。PNG、JPEG（EXIF の向き情報を反映）、静止画の WebP、GIF の最初のフレームに対応しています。SVG、HEIC、アニメーション WebP などの未対応ファイルや、読み取れないファイルはスキップされます。

## 描画の仕組み

プレビューは色付きのテキストです。上半分が塗られた文字 `▀` を使い、前景色で上のピクセル、背景色で下のピクセルを表します。色の組み合わせが変わるときに、SGR エスケープシーケンスで両方の色を設定します。90×50 ピクセルのプレビューに必要なのは 90 列、25 行です。表示には SGR による色指定に対応したターミナル、`▀`（U+2580）を含むフォント、十分な表示スペースが必要です。

| カラーモード | プレビューの見え方 |
| --- | --- |
| 24 ビットカラー（`COLORTERM=truecolor`、iTerm2、Kitty、WezTerm、Ghostty、VS Code、Windows Terminal、または `PI_TRUE_COLOR=1`） | 元の画像に近い色 |
| 256 色（Apple Terminal、トゥルーカラー対応を示す設定がない `screen`/`tmux`、未認識のターミナル、または `PI_TRUE_COLOR=0`） | xterm のパレットに変換するため、グラデーションに段差が見えることがある |
| 色なし（`NO_COLOR` または `TERM=dumb`） | プレビューは無効 |

## 色と透過

| 変数 | 既定値 | 値 |
| --- | --- | --- |
| `PI_IMG_PREVIEW_COLOR` | `auto` | `auto`, `truecolor`, `256` |
| `PI_IMG_PREVIEW_BACKGROUND` | `#1e1e1e` | `#RRGGBB` |

自動判定で適切なモードが選ばれない場合は、`PI_IMG_PREVIEW_COLOR=truecolor` または `PI_IMG_PREVIEW_COLOR=256` を指定してください。どちらも Pi の `PI_TRUE_COLOR` より優先されます。透明部分の見た目が不自然なときは、背景色をターミナルに合わせてください。白い背景なら `PI_IMG_PREVIEW_BACKGROUND='#ffffff'` を指定します。`NO_COLOR` が設定されている場合や `TERM=dumb` の場合、カラーモードにかかわらずプレビューは無効になります。

## 制限と開発

- 対話型 TUI 専用です。下書きを 300 ms ごとに確認し、表示までにはデコード時間がさらにかかります。クリップボードの定期確認やファイルの監視は行いません。出力、JSON、RPC モードでは下書きの定期確認も行いません。
- 対象は 10 MiB 以下かつ 1,600 万ピクセル以下の通常ファイルです。セッションごとに同時に動く Photon WASM ワーカーは 1 つまでで、デコードの制限時間は 5 秒です。ファイルは読み取り専用で開き、処理中に変更されたファイルは表示しません。これらは安全のための制限であり、セキュリティサンドボックスではありません。
- デコード済みの画像は 8 件、デコードの失敗結果は最大 32 件まで、パスとファイルのメタデータに基づいて別々のキャッシュに保存します。候補パスは 32 件まで、下書きの長さは UTF-16 コード単位で 65,536 までです。

```sh
npm run check
npm test
npm run demo
npm pack --dry-run --ignore-scripts
```

`npm run demo` は `.demo/` にテスト用画像を作成し、同じレンダラーでウィジェットを表示します。Pi 自体は起動しません。ソースリポジトリの[検証ガイド](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/verification.md)と[ターミナルでの手動テスト手順](https://github.com/stellarsailor/pi-img-preview/blob/main/docs/manual-testing.md)を参照してください。

[MIT](LICENSE)。画像のデコードには Apache-2.0 ライセンスの [Photon](https://github.com/silvia-odwyer/photon) を使います。ラベルの配置には Pi 自身の TUI 幅ユーティリティを使います。
