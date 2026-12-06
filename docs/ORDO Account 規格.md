# ORDO Account 規格

## 已確認要求
現有 NEXUS 帳號直接成為 ORDO 帳號，保留 UUID、Google 登入身分、既有登入方式及非創作資料與權限；不得要求重新註冊，不得以電子郵件字串直接推定身分相同。各 App 可獨立顯示自己的登入介面並管理登入工作階段；共用 Google 登入及中央身分。跨 App 自動登入不是必要功能；單一產品登出不應連帶登出其他產品。帳號刪除與產品資料刪除必須區分。

## Google Drive 授權
Google 身分登入與 Drive 資料存取是兩種獨立授權。每個 ORDO 帳號綁定一個 Drive，登入 Google 帳號與儲存 Google 帳號可以不同。FICTIO 正式創作使用必須綁定 Drive。更換帳號支援重新綁定，不自動遷移、不覆寫目的地資料；先確認未儲存內容及新帳號既有資料。是否允許同一 Drive 綁多個 ORDO 帳號尚未明確確認，實作前須防止所有權衝突，不得默認合併。登出清除工作階段與敏感快取；未儲存草稿須先保護。解除 Drive 授權不應刪除創作檔案或 ORDO 帳號。

## 技術候選與驗證
優先評估沿用原 Supabase Auth、Google OAuth Client、auth.users、auth.identities；原專案是否改為 ORDO＋FICTIO 取決於稽核。保留原 UUID 與穩定帳號對應。跨專案認證可評估原生 OIDC 或受控 API／憑證交換；不得假設另一專案 JWT 自動有效。驗證 issuer、簽章、audience、期限、撤銷、使用者對應及資料列權限。NEXUS 現有 auth.users 外鍵、RLS、RPC、Storage 及管理員授權必須逐項驗證。不得在前端暴露 service role、OAuth secret 或其他帳號憑證。Google OAuth 品牌與 redirect URI 變更須驗證原登入不中斷。Drive Token 按使用者隔離、安全保存，公開訪客不得取得私人 Token。

## 驗收
既有 Google 帳號登入兩產品後對應同一 ORDO 身分，NEXUS 既有資料不遺失；不同帳號無法讀寫彼此資料；單獨登出、授權失效與重新授權正常；匿名訪客只能存取已公開角色卡，不得取得帳號或私人資料。
