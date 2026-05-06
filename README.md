# Digest Pic Maker

動画URLから、等間隔でキャプチャした静止画を並べたダイジェスト画像を生成する完全クライアント側Webアプリです。

公開URL:

https://inkyaron.github.io/digest-pic-maker/

## 使い方

`index.html` をブラウザで開くか、ローカルサーバーで配信します。

```powershell
python -m http.server 4173
```

対応URL:

- `https://i.imgur.com/... .mp4`
- `https://video.twimg.com/... .mp4`

URL末尾の不要なクエリは、imgur と twimg では除去します。

## 注意

外部動画をcanvasに描画してPNG化するには、動画配信元がCORSを許可している必要があります。完全クライアント側の仕様上、CORSで拒否された動画をアプリ側だけで回避することはできません。

## モジュールとして使う

任意のページから `digest-pic-maker.js` をES moduleとして読み込み、URL、設定、canvas要素を渡すと同じ機能を利用できます。

```html
<canvas id="digest"></canvas>
<script type="module">
  import { createDigestImage } from "https://inkyaron.github.io/digest-pic-maker/digest-pic-maker.js";

  await createDigestImage({
    url: "https://i.imgur.com/Q4HKYFC.mp4",
    canvas: document.querySelector("#digest"),
    settings: {
      cols: 3,
      rows: 3,
      cellWidth: 300,
      timeSize: 36,
      timeColor: "#ffffff",
      mosaic: false,
    },
    onProgress: (progress) => console.log(progress.message),
  });
</script>
```

主なエクスポート:

- `createDigestImage({ url, canvas, settings, onProgress })`
- `normalizeVideoUrl(url)`
- `DIGEST_PIC_MAKER_DEFAULTS`
