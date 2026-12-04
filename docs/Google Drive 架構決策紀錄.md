# Google Drive 架構決策紀錄（ADR）

日期：2026-12-04  
狀態：私人創作來源依正式規格定案；授權與公開傳輸技術尚未定案。

## 不變決策

- 私人角色卡、小說、世界觀、範本與素材原檔保存在使用者 Drive。
- Supabase 不保存私人全文或圖片原始檔；只保存必要帳號綁定和公開索引／最小結構化公開資料。
- FICTIO App 資料區與使用者可見素材資料夾分開；支援 FICTIO 上傳與 Drive 外部整理。
- 公開分享完整唯讀；不可公開根資料夾、其他作品或系統索引。
- 自訂垃圾桶和原生 Drive 垃圾桶區分；刪除項目不得連帶永久刪除原始圖片。

## 技術候選與判斷

| 候選 | 目前判斷 | 尚未確認 |
| --- | --- | --- |
| `drive.appdata` | 系統資料的優先候選；隱藏且不可直接公開，需另設匯出、還原與邏輯垃圾桶 | FICTIO OAuth 專案內建立、跨裝置、整區刪除後恢復和同步競態 |
| `drive.file` + Google Picker | 最小素材授權候選；Picker 選取檔案可授權給 App | 外部新增子檔、資料夾遞迴、改名／移動／刪除的可操作範圍 |
| 全 Drive `drive`／`drive.readonly` | 不採用為預設；會擴大資料存取，需重新評估 Google 驗證／安全審查與用戶信任 | 只有在最小 scope 無法完成必要功能，且有正式審查路徑後才評估 |
| Drive 圖片直接匿名呈現 | 希望保留原圖唯一副本 | 匿名 files API、Resource Key、CORS、下載配額、權限撤銷、快取實際表現 |
| 公開結構化快照由 FICTIO Supabase 提供 | 僅限最小公開資料白名單，角色私有內容不入快照 | RLS、公開 token／slug、原子更新、刪除與撤權一致性、匿名瀏覽測試 |

Google 官方 Picker 指南要求 API key、Cloud project number、OAuth token，並說明 Picker 以 `drive.file` scope 取得選取檔案。官方 scope 指引將 `drive.appdata` 和 `drive.file` 列為多數應用建議的非敏感 scopes。文件能力不代替實測。External Testing 一般最多 100 個測試使用者；測試授權 token 通常 7 天後到期。正式發佈／驗證要求須依實際 OAuth Audience、scope 和帳戶狀態確認。

## 併發、備份與復原

尚無 Drive 測試資料證明多裝置可原子 compare-and-set。若 Drive API 沒有適用條件寫入保證，必須採保留衝突副本或受控版本協調；不能用本機 timestamp 靜默覆寫。appDataFolder 不能取代獨立匯出／備份；備份應能在整個資料區失去時還原，且不把使用者私人資料上傳至 NEXUS 或另一個非規格儲存服務。

## 解鎖條件

取得 FICTIO 專用 Cloud Project、Drive/Picker API、OAuth Client、兩個測試使用者和測試 Drive；用匿名訪客完成圖片與公開卡實測。測試過程只用虛擬作品，記錄每一份 Google API request、scope、檔案 ID/權限狀態，不提交 access/refresh token 或 API secret。
