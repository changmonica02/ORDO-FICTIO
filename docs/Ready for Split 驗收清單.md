# Ready for Split 驗收清單

日期：2026-12-04  
**判定：尚未達到 Ready for Split。**

## 最新工程狀態

- NEXUS main：`3987bc947835e2f543539d3dd37cac19a83a0f48`；PR #243 已合併。
- NEXUS Vercel production：`READY`，部署 `dpl_8C4tPt6JeK1baBdNxVZuE9kdXDgp`，與上述 main SHA 相同。
- FICTIO main：`23c01b465a884c3ea03ede198a4b2e71e58f1e22`。
- FICTIO POC branch：`8cb81a9197d362cdb4896f2098d87a510ef495b4`；Draft PR #1 仍開啟：[檢視 PR](https://github.com/changmonica02/ORDO-FICTIO/pull/1)。
- FICTIO Vercel project `ordo-fictio-poc` 已建立；最新 deployment `dpl_F6SGayAWhc4D9qxtF2j9tqD44umq` READY，匿名 HTTPS GET HTTP 200。SSO/password protection 均關閉；[開啟測試站](https://ordo-fictio-poc.vercel.app)。目前僅驗證網站公開可達，未驗 Google Drive 或公開角色卡資料。
- 已知 Actions [run 47255090520](https://github.com/changmonica02/ORDO-FICTIO/actions/runs/47255090520) 成功（合成 JWT、snapshot、JWKS）。POC 程式碼與 JavaScript syntax check 對應 Actions [47263222852](https://github.com/changmonica02/ORDO-FICTIO/actions/runs/47263222852) 成功；文件同步 CI [run 47263504929](https://github.com/changmonica02/ORDO-FICTIO/actions/runs/47263504929) 成功；本清單更新後的最新 run 以 PR Checks 為準。
- Supabase connector 現在只列出 NEXUS；查詢 FICTIO ref `nfhhrrszncltxiuwyxty` 回覆權限不足，不能重新確認其現況。先前 rollback SQL 測試與 schema 空狀態是前次證據，不代表本輪新查。

## 已完成

- [x] 查詢 NEXUS/FICTIO 最新 main 與 POC branch SHA；確認 NEXUS PR #243 已合併、FICTIO 無既有開啟 PR。
- [x] 核對既有 Actions 最新已知流程成功：10 項合成 JWT tests 與託管 JWKS HTTP 讀取。
- [x] FICTIO Supabase project、Organization、區域、版本、狀態確認。
- [x] FICTIO DB 查詢 public tables、migrations、Edge Functions 為零；auth user count 為零。
- [x] FICTIO FK 相容性交易測試；schema 已 rollback。
- [x] FICTIO RLS SQL 層 owner 隔離交易測試；schema 已 rollback。
- [x] 唯讀重查 NEXUS DB：53 張 public tables、合計估算 112,854 列，53/53 啟用 RLS；59 migrations，最新 `20261204022003 life_retire_custom_icons_20261203162753`；Edge Functions 0；auth.users 5。這不涵蓋完整觸發器／RPC／Storage policy 或逐檔 import graph。
- [x] 唯讀查 NEXUS advisors/issues：5 warnings、3 info，含 leaked password protection 關閉與 11 條 RLS initplan 效能提示；未改設定。
- [x] 建立獨立匿名可達的 Vercel POC 網站與 Google Drive/Pickers 測試頁。

## 核心未通過／阻塞

- [ ] NEXUS trigger/RPC/View/Storage policies 與逐檔依賴路徑尚未完整稽核；已完成 tables/migrations/Edge Functions/row counts 的唯讀抽查。
- [ ] 中央 Auth 兩位虛擬使用者原生登入、access/refresh、revocation、account disable/delete。
- [ ] 中央 token 對 NEXUS 隔離 Data API/RPC 的跨專案 OIDC/JWKS 驗證。
- [ ] NEXUS FK 與管理員權限的中央 UUID 遷移策略實測。
- [ ] 虛擬 Google Identity/profile/admin/非創作 owner 資料遷移與回復。
- [ ] Google Cloud FICTIO OAuth、Drive API、Picker、真實 Drive 檔案/併發測試。
- [ ] Drive 公開卡匿名完整瀏覽、圖片、撤權與快取行為。
- [ ] 全 NEXUS 逐檔 import/API/DB dependencies、Edge/trigger/Storage/background/env/deploy audit。
- [ ] 基於實際 DB 狀態的 migration 草案、dry-run 與回復演練。
- [ ] POC 網站已提供中央登入、跨 project REST/RPC、local/global 登出後殘效、匿名快照與圖片測試入口；FICTIO Auth/Drive/PublicShare contracts 尚未完整落入產品程式碼，雲端 E2E 未執行。

## 本輪安全操作紀錄

- NEXUS 正式 DB、帳號、Auth、Google OAuth、部署未更動。
- FICTIO SQL 測試在單一交易內建立臨時物件並 rollback；回傳 `rolled_back=true`。
- 沒有建立第三個 Supabase Project、沒有新增付費資源、沒有提交 secrets、沒有合併 PR。

## 需要使用者操作

1. 將 ChatGPT Supabase 連線切換至 NEXUS Organization `cphfvynqadamolkggpfg`，使 NEXUS 專案 `ekwljqtenrmrijlmscnv` 可供唯讀稽核；完成後本清單再更新。
2. Google Cloud 基本設定已完成。請在 `ordo-fictio` 專案既有 FICTIO Web OAuth Client 加上 `https://ordo-fictio-poc.vercel.app`、`https://ordo-fictio-poc-lalala16.vercel.app`、`http://localhost:3000` 的 Authorized JavaScript origins；此 Token Model 不用 redirect URI，也不需 Client Secret。
3. 既有 Picker API Key 的 Website restrictions 加上上述兩個 Vercel 網域、`http://localhost:3000/*`、`https://docs.google.com/*`；API restrictions 允許 Google Picker API 與 Google Drive API。Google Auth Platform → Data Access 加入 `drive.appdata` 與 `drive.file` scopes，並將實際測試帳號列為 test user。完整設定值見 `docs/2026-12-04 端對端驗收增補紀錄.md`。
4. Supabase 工具目前只連到 NEXUS。請切換/授權 ORDO-FICTIO Supabase Organization `xehmgkfpbtkywwtofvqn`，讓 ref `nfhhrrszncltxiuwyxty` 可讀；不需提供任何 key 或 token。
5. 完成 origins/scopes 後，使用者須在 POC 頁親自登入 Google 測試帳號並授權。測試僅用測試帳號和虛擬素材；不要提供 Client Secret、Refresh Token、Service Role Key。

## 完成判定

只有所有核心未通過項目完成、失敗均有可接受替代架構且已實測、遷移及回復演練通過、NEXUS 非創作回歸通過，並且 draft PR 已供檢視，才能改判 Ready for Split。此版本明確為 **未達成**。
