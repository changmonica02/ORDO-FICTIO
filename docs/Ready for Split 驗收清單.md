# Ready for Split 驗收清單

日期：2026-12-04  
**判定：尚未達到 Ready for Split。**

## 最新工程狀態

- NEXUS main：`3987bc947835e2f543539d3dd37cac19a83a0f48`；PR #243 已合併。
- NEXUS Vercel production：`READY`，部署 `dpl_8C4tPt6JeK1baBdNxVZuE9kdXDgp`，與上述 main SHA 相同。
- FICTIO main：`23c01b465a884c3ea03ede198a4b2e71e58f1e22`。
- FICTIO POC branch：`39d35e3945dd11a20ecca4285ac8c1e5834e1739`，Draft PR #1 已建立：[檢視 PR](https://github.com/changmonica02/ORDO-FICTIO/pull/1)。
- FICTIO Vercel project 尚不存在；未部署。
- FICTIO Actions 修正後成功：[run 47254714367](https://github.com/changmonica02/ORDO-FICTIO/actions/runs/47254714367)：10/10 synthetic JWT、7/7 snapshot tests、JWKS HTTP 200 / 1 ES256 key。
- FICTIO Supabase Security/Performance/Health advisors 均無 lints，project issues 空；目前 schema 仍空。

## 已完成

- [x] 查詢 NEXUS/FICTIO 最新 main 與 POC branch SHA；確認 NEXUS PR #243 已合併、FICTIO 無既有開啟 PR。
- [x] 核對既有 Actions 最新已知流程成功：10 項合成 JWT tests 與託管 JWKS HTTP 讀取。
- [x] FICTIO Supabase project、Organization、區域、版本、狀態確認。
- [x] FICTIO DB 查詢 public tables、migrations、Edge Functions 為零；auth user count 為零。
- [x] FICTIO FK 相容性交易測試；schema 已 rollback。
- [x] FICTIO RLS SQL 層 owner 隔離交易測試；schema 已 rollback。
- [x] 以 NEXUS 最新 main 的 Git tree 做路徑盤點並更新拆分清單（非完整 import graph／最新資料庫稽核）。

## 核心未通過／阻塞

- [ ] NEXUS 最新 Supabase schema、migrations、RLS、RPC、Storage 與資料量重新盤點。
- [ ] 中央 Auth 兩位虛擬使用者原生登入、access/refresh、revocation、account disable/delete。
- [ ] 中央 token 對 NEXUS 隔離 Data API/RPC 的跨專案 OIDC/JWKS 驗證。
- [ ] NEXUS FK 與管理員權限的中央 UUID 遷移策略實測。
- [ ] 虛擬 Google Identity/profile/admin/非創作 owner 資料遷移與回復。
- [ ] Google Cloud FICTIO OAuth、Drive API、Picker、真實 Drive 檔案/併發測試。
- [ ] Drive 公開卡匿名完整瀏覽、圖片、撤權與快取行為。
- [ ] 全 NEXUS 逐檔 import/API/DB dependencies、Edge/trigger/Storage/background/env/deploy audit。
- [ ] 基於實際 DB 狀態的 migration 草案、dry-run 與回復演練。
- [ ] FICTIO Auth/Drive/PublicShare contracts 進入程式碼、獨立部署 build/preview 驗收。

## 本輪安全操作紀錄

- NEXUS 正式 DB、帳號、Auth、Google OAuth、部署未更動。
- FICTIO SQL 測試在單一交易內建立臨時物件並 rollback；回傳 `rolled_back=true`。
- 沒有建立第三個 Supabase Project、沒有新增付費資源、沒有提交 secrets、沒有合併 PR。

## 需要使用者操作

1. 將 ChatGPT Supabase 連線切換至 NEXUS Organization `cphfvynqadamolkggpfg`，使 NEXUS 專案 `ekwljqtenrmrijlmscnv` 可供唯讀稽核；完成後本清單再更新。
2. 建立／確認 FICTIO 專用 Google Cloud Project，開啟 Drive API 和 Picker API。
3. 設定 OAuth Consent Screen（External/Testing）、兩名測試使用者、測試來源網域與 redirect URI，建立 FICTIO 專用 OAuth Client 與限制 API 的 Picker key。
4. 若 OAuth credentials 必須由使用者持有，請在 Google/Supabase Dashboard 直接設定，不要貼入聊天或 GitHub；只回報 project/client 已配置與非秘密狀態。
5. 待測試通過後，再提供隔離環境可用的虛擬帳號／一次性測試授權方式；不得提供正式帳號、現有使用者 refresh token 或 service role key。

## 完成判定

只有所有核心未通過項目完成、失敗均有可接受替代架構且已實測、遷移及回復演練通過、NEXUS 非創作回歸通過，並且 draft PR 已供檢視，才能改判 Ready for Split。此版本明確為 **未達成**。
