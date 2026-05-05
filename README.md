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
