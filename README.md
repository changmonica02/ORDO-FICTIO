# ORDO — FICTIO

FICTIO 是 ORDO 旗下獨立創作 App，與 NEXUS 平行，共用 ORDO Account，不互相依賴。私人創作以使用者的 Google Drive 為正式資料來源，支援完整角色卡的公開唯讀分享。

## 集中產品文件

ORDO-DOCS 為正式產品規格、共用工程準則、交接與歷史的主要維護位置。本儲存庫保留安裝、建置、測試、程式操作及必要授權說明；不另維護平行正式規格。

- [ORDO-DOCS 根目錄](https://github.com/changmonica02/ORDO-DOCS)
- [產品正式規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/FICTIO/README.md)
- [產品 Handoff](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/handoff%E4%BA%A4%E6%8E%A5.md#fictio)
- 共用必看文件：[文件規範](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/docs%E6%96%87%E4%BB%B6%E8%A6%8F%E7%AF%84.md)、[AI 實作準則](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/ai%E5%AF%A6%E4%BD%9C%E6%BA%96%E5%89%87.md)、[共用交接](https://github.com/changmonica02/ORDO-DOCS/blob/main/%EF%BC%88%E5%BF%85%E7%9C%8B%EF%BC%89%E6%93%8D%E4%BD%9C%E8%A6%8F%E7%AF%84%E8%88%87%E6%B5%81%E7%A8%8B/handoff%E4%BA%A4%E6%8E%A5.md)

依 AI 實作準則選擇必要閱讀範圍；交接資訊不構成實作、合併、部署或資料操作授權。

## 歷史規格基準（2026-12-03，僅供追溯）

以下保留原規格與技術驗證入口供追溯；現行要求以 ORDO-DOCS 為準，舊資料處置紀錄不構成新增刪除授權。文件不代表功能已完成。

- [ORDO 生態系規格](docs/ORDO%20生態系規格.md)
- [ORDO Account 規格](docs/ORDO%20Account%20規格.md)
- [產品拆分與遷移規格](docs/產品拆分與遷移規格.md)
- [FICTIO 產品規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/FICTIO/規格/產品規格.md)
- [FICTIO 角色卡規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/FICTIO/規格/角色卡.md)
- [FICTIO Google Drive 規格](https://github.com/changmonica02/ORDO-DOCS/blob/main/FICTIO/規格/Google%20Drive.md)
- [FICTIO 技術架構](docs/FICTIO%20技術架構.md)
- [實作里程碑與驗收規格](docs/實作里程碑與驗收規格.md)

## 狀態與優先順序

已確認的產品要求優先於技術提案；待驗證項目不得宣稱已實作。先執行規格建立、既有系統稽核及關鍵技術驗證；正式資料遷移、刪除及部署切換須另外依驗收流程執行。多人跑團為已確認的未來產品方向，但本輪不設計或實作其技術架構。

## 稽核與技術驗證

- [M1–M2 第一輪稽核與可行性驗證報告](docs/M1-M2%20第一輪稽核與可行性驗證報告.md)：2026-12-03 正式環境唯讀盤點、官方文件驗證、遷移候選與未完成實測。M1/M2 尚未全部通過，不得據此切換正式環境。
