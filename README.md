# transparent-browser

ウィンドウを透過できるブラウザ。
Web ページを透かして、ほかのウィンドウの上に重ねられる。

## インストール

Apple シリコンの Mac (macOS 13 以降) で使える。

1. [Releases](https://github.com/simiraaaa/transparent-browser/releases) から `.dmg` をダウンロードして開く
2. `transparent-browser.app` を「アプリケーション」フォルダに入れて開く
3. 初回は macOS が警告を出して止めるので、警告を閉じる
4. 「システム設定」の「プライバシーとセキュリティ」で「このまま開く」を押す

初回に警告が出るのは、Apple の公証 (有料の開発者登録が要る) を受けていないため。
ダウンロードしたファイルが配布元のものと同じかは、`shasum -a 256 <ファイル>` の結果を Releases の `SHA256SUMS.txt` と見比べると分かる。

起動時に GitHub のリリースを確かめ、新しいバージョンがあれば知らせる。

## 表示できるページ

- `http://` と `https://` のページだけを開ける
- `http://` や `https://` を省くと、手元のアドレス (`localhost:3000`・IP アドレス・`.local`・ドットの無い名前) は `http://`、それ以外は `https://` で開く
- 表示したサイトは、カメラ・マイク・位置情報・通知・クリップボードの読み取りを使えない
- 表示したサイトから外部アプリは起動できない

## ショートカットキー

- `command + R` (アクティブ時) リロード
- `command + M` (グローバル) ウィンドウをアクティブにして、マウスの無効と最前面に固定 (もう一回押すともとに戻る)
- `command + option + I` or `F12` developer tools

## 開発

Node.js 22.12 以降が要る。

1. このリポジトリを `git clone` して、そのディレクトリへ移動する
2. `npm install` を実行する
3. `npm start` で起動する (初回だけ Electron 本体をダウンロードする)

| コマンド | すること |
|---|---|
| `npm start` | アプリを起動する |
| `npm test` | テストを流す |
| `npm run dist` | `dist/` に `.dmg` と `.zip` を作る |
| `npm run ffmpeg-source` | リリースに添付する FFmpeg の対応ソースを `dist/` に集める |
| `npm run test:dist` | `dist/` に作ったアプリの中身でテストを流す |

Electron のバージョンを上げたら、`THIRD_PARTY_NOTICES.txt` も合わせる。
Electron と Chromium のバージョンはテストが確かめる。
FFmpeg のリンクは確かめないので、`https://chromium.googlesource.com/chromium/src/+/refs/tags/<Chromium のバージョン>/DEPS` にある `ffmpeg_revision` に書き換える。

### リリース

1. `npm version minor` のようにバージョンを上げ、`git push --follow-tags` で push する
2. GitHub Actions がアプリを作り、FFmpeg の対応ソースと一緒に下書きのリリースに添付する
3. ワークフローが成功し、`SHA256SUMS.txt` にあるファイルが全部添付されているのを確かめて公開する

## ライセンス

[MIT](LICENSE)

配布するアプリには Electron・Chromium・FFmpeg なども入っている。
それぞれのライセンスは、アプリの Help メニューと [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) から確かめられる。
