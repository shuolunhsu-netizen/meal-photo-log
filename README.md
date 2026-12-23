# 拍照飲食記錄

給個人使用的手機網頁 App。用照片、文字或手動方式記錄每一餐，紀錄只存在手機。
純 HTML、CSS、JavaScript，沒有後端，不需要安裝套件或建置。

## 檔案說明

| 檔案 | 用途 |
|---|---|
| `index.html`、`css/style.css` | 頁面骨架與樣式（含深色模式） |
| `manifest.webmanifest`、`sw.js`、`icons/` | 加入主畫面、離線使用、圖示 |
| `js/app.js` | 啟動、分頁切換、示範模式切換、更新提示 |
| `js/calc.js` | 所有計算：BMR/TDEE、熱量下限、份量、達標、平均、日期 |
| `js/ai.js` | Gemini 呼叫、提示詞、回傳驗證、錯誤訊息 |
| `js/db.js`、`js/store.js` | 手機資料庫、共用資料操作 |
| `js/backup.js` | 備份、匯入驗證、合併、CSV |
| `js/photo.js` | 照片縮小、去除 EXIF |
| `js/demo.js` | 示範模式的假資料與假 AI |
| `js/ui.js`、`js/charts.js` | 畫面元件、圖表 |
| `js/views/` | 各個頁面 |
| `tests/` | 自動測試 |
| `tools/serve.mjs` | 本機測試用伺服器，部署後用不到 |

## 本機測試

需要 Node.js 22 以上，不用安裝套件。

```powershell
node --test
```

```powershell
node tools/serve.mjs
```

用瀏覽器開啟 http://localhost:8080 ，按「先用假資料試試看（示範模式）」就能走完整個流程，不需要金鑰。
示範資料放在另一個資料庫，離開示範模式時會刪除。

不能直接雙擊 `index.html`，要透過伺服器開啟。這個伺服器只開放本機連線；手機要用 HTTPS 才能離線使用，所以請部署後再用手機測試。

## 申請 Gemini 金鑰

1. 用滿 18 歲的 Google 帳號開啟 https://aistudio.google.com/apikey ，同意條款。
2. 新帳號通常會自動建立一個專案和金鑰；沒有的話按 **Create API key**。
3. 複製金鑰，在手機 App 的「設定 → AI 模型與金鑰」貼上並儲存，再按「測試金鑰」。
4. 剛建立的金鑰可能要等約一分鐘。若提示需要驗證，到 AI Studio 的 Projects 頁面按 **Verify project**，用手機掃 QR code。
5. 免費額度請登入 https://aistudio.google.com/rate-limit 查看。

注意：

- 不要把金鑰貼到對話、程式碼或 GitHub。
- 只想用免費額度，就不要替這個專案設定付款方式；設定後會開始計費。
- 免費版的照片和文字可能被 Google 用來改進產品，也可能由人工審閱。
- Gemini API 條款寫明供開發者作專業或商業用途，不是給一般消費者使用，請自行確認是否適用。

## 選擇模型

預設使用 `gemini-helium`。設定頁可以改用 `gemini-4-hydrogen`、`gemini-3.8-flash`，或自行輸入名稱。
「模型比較」固定比較 `gemini-helium` 和 `gemini-4-hydrogen`。

出現「代碼 503」表示 Google 暫時超載，免費層的容量不保證。請稍後再試或換模型；換金鑰沒有幫助。

## 部署到 GitHub Pages

1. 在 GitHub 建立新的 repository。免費帳號要設成 Public 才能使用 Pages；程式裡沒有任何個人紀錄或金鑰。
2. 把這個資料夾的檔案推送到 `main` 分支。備份檔（JSON、CSV）不要放進這個資料夾。
3. 到 repository 的 **Settings → Pages**，Source 選 **Deploy from a branch**，Branch 選 `main` 和 `/ (root)`，按 **Save**。
4. 等幾分鐘，網址會是 `https://帳號.github.io/repository名稱/`。
5. 用 iPhone 的 Safari 開啟，按「分享 → 加入主畫面」，再從主畫面開啟並填寫資料。

同一個 GitHub 帳號底下的 Pages 網站共用同一個網域，其他網站的程式理論上讀得到這個 App 的資料和金鑰。
帳號若已有其他 Pages 網站，建議改用獨立帳號或自訂網域。網址決定後不要更換，換網址後看不到舊資料，要用備份檔搬移。

### 更新程式

改完檔案後，把 `sw.js` 開頭的 `VERSION` 加 1 再推送。手機下次開啟時會出現「有新版本可以使用」。

## 計算規則

- 近 7 天平均計算「今天之前的 7 天」，只算有記錄的日子。
- 熱量目標從變更當天起生效，過去日期保留當時的目標。
- 勾選懷孕、哺乳、慢性病，或未滿 18 歲時，不自動計算任何目標，只使用專業人員給的數字。
- 達到目標體重後，改用維持體重的熱量計算。

AI 熱量是估計值，不能取代醫師或營養師的建議。
