# M3U by Urushihara v1.0.0

公式に無料公開されているM3U一覧の住所を集めて、コピーするためのiPhone用Webアプリ。

- `index.html` `app.js` `style.css` … 画面
- `core.js` … 出して良い一覧かの判定（画面と収集で共通）。除く置き場は先頭の `EXCLUDED_REPO` などに書く
- `scripts/collect.js` … 収集。`.github/workflows/collect.yml` が1日2回と、ファイルを入れ替えた時に自動で動かす
- 集めた一覧は `data` ブランチの `list.json`。まだ無い間は `data/list.json`（同梱）を使う
