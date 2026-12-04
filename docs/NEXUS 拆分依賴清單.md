# NEXUS 拆分依賴清單

更新日期：2026-12-04（台灣時間）  
程式基準：`main` 最新已查 SHA `3987bc947835e2f543539d3dd37cac19a83a0f48`（PR #243 已合併）。前輪以 `182675e5...` 為基準的盤點已過時；本文件先以最新 main 的完整 Git tree 作路徑稽核，仍須在正式拆分前做逐檔 import、API、DB 及部署變數追蹤。

## 程式路徑分組

分類為：**保留於 NEXUS**、**搬移至 FICTIO**、**由 ORDO Account 共用**、**需要重構**、**最終清理階段移除**、**未解決依賴不得移除**。

| 範圍／代表路徑 | 分類 | 拆分處置與關係 |
| --- | --- | --- |
| `src/components/CreativeView.tsx`、`CharacterProfileView.tsx`、`CharacterBlockWorkspace.tsx`、`CharacterTemplateManager.tsx`、`CharacterTemplateStructureEditor.tsx`、`CharacterTemplateUpdateControl.tsx`、`CreationTemplateLibrary.tsx`、`NovelReaderView.tsx` | 搬移至 FICTIO，之後於 NEXUS 移除 | 拆出前追查 Dashboard、Workspace、Sidebar、版面、翻譯、Icon、通用對話框依賴；不可直接刪共用元件。角色卡需依新穩定 ID／資料與版面分離規格重構。 |
| `src/lib/characterBlocks.ts`、`characterWorkspace.ts`、`characterTemplates.ts`、`characterTemplateUpdate.ts`、`novelChapters.ts`、`src/features/creation/` | 搬移或重構至 FICTIO | 純資料邏輯可逐檔重用；舊版資料轉換及模板服務需檢查是否仍有引用，不承諾舊創作資料相容。 |
| `src/components/GlobalWorldMapEditor.tsx`、`GlobalMapCanvas.tsx`、`GlobalMapDisplayPanel.tsx`、`GlobalMapHeightTools.tsx`、`GlobalMapParameters.tsx`、`WorldMapCreator.tsx`、`WorldMapManager.tsx`、`WorldMapSyncStatus.tsx`、`src/features/worldMap/`、`experiments/spherical-grid/`、`vendor/azgaar/`、`scripts/build-global-map.mjs`、`tests/world-map/` | 搬移至 FICTIO，儲存邊界需要重構 | 優先沿用既有地圖引擎、Worker、測試、授權聲明與生成器；替換 NEXUS StorageAdapter、附件、同步與 CAS。拆前確認哪些地圖工具其實共用於非創作功能。 |
| `src/components/NexusApp.tsx`、`WorkspaceRoot.tsx`、`WorkspacePane.tsx`、`Sidebar.tsx`、`WorkspaceNavigation.tsx`、`HomeScreen.tsx`、`FeatureOverview.tsx`、`FeatureIcon.tsx`、`src/lib/creationOptions.ts`、`src/lib/types.ts`、`src/lib/i18n.ts` | NEXUS 保留 + 需要重構 | 從 NEXUS 切掉創作路由／選單分支；共用殼層、導覽和型別需保留。 |
| `src/infrastructure/supabase/client.ts`、`src/components/AccountButton.tsx`、`DeleteAccount.tsx`、`AccountSettingsRow.tsx`、`supabase/migrations/20260929_account_deletion.sql` | ORDO Account 共用 + 需要重構 | Auth Client 改接中央 Auth，NEXUS 資料 Client 保留本地資料專案；獨立登出、全產品登出、帳號刪除須明確分層。 |
| `src/lib/StorageAdapter.ts`、`IndexedDBAdapter.ts`、`workspacePersistence.ts`、`syncEngine`、`workspaceSync`、`tests/workspace/` | 未解決依賴不得移除；NEXUS 保留 | 多項非創作功能共用同步、附件、outbox、刪除保護。FICTIO 不搬整套離線同步引擎；僅抽象必要儲存介面。 |
| `src/features/dictionary/`、`src/features/study/`、`src/features/life/`、筆記、附件、公共字典與私人字卡 | NEXUS 保留 | 不受拆分影響。life 子系統已更新至 PR #243 合併後版本，財務週期款項和自訂圖示退場不可由舊快照推論。 |
| `supabase/migrations/*creative*`、`*novel*`、`creation_template*` 及相關資料欄位 | 最終清理階段移除或重構，現階段不得移除 | 先以最新 DB catalog、函式、RLS、資料引用、觸發器、migration ledger 和舊客戶端寫入風險確認。正式移除需單獨 PR 與回復方案。 |
| `.github/workflows/*`、測試設定、`package.json`、部署設定、環境變數 | 需要重構 | NEXUS 與 FICTIO 各自部署；抽離專屬 CI 測試，重用的 workflow／工具需各自持有或明確共享。Creator Studio 暫不歸屬本輪。 |

## 完整路徑稽核範圍

以最新 main tree 遞迴讀取，共 **2,179 個追蹤路徑**；當中 **115 個 Supabase 路徑**、**231 個測試路徑**、**21 個 creation 相關路徑**及 **37 個 worldMap 相關路徑**（正則路徑分組會重疊）。這是路徑清單，不是完整程式語意或資料庫狀態證明。創作路由由單頁 App 內功能分支呈現，不能只搜尋 Next route 目錄判斷不存在。

## 必須補完的拆前稽核

1. 建立最新 NEXUS 資料庫唯讀快照：tables/columns/PK/FK、RLS/policies、functions/SECURITY DEFINER、triggers、views、buckets、cron/extensions；逐項連結至 migration 與程式呼叫點。
2. 對上述創作路徑及所有 importers 執行相依圖，特別確認 StorageAdapter、attachments、pages/workspace transaction receipts/tombstones 的非創作用途。
3. 追蹤建立／刪除角色、小說、世界、範本的 API、RPC、Edge Function、環境變數、OAuth、背景工作、資料匯出及部署。
4. 用安全匯總清單重新核對最新資料量、遺失引用、非創作附件、重複 Google identity 和管理員授權；禁止把 email 當作帳號合併鍵。
5. 逐項分類共用欄位及 FK。任何非創作路徑仍使用的資源標記「未解決依賴不得移除」。

## DB 靜態已知基線（歷史快照，待重查）

前輪 `182675e5...` 報告曾記錄 53 張 public tables、全部開 RLS、31 個直接 references `auth.users` 的 FK、68 條 RLS policies、123 個 public functions。這些數值只屬舊時間點，**不是**最新 2026-12-04 main／現行 NEXUS 資料庫結論；本輪 Supabase 連線目前僅為 FICTIO Organization，需先切換 NEXUS Organization 才能更新。
