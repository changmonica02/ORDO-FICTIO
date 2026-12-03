# POC-01 第二階段驗證紀錄

日期：2026-12-04
基準：cf2dfba2ad2ba709f26b1893470d0f04cdd1aa18

- ORDO-FICTIO ACTIVE_HEALTHY，auth.users 0、public base tables 0，先前暫時 schema 已不存在。
- 新版 publishable 與 legacy anon key 均啟用；未揭露或提交金鑰。
- 依既有 jwt_poc.py 相同內容，本機 PyJWT 2.13.0、cryptography 46.0.4，10/10 通過。僅合成 ES256 token，非 Supabase 原生 HTTP 認證。
- 新增 poc/auth/foreign_key_poc.sql，實際於 ORDO-FICTIO 以交易內臨時 schema 驗證：缺少本地 auth.users 的 UUID 被直接 FK 拒絕；獨立身分映射表可接受相同 UUID，並阻止孤立資料。ROLLBACK 後確認 schema 不存在。此為候選方案，未決定正式外鍵遷移。
- 本機 HTTP 請求 JWKS endpoint 因 DNS 無法解析而失敗（curl exit 6，HTTP 000）；不是 Supabase JWT 拒絕。未建立真實 Auth 測試帳號，未測試原生 token、HTTP RLS、refresh/revoke 或跨專案信任。未取得第二隔離 Supabase 服務。
- 未改動 NEXUS、Auth schema、正式 OAuth 設定或付費資源。下一步需具備網路的隔離測試執行器及測試 Auth 身分，優先採官方 Auth API；不得把管理金鑰寫入 GitHub。M2 仍未完成。
