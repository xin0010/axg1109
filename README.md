# 工帳月誌

繁體中文的個人出工與收支網站。使用 Supabase Auth 的電子郵件／密碼登入，資料存在 Supabase PostgreSQL；前端不保存密碼，也不以瀏覽器儲存空間代替資料庫。

## 啟動與預覽

1. Windows 雙擊 `start.cmd`，或在專案目錄執行 `node server.mjs`（建議 Node.js 22 以上）。Windows 啟動檔也支援一般安裝位置的 VS Code 內建執行環境。
2. 開啟 <http://127.0.0.1:4173>。保持終端機開啟，按 `Ctrl+C` 可停止。請不要直接雙擊 `index.html`，ES 模組和信箱驗證轉址需要網站網址。
3. 還沒接資料庫時，可按「先看範例月報」。這是當月的唯讀範例，不會登入、不會連線讀取私人紀錄，也不能儲存資料。

## 加到手機主畫面

將新版部署後，用手機開啟 <https://play.chenshop123.com.tw/>（手機的 `127.0.0.1` 不是你的電腦）。點頁首的 **安裝 App**：瀏覽器支援時會出現系統安裝視窗，否則顯示手動加入主畫面的教學。安裝不需要先登入；從已安裝的 App 視窗開啟時，不再顯示安裝按鈕。

- **iPhone / Safari**：點「分享」→「加入主畫面」。若有「以網頁 App 打開」選項，保持開啟，再點「加入」。
- **Android / Chrome**：點右上角「⋮」→「安裝應用程式」或「加到主畫面」→「安裝」。

手機圖示名稱為 **作者AXG SHOP**，從圖示開啟時會使用獨立視窗，不需要上架商店。帳本仍需連網登入。若要改預設名稱，請同步修改 [manifest.webmanifest](./manifest.webmanifest) 的 `name`、`short_name`，以及 [index.html](./index.html) 的 `apple-mobile-web-app-title`，再重新部署；手機若仍顯示舊名稱，可移除舊圖示後重新加入。

開啟或重新整理頁面時會播放 [MP4 開場](./launch.mp4)，播放完畢才淡出；點按畫面或使用鍵盤可隨時略過。目前使用 [Video Project 1.mp4](<./Video Project 1.mp4>) 的完整 5.83 秒畫面，網站版為 1280×720 的靜音 H.264 影片。部署只需 `launch.mp4`，不必上傳較大的原片。

切換月份或出入月報不會重播。自動播放被封鎖、影片載入失敗或播放停滯時，會略過開場。主要按鈕使用青藍紫漸層，滑鼠移入或鍵盤聚焦時微微上浮；觸控裝置的登入與新增按鈕會輕浮兩次，按下時下沉。開啟系統「減少動態效果」後不載入開場影片，也不移動按鈕。

## 連接你的 Supabase 專案

1. 在 Supabase Dashboard 的 **SQL Editor** 開啟一個新查詢，貼上並執行 [supabase.sql](./supabase.sql) **一次**。它會在同一筆交易建立 `public.worklog_shifts`、`public.worklog_transactions`、索引和資料列安全性（RLS）規則。不會刪除既有資料表；若名稱已存在，請先確認原表結構，不要直接刪表。
2. 在專案 **Connect** 或 **Settings → API Keys** 複製 **Publishable key**（`sb_publishable_…`，也支援舊版 `anon` key），貼到 [config.js](./config.js) 的 `supabasePublishableKey`。`supabaseUrl` 已依提供的專案網址填好，請與 Dashboard 的 **Project URL** 核對。**不要把 secret key、`service_role`、資料庫密碼或個人存取權杖放入前端。**
3. 確認專案 **Data API** 已啟用且包含 `public` schema。在 **Authentication → Sign In / Providers** 啟用 Email 與新使用者註冊；建議保留 **Confirm email**。
4. 在 **Authentication → URL Configuration** 設定 **Site URL**，並把實際驗證返回位置加入 **Redirect URLs**。本機使用 `http://127.0.0.1:4173/`；正式上線後改為你的 HTTPS 網址。建議從網站根網址開啟，並使用同一個網域、連接埠及路徑註冊與登入。
5. 重新整理，註冊並依驗證信指示登入。第一個月報應為空白：可新增一筆出工及一筆收支，重新整理確認仍然存在，再用另一個帳戶確認看不到它們。

### 啟用公開問題回報

在**同一個 Supabase 專案**的 SQL Editor 單獨執行一次 [bug-reports.sql](./bug-reports.sql)，再部署新版網站。新舊專案都需要這個步驟；已建好月誌資料表的專案不必重跑 `supabase.sql`。

頁尾的 **回報問題** 不需登入，登入有問題時也能填寫。回報包含功能類別、標題、問題描述，以及自願提供的聯絡信箱。送出成功會顯示資料庫產生的回報編號；若失敗，可在同一表單修改或重試。這不會自動寄信或建立公開議題。

管理者在 **Supabase → Table Editor → `worklog_bug_reports`** 依 `created_at` 查看。一般訪客與登入者都沒有資料表權限，只能呼叫送件函式，不能列出、修改或刪除任何回報。為避免短時間大量寫入，全站每分鐘最多收 20 筆；表單不要求密碼，也不附帶登入憑證或帳本內容。

### 月報的計算方式

- 可依月份新增、編輯、刪除出工和收支。更改紀錄日期到另一個月時，儲存後會切換到該月。
- 同一天多筆出工只計 **1 天**；工時累加，最小單位為 0.25 小時。每筆工資直接填預計金額，因此也能記半日工或包工。
- 金額以整數新臺幣記錄。**預計工資不會自動計入收入**：確實收到款項時才登記收入，以免重複計算。當月結餘＝該月收入－該月支出，不是跨月累計。
- 兩張表以 `user_id` 連到 `auth.users.id`。匿名角色沒有資料表權限，登入者也只能查詢、新增、更改、刪除自己的列。權限由資料庫執行，不依賴前端過濾。

## 部署與測試

`start.cmd` 只用於本機開發，正式網站的訪客不用執行它。

**Vercel**：把本專案（包含 [vercel.json](./vercel.json) 與 [build.mjs](./build.mjs)）更新到正式站的部署來源。在該 Vercel 專案的 **Settings → Environment Variables** 確認 **Production** 有同一個 Supabase 專案的 `SUPABASE_URL` 與 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。若已由 Supabase 整合加入，不用重新複製。部署這個新版本，Vercel 會執行 `node build.mjs`，將靜態網站與只含網址、公開金鑰的 `config.js` 輸出到 `dist`。缺少成對的設定或誤填私密金鑰時建置會失敗，不會把無法登入的版本當成成功部署。未使用環境變數時，也可使用已填妥的本機 `config.js` 作為建置來源。

在 Supabase 的 **Authentication → URL Configuration** 把 **Site URL** 設為 `https://play.chenshop123.com.tw/`，並把同一網址加入 **Redirect URLs**。部署後先檢查 <https://play.chenshop123.com.tw/config.js> 不再回傳 404，再到首頁測試註冊與登入。

其他靜態主機可直接上傳 `node build.mjs` 產生的 `dist` 內容。若不建置，請將 `index.html`、`styles.css`、填妥的 `config.js`、`app.mjs`、`database.mjs`、`ledger.mjs`、`manifest.webmanifest`、`app-icon.svg`、`apple-touch-icon.png`、`icon-192.png`、`icon-512.png`、`launch.mp4` 放在同一個 HTTPS 網站目錄，並以 JavaScript MIME 類型提供 `.mjs`、以 `video/mp4` 提供影片。瀏覽器會載入固定版本且有完整性校驗的 Supabase SDK（jsDelivr），並直接連到你的 Supabase 專案。

在專案目錄執行 `node --test` 可檢查月報計算、分頁讀取及部署設定，無須正式帳號或金鑰。
