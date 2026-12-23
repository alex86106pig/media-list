# Our Media List

個人影視追劇與遊戲清單。純前端網頁，資料存在另一個公開 GitHub repo（`media-list-data`）：影視在 `media.json`，遊戲在 `games.json`。

**網址：https://alex86106pig.github.io/media-list/**

- 沒有 token：唯讀，可以把網址直接分享給別人看
- 有 token：可以編輯

## 功能

- 檢視：首頁（封面牆）、想看清單（拖曳換狀態）、Tier List、回憶錄（依看完日期）、表格（虛擬捲動）；遊戲頁維持表格、看板、封面牆、Tier List、回憶錄
- 新增：在新增視窗填片名 → 自動查詢帶入資料 → 確認後按儲存才會寫入
- 自動查詢來源：TMDB（劇、電影、動畫；需在設定填 API key）、AniList（動畫，免金鑰）
- IMDb 評分：首頁封面右上角顯示；分數由資料 repo 的 GitHub Actions 每天用 IMDb 官方免費資料集（免金鑰）自動更新，新增作品也會自動配對（TMDB 直接帶 IMDb ID，AniList 用英文名配對），配錯可在編輯視窗改 IMDb ID
- 狀態改成「已看完」自動填看完日期，「觀看中」自動填觀看日期
- 每次修改約 1.5 秒後自動存成一次 commit；兩台裝置同時存檔會自動合併
- 分數以圓環＋Tier 顯示；Tier 門檻、選項（新增、改名、刪除、顏色）、網站名稱、頭像都可在設定修改
- 防偷看：自己還沒評分的作品先隱藏對方的評分與簡評
- 主題曲：YouTube 或 Spotify 嵌入播放，可設定起播秒數、打開作品自動播放（Spotify 要自己按播放；登入 Spotify 才能聽整首）
- 遊戲頁（網址加 `?games`）：時數、成就進度、評分；從 Steam 批次匯入、從遊戲庫挑或貼商店網址新增，只抓玩過 2 小時以上的（可改），之後新玩到的自動加入；時數和成就每 6 小時自動更新（由資料 repo 的 GitHub Actions 執行，設定方式見那邊的 README）
- 手機版：篩選收合、卡片列表、評分在編輯面板上方
- 可安裝到手機主畫面（Chrome 選單 →「安裝應用程式」；iPhone Safari：分享 →「加入主畫面」）

## 第一次使用

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
2. Repository access：**Only select repositories** → 只選 `media-list-data`
3. Repository permissions → **Contents：Read and write**
4. 用上面的網址打開網頁，按右上「🔑 編輯」貼上 token
5. （選用）⚙ 設定 → 填 TMDB 金鑰

Token 和 TMDB 金鑰只存在該瀏覽器的 localStorage（依網址分開），每台裝置、每個瀏覽器各填一次。
不要把金鑰寫進資料 repo，那邊是公開的。

## 本機測試

```
python -m http.server 5173
```

開 `http://localhost:5173/?local`，會讀 `data/media.json`（不納入版控）且不寫回 GitHub。加 `&readonly` 可看訪客畫面；遊戲頁是 `?games&local`，讀 `data/games.json`（沒有這個檔就是空清單）。

## 檔案

- `js/store.js`：GitHub Contents API 讀寫與衝突合併
- `js/lookup.js`：TMDB / AniList 查詢與欄位對應
- `js/covers.js`：封面讀取與 Cache Storage 快取
- `js/app.js`：畫面
- `VERSION`、`CHANGELOG.md`：目前版號與更新紀錄
- `manifest.webmanifest`、`sw.js`、`icons/`：安裝到主畫面用（`sw.js` 不做快取）；圖示由 `tools/make-icons.py` 產生
- `tools/bump-version.py`：發佈前執行（`patch`／`minor`／`major`），更新版號，讓瀏覽器馬上載入新版；commit 後打 tag `vX.Y.Z`
