# 相場ごよみの日程ファイル

iPhoneアプリ「相場ごよみ」が読み込む、金融市場の日程です。

- 公開先：https://syu-chibo.github.io/soba-goyomi/schedule.json
- `main` に push すると、`check.mjs` で検査し、合格したときだけ公開します。不合格のときは、公開中のものがそのまま残ります。
- 更新の手順と、日付ごとの公式の出どころは [UPDATE.md](UPDATE.md) にあります。
- `pages/` はアプリのサポートページとプライバシーポリシーです（https://syu-chibo.github.io/soba-goyomi/ ）。元のファイルはアプリ側の `store/support-site/` にあり、直すときは両方をそろえます。

日程は予告なく変わることがあります。取引の前に、公式の発表を確認してください。

## 一度に多くの日程を変えるとき

15件を超える予定が消える変更は、間違いを防ぐため自動では公開しません。差分を確かめたうえで、Actions →「日程の検査と公開」→ Run workflow で「一度に多くの予定が変わっても公開する」にチェックを入れて実行してください。

`check.mjs` はアプリ側の `npm run build:check` で作ったものです。直接は直さないでください。
