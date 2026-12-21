# Our Media List

個人影視追劇清單。純前端網頁，資料存在另一個私人 GitHub repo（`media-list-data`）的 `media.json`。

## 功能

- 檢視：表格（虛擬捲動）、看板（拖曳換狀態）、封面牆、Tier List（許／朱、全部／影集／電影）、回憶錄（依看完日期）
- 快速新增：輸入片名 → 自動查詢 → 勾選要寫入的欄位
- 自動查詢來源：TMDB（劇、電影、動畫；需在設定填 API key）、AniList（動畫，免金鑰）
- 狀態改成「已看完」自動填看完日期，「觀看中」自動填觀看日期
- 每次修改約 1.5 秒後自動存成一次 commit；兩台裝置同時存檔會自動合併

## 第一次使用

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
2. Repository access：**Only select repositories** → 只選 `media-list-data`
3. Repository permissions → **Contents：Read and write**
4. 打開網頁，貼上 token

Token 只存在該瀏覽器的 localStorage。

## 本機測試

```
python -m http.server 5173
```

開 `http://localhost:5173/?local`，會讀 `data/media.json`（不納入版控）且不寫回 GitHub。

## 檔案

- `js/store.js`：GitHub Contents API 讀寫與衝突合併
- `js/lookup.js`：TMDB / AniList 查詢與欄位對應
- `js/covers.js`：私人 repo 封面讀取與 Cache Storage 快取
- `js/app.js`：畫面
