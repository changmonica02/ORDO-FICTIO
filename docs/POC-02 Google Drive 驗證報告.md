# POC-02 Google Drive 完整驗證報告

日期：2026-12-04（台灣時間）  
狀態：**未完成端對端測試；不通過 POC-02。**

## 已確認的正式規格

FICTIO 私人創作資料與圖片原檔以使用者 Google Drive 為唯一正式來源。Supabase 只可保存必要帳號／Drive 綁定資訊、公開分享索引與最小結構化公開資料。不得把私人創作全文、圖片原檔或整個素材庫改放 Supabase。Drive 登入授權和 ORDO 登入分開；素材操作只涵蓋 FICTIO 明確建立或綁定的檔案。

## 官方文件核對（非實測）

- Google 將 `drive.appdata` 與 `drive.file` 列在多數應用建議使用的非敏感 scope。前者只存取應用程式自己的隱藏資料區；後者限於應用建立、使用者透過 Picker 開啟或明確分享給應用的檔案。它不等於可任意掃描使用者 Drive。
- Google Picker 以 `drive.file` scope 取得選取的檔案。Picker 要求 Cloud Project Number、API key 及 OAuth token；API key 必須限制到 Picker API（若直接呼叫 Drive API，也限制到 Drive API）。
- 外部直接在 Drive 新增的子檔案能否被 FICTIO 讀取／改名／移動、資料夾 Picker 授權的實際範圍、resource key、匿名下載和跨瀏覽器圖片顯示，均須實測。
- External OAuth Consent Screen 處於 Testing 時，最多可列 100 位測試使用者；一般 Drive scope 的測試授權／refresh token 有 7 天效期。Production 發布與 OAuth 驗證要求需依實際 scope、發布狀態及 Google 的當期審查規則確認。
- Drive 一般檔案移至原生垃圾桶可在 30 天內還原，之後會自動刪除。FICTIO 自訂垃圾桶不能假定等同原生垃圾桶；appDataFolder 需採應用邏輯刪除、匯出與還原。
- appDataFolder 不能直接分享。公開角色卡需透過受控公開服務提供最小結構化快照；圖片仍由明確設定公開權限的素材檔案提供。撤權、快取失效、resource key 和匿名訪客行為尚未證實。

## 驗證矩陣

| 驗證項目 | 狀態 | 後續證據 |
| --- | --- | --- |
| FICTIO 專屬 Google Cloud Project 與 API 啟用 | 未建立／未驗證 | Project ID、Drive API、Picker API 狀態 |
| FICTIO OAuth Consent Screen 與測試使用者 | 未建立／未驗證 | Testing/Production、scope、測試帳號、refresh 行為 |
| OAuth Client、JS Origins、Redirect URI | 未建立／未驗證 | 用非正式網域與 localhost 實際登入 |
| appDataFolder 建立、讀寫、跨裝置 | 未測 | 真實 Drive 測試帳號的 Drive API 結果 |
| 角色卡／小說／世界觀版本、衝突和復原 | 未測 | 兩瀏覽器並行改寫、斷線、重試與版本衝突紀錄 |
| FICTIO 上傳／批次／Picker／外部新增圖片 | 未測 | 檔案 ID、權限及實際讀寫結果 |
| 改名、移動、圖片與項目引用 | 未測 | 檔案 ID 穩定與失效引用處理 |
| 自訂垃圾桶、復原、永久刪除 | 未測 | 部分操作失敗與復原演練 |
| 匿名完整角色卡及圖片 | 未測 | 未登入瀏覽器測試、CORS、Resource Key、撤權結果 |
| 公開快照不含私人內容 | 未測 | 匿名 API 欄位白名單與差異檢查 |

## 判斷與限制

目前沒有連接的 Google Cloud／Drive 測試環境，也沒有 FICTIO 專屬 OAuth Client、API key、測試使用者或測試 Drive。不得使用 NEXUS 正式 OAuth 設定，也不得用一般 Google Drive 連接器代替 FICTIO 權限測試。本輪未呼叫 Drive API、未建立或分享檔案、未修改 Google Cloud。

目前可保留為候選的 scopes 僅為 `drive.appdata`、`drive.file`、`openid`、`email`、`profile`；不得先加入全 Drive 的 `drive` 或 `drive.readonly`。若最小 scope 無法支援外部素材操作，需先量化 Google 驗證與安全評估影響，再比較「Picker 明確授權」或最小受控代理，不可默認升權。

## 下一步

建立 FICTIO 專用 Cloud Project，開啟 Drive API 與 Picker API；設定 External Testing、加入兩個測試使用者、設定測試 callback/origin。以測試 Drive 資料驗證上表後，才固定 OAuth scopes、公開圖片傳送方式、衝突協調及備份設計。正式 Google OAuth 不得更動。
