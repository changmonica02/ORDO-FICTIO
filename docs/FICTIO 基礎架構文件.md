# FICTIO 基礎架構文件

日期：2026-12-04  
狀態：基礎架構候選與介面邊界。未經實測的供應商行為不得固化為正式實作。

## 環境

- GitHub：`changmonica02/ORDO-FICTIO`，預設 main；POC 分支 `poc/auth-local-integration`。
- Supabase：`nfhhrrszncltxiuwyxty`（ORDO-FICTIO Organization、東京、Free）；目前 ACTIVE_HEALTHY、空 migration ledger、無 public tables、無 Edge Functions。中央 Auth 與公開快照服務尚未設定。
- NEXUS 專案：`ekwljqtenrmrijlmscnv`；本輪沒有可用連線，需重查 migration/schema。
- 部署：尚未設定可確認的 FICTIO Vercel 專案。
- Google Cloud：未提供 FICTIO 專屬專案、OAuth Client 或測試使用者；不得改用 NEXUS 正式 OAuth。

## 模組契約（尚未綁定供應商）

1. **AuthPort**：登入／刷新／產品本地登出／中央全產品登出／撤銷。需分別回報中央 subject 和本 App session；不得假設 token 可跨專案。
2. **DrivePort**：綁定授權、appData CRUD、素材 Picker／上傳／檔案引用、變更檢查、版本衝突、重試和垃圾桶。不能允許 UI 直接操作 Drive 私人檔案。
3. **PrivateStore**：角色卡／小說／世界觀／範本的版本化序列化；以 Drive 為正式來源，schema 有版本及穩定 ID。
4. **PublicSharePort**：匿名讀取公開白名單快照、發佈更新、撤權／刪除、cache invalidation；不可讀私人來源。
5. **MediaPort**：圖片引用穩定 Drive File ID；不得複製原圖至 Supabase Storage；匿名渲染需待 POC-02 實測。
6. **LocalDraftPort**：僅短期未儲存草稿及快取；不是離線資料庫，也不處理長期雙向同步。

## 建議目錄（僅空間規劃）

```text
src/
  app/
  auth/          # AuthPort + adapter
  drive/         # DrivePort + Google adapter
  storage/       # 私人／公開／草稿介面
  features/      # character, novel, world, templates
  public-share/  # 匿名唯讀 renderer
  shared/        # validation, ids, schema versions
tests/
  contracts/
  auth/
  drive/
  public-share/
```

目前不建立 Next.js、桌面框架、React 狀態管理、Drive adapter、雲端 public schema 或部署 runtime 的正式實作，因既有規格尚未驗證 OAuth、併發、圖片匿名讀取與 auth source。FICTIO 可先採用框架無關 contracts 和測試 fixture；此輪交付的是基礎建設規格而不是功能 App。

## Secret 管理

Client ID/API key 只使用符合 Google 文件的限制與環境；OAuth Client Secret、refresh/access token、Supabase service key 不進 GitHub、瀏覽器 bundle 或一般 CI log。CI 使用虛擬資料與合成金鑰。每個部署環境使用獨立變數；測試授權到期需可重新授權，不能將測試 token 當正式憑證。
