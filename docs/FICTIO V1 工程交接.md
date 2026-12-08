# FICTIO V1 工程交接

基準為 FICTIO main `23c01b4`、NEXUS main `3987bc9`。產品分支為 `feature/fictio-v1-product`。POC PR #1 保留，使用者操作實測已補記於該分支的端對端驗收增補紀錄。NEXUS 只讀取原始碼與狀態。

## 已交付及範圍

- 正式響應式導覽、首頁、設定及 Drive 創作工作區。角色卡有搜尋、閱讀、可編輯自訂欄位及 Drive 圖片引用。小說、章節、世界觀、條目可建立、編輯、建立單向創作關聯及查看版本。這些介面為初版重構，原 NEXUS 完整版面編輯器、文書編輯器、範本、公式、表格、衣櫃及分類管理仍待搬移。
- 世界地圖重用 NEXUS 同版 Worker、地形、海陸、氣候、水文、快照格式及相依授權。已接入新建生成、雲端儲存及重新開啟的入口。原地圖編輯器的互動工具、圖層與區域地圖仍待接入。
- Drive Adapter 使用兩個既有 scopes。私人結構化項目以穩定 ID 和不可變版本寫入 appDataFolder。查詢與檔案建立間若發生競態，可能出現同版重複檔，讀端按版本 ID 去重。以版本父節點偵測分支，採用一份作為新版本並保留歷史。啟動及切回頁面讀取更新。採每版一個檔案，尚未實作增量同步及安全回收，長期使用前須驗證配額及讀取成本。
- 草稿在同瀏覽器分頁暫存並依 Drive 身分隔離。達到瀏覽器配額時以頁面提示為準。結構化備份可下載，還原以新 ID 建立副本並重對內部關聯。原圖留在 Drive。還原跨多檔寫入，失敗可能留下部分副本，待加入可續傳還原作業。
- FICTIO 以 Drive 資料夾及檔案 ID 管理素材，支援多選與拖曳、原圖讀取、搜尋、改名、移動、復原與送入原生垃圾桶。只有 FICTIO 建立的圖片可移動或送入垃圾桶。刪除創作項目僅改寫其邏輯狀態，以保護可能仍被引用的原圖。資料夾管理及引用檢查待多裝置及外部變更驗收；現階段不直接永久銷毀原圖。
- Auth Adapter 使用中央 FICTIO Supabase Google PKCE 介面，未切換設定。公開角色卡有匿名讀取的 RPC 草案及瀏覽路由，尚缺完整公開快照渲染、資料寫入、圖片、整合撤權及真實驗證。SQL 草案未套用。

## 建置與預覽

Node.js 24。依序執行 `npm ci`、`npm run build`、`npm test`。建置輸出為 `dist/`。使用靜態 HTTP 伺服器預覽。

- `FICTIO_DRIVE_PREVIEW=1` 僅供受控的 Preview 使用。早期 Google GIS 記憶體短期 access token 與手動重新授權僅為歷史驗證方案，不能作為現行產品完成條件。持久綁定及長期授權生命週期依 [正式 Drive 規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/FICTIO/規格/Google%20Drive.md)；使用者回報固定 Preview 反覆連線失敗，真實根因及修正尚待確認。
- `FICTIO_PICKER_KEY` 為限定來源及 API 的瀏覽器 Key。`FICTIO_SUPABASE_PUBLISHABLE_KEY` 為瀏覽器可用公開金鑰。這兩項會編入瀏覽器 JavaScript。設定應使用 Preview 的現有服務設定；勿提供管理金鑰、refresh token 或 client secret。
- 僅透過原 Vercel 專案建立 Preview，維持既有 POC production alias。新增 Google OAuth 的 Preview origin 與 API Key referrer 必須使用該部署的實際來源。
- Preview 須使用隔離測試帳號與測試素材驗證正式持久綁定行為；短期授權模式不得視為正式方案或真實驗收通過。

## 剩餘真實驗收

1. 新 Preview 的真實持久綁定、跨裝置與重新登入恢復、自動更新、原帳號重新授權、手動換綁成功／取消／失敗、初始化競態、不同帳號隔離及公開服務錯誤隔離。
2. 本機上傳、批次部分失敗、原始圖片、外部新增後查詢與 Picker 逐檔授權、改名移動、垃圾桶及還原。
3. 兩裝置同改同一項目、網路斷線、容量不足、恢復後衝突可見、備份完整與中斷還原。
4. 完整角色卡公用渲染、匿名原圖、Resource Key、CORS、快取失效、只撤銷 FICTIO 建立的 Drive 權限。
5. 授權可切換後，以兩個隔離測試身分驗證方案 B，包括原生 session、JWKS、issuer、audience、RLS/RPC、跨帳號隔離、撤銷、Google Identity 與 UUID 保留、NEXUS 外鍵、資料與管理員權限。完成遷移與回復演練後才可判定 Ready for Split。
