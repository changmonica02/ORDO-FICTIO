# POC-01 中央帳號完整驗證報告

日期：2026-12-04（台灣時間）  
程式基準：`poc/auth-local-integration`，既有提交 `ba1415875e8a7043ff6b7e5c5b9bac7423bf5bda`；本文件所屬提交以分支最新紀錄為準。

## 結果摘要

**POC-01 未通過完整端對端驗收，不能據此標記 Ready for Split。** 已完成合成 JWT 驗證、讀取託管 JWKS，以及在 FICTIO 專案以回滾交易驗證外鍵與 RLS 原則；尚未建立原生 Auth 測試帳號，也未執行跨專案 HTTP Data API、Auth 遷移、Google 登入或生命週期測試。

| 範圍 | 結果 | 證據／界線 |
| --- | --- | --- |
| 合成 ES256 Claims | 通過 10/10 | GitHub Actions `ORDO Auth POC`：錯簽章、Issuer、Audience、到期、Role、UUID、缺 Claim、錯誤演算法均拒絕。這是本機合成金鑰，不是 Supabase 核發 token。 |
| FICTIO JWKS | 通過讀取 | Actions 對託管 `/.well-known/jwks.json` 收到 HTTP 200。公開金鑰清單可讀不代表接收端已信任該 Issuer。 |
| 直接 Auth FK | 通過拒絕案例 | 實際 FICTIO PostgreSQL 17.12 暫存 schema：不在當地 `auth.users` 的中央 UUID 無法插入直接 FK 子表。 |
| 中央身分映射 FK | 通過候選案例 | 同一交易內，先建立映射列再接受 UUID；刪除被引用身分會被 FK 拒絕。交易回滾後 schema 不存在。此為相容性證據，不是正式遷移決策。 |
| SQL 層 RLS 隔離 | 通過 4 項斷言 | 在 FICTIO 交易內建立強制 RLS 臨時表，以測試 UUID 注入 Supabase claims 設定，驗證 A 看不到／不能更新 B 的列，且不能偽造 B 的 owner 寫入；交易已回滾。這不驗證 JWT 簽章或 HTTP/API 閘道。 |
| 真實登入、Refresh／撤銷 | 未測 | 尚未建立隔離的 Auth A、B 測試使用者；不得拿正式帳號代替。 |
| 跨專案 Data API／RPC | 未測 | 尚未由中央 Auth 核發 token 呼叫 NEXUS Data API，也未驗證受信任 OIDC 設定、RLS、RPC 及 Storage。 |
| Google Identity 與管理員遷移 | 未測 | NEXUS 正式 Organization 尚未連線；本輪未讀取或匯出正式使用者。 |
| 登出與刪除生命週期 | 未測 | Access／Refresh token 撤銷和到期行為未以真實會話測試。 |

## 本輪 CI 結果（修正後）

最新 GitHub Actions：[`ORDO Auth POC` run 47254963552](https://github.com/changmonica02/ORDO-FICTIO/actions/runs/47254963552)，驗證提交 `54396377011a175932edc5e801ecbf86a3d1497e`，整體成功。

- 合成 JWT：10/10 通過。
- 身分快照比對器：7/7 通過（UUID 缺漏、subject/email/admin 差異、重複 subject、輸出隱私）。
- Hosted JWKS：HTTP 200，1 把 ES256 公開金鑰。
- CI 不含原生 Auth 登入、跨專案 HTTP Data API/RLS/RPC、Google OAuth 或 Drive 測試。

新增快照比較測試第一次執行曾因「matched_user_ids」計數誤列為失敗而失敗；已修正為只評估 blocker 欄位，並在上述 run 全部通過。

## 環境紀錄

- ORDO-FICTIO Supabase：`nfhhrrszncltxiuwyxty`，Organization `xehmgkfpbtkywwtofvqn`，東京、Free、ACTIVE_HEALTHY、PostgreSQL 17.12。
- 查詢當下：`auth.users=0`、`public` tables=0、migration ledger=0、Edge Functions=0。SQL 測試使用獨立臨時物件，並確認回滾。
- ChatGPT Supabase 連線目前只看到 ORDO-FICTIO；尚未重新檢視 NEXUS 專案狀態及最新 migration ledger。
- 本輪沒有建立 Supabase 專案、測試帳號或付費服務，也沒有變更正式 OAuth。

## 技術判讀

Supabase 官方 Third-party Auth 支援符合 OIDC Discovery、非對稱 JWT、`kid`、`role=authenticated` 的自訂 OIDC 發行者；文件列示 Free 方案每月含 50,000 Third-party MAU 額度，超額費率及實際帳戶計價須在設定前再次確認。這讓「ORDO-FICTIO 發行中央 token、NEXUS 驗證該 Issuer」成為可驗證候選，但不是已通過方案。Supabase 會定期更新外部簽章金鑰，金鑰輪替可有最長約 30 分鐘同步延遲；Supabase Auth 目前不能停用。NEXUS 原有直接參照 `auth.users` 的外鍵會拒絕沒有本地對應列的中央 UUID，需決定保留不可登入的相容身分列或調整外鍵至中央身分映射後，逐項演練。

因此目前採取的工程立場是：**優先實測方案 B，不批准正式切換**。需先完成隔離雙專案 token／Data API/RLS/RPC 測試、Auth／Google identity 虛擬遷移與回復演練，再確認是否需保留 NEXUS shadow auth rows 或改外鍵。不能以本地 JWT 測試替代。

## 後續通過門檻

1. 使用兩個虛擬使用者 A、B，在隔離測試環境登入中央 Auth，驗證核發、更新、登出及撤銷。
2. 確認中央 OIDC discovery、JWKS、簽章 `kid`、Issuer、Audience、Subject、Role、到期和錯誤 token 拒絕。
3. 將 A、B token 實際送至隔離 NEXUS Data API，測試 CRUD、RPC、RLS、管理員限制與跨帳號拒絕。
4. 使用虛擬 Google identities 驗證 UUID、Google provider subject、profile、管理員權限及非創作資料擁有者比對。
5. 測試停用、Access Token 殘餘有效期、Refresh Token 撤銷及跨產品刪除策略。
6. 記錄測試專案 ref、Action run、HTTP 結果、DB 回滾證據；不得記錄 token 或秘密金鑰。

## 官方技術依據

- [Supabase Third-party Auth 概觀](https://supabase.com/docs/guides/auth/third-party/overview)
- [Supabase Custom OIDC](https://supabase.com/docs/guides/auth/third-party/custom-oidc)
- [Supabase JWT 指南](https://supabase.com/docs/guides/auth/jwts)
- [Supabase OAuth 2.1 Server](https://supabase.com/docs/guides/auth/oauth-server)
