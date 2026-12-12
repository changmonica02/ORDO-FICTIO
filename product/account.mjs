import {createClient} from '@supabase/supabase-js';
import config from './config.mjs';
import {DriveConnectionError} from './drive.mjs';

const centralAuthOrigin = 'https://ekwljqtenrmrijlmscnv.supabase.co';
const fictioDataOrigin = 'https://nfhhrrszncltxiuwyxty.supabase.co';
const client = config.centralAuthKey ? createClient(centralAuthOrigin, config.centralAuthKey, {
  auth: {flowType: 'pkce', storageKey: 'ordo-fictio-account'},
}) : null;

const resourceRequests=new Map();
const connectionTimeout=15000;
function bounded(promise,message){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new DriveConnectionError('network',message)),connectionTimeout);
  })]).finally(()=>clearTimeout(timer));
}

export const account = {
  enabled:Boolean(client),
  async sessionUser() {
    const {data,error}=await bounded(client.auth.getSession(),'ORDO 登入狀態確認逾時，請重試');
    return error?null:data.session?.user??null;
  },
  async user() {
    if (!client) return null;
    const {data,error} = await bounded(client.auth.getUser(),'ORDO 帳號確認逾時，請重試');
    if (error?.name === 'AuthSessionMissingError') return null;
    if (error) throw error;
    return data.user;
  },
  watch(change) {
    return client?.auth.onAuthStateChange((event,session)=>{
      if (event !== 'INITIAL_SESSION') setTimeout(()=>change(session?.user.id ?? null),0);
    });
  },
  async signIn() {
    if (!client) throw new Error('中央帳號服務尚未設定');
    const {error} = await client.auth.signInWithOAuth({
      provider:'google',options:{redirectTo:location.origin+'/'},
    });
    if (error) throw error;
  },
  async signInWithPassword(email,password) {
    if (!client) throw new Error('中央帳號服務尚未設定');
    const {data,error} = await client.auth.signInWithPassword({email,password});
    if (error) throw new Error('無法登入 ORDO，請確認電子郵件與密碼');
    return data.user;
  },
  async signOut() {
    if (!client) return;
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) throw error;
  },
  async drive(operation,expectedOwner,details={}) {
    const {data,error}=await bounded(client.auth.getSession(),'ORDO 登入狀態確認逾時，請重試');
    if(error || !data.session || data.session.user.id!==expectedOwner)
      throw new DriveConnectionError('session','請重新登入 ORDO');
    let response,result;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),operation==='image_index_probe'?90_000:connectionTimeout);
    try {
      response=await fetch('/api/drive-connection',{
        method:'POST',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json',
          Authorization:'Bearer '+data.session.access_token},body:JSON.stringify({operation,...details}),
      });
      result=await response.json().catch(error=>{if(controller.signal.aborted)throw error;return null;});
    } catch { throw new DriveConnectionError('network',controller.signal.aborted?'Drive 連線確認逾時，請重試；已保留原有設定':'目前無法連到 Drive 服務，已保留原有設定'); }
    finally{clearTimeout(timeout);}
    if(response.ok && result)return result;
    const messages={
      session:'請重新登入 ORDO',
      configuration:'此部署的 Google Drive 設定有誤，已保留原有綁定',
      oauth_client:'Google 拒絕 FICTIO 的 OAuth 用戶端憑證，已保留原有綁定',
      database:'Drive 綁定服務暫時無法使用，請稍後重試',
      oauth_authorization:'Google 無法完成這次授權，已保留原有綁定',
      network:'Google Drive 暫時無法連線，已保留原有設定',
      waiting:'正在其他裝置更新 Google Drive 授權',
      permission:'Google Drive 權限不足，請確認 Google 帳號或管理員的授權設定',
      reauthorize:'原 Google Drive 的授權已失效，請使用原帳號重新授權',
      binding_changed:'Google Drive 綁定已在其他裝置更新',
      interrupted:'Google 授權流程已中斷，已保留原有設定',
      cancelled:'已取消 Google 授權，已保留原有設定',
      account_mismatch:'請用原本綁定的 Google 帳號重新授權',
      same_account:'選取的是目前的 Google 帳號，已保留原有綁定',
      offline_grant:'Google 未提供長期授權，已保留原有設定',
      publication_busy:'正在更新公開角色卡，稍後可再次變更綁定',
      publication_pending:'請先關閉原 Drive 的公開角色卡並完成圖片撤權，再更換或解除綁定',
      account_in_use:'這個 Google Drive 已綁定另一個 ORDO 帳號',
      setup_busy:'正在其他裝置初始化這個 Google Drive',
      image_library:'新帳號的圖片集無法完成初始化，請確認圖片集的資料夾及權限',
    };
    const code=Object.hasOwn(messages,result?.error)?result.error:'network';
    throw Object.assign(new DriveConnectionError(code,messages[code]),result&&Object.hasOwn(result,'binding')?{binding:result.binding}:{});
  },
  async share(operation,slug,{expectedOwner,...details}={}) {
    if (!client) throw new Error('請先登入 ORDO');
    const {data,error} = await client.auth.getSession();
    if (error || !data.session) throw new Error('請重新登入 ORDO');
    if (expectedOwner && data.session.user.id!==expectedOwner) throw new Error('ORDO 帳號已變更');
    const response = await fetch('/api/public-character-card',{
      method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+data.session.access_token},
      body:JSON.stringify({operation,slug,...details}),
    });
    const result = await response.json().catch(()=>null);
    if (response.ok && result && !result.unconfigured) return result;
    const messages = {
      session:'請重新登入 ORDO',
      drive_session:'請重新授權 Google Drive 後重試',
      drive_binding:'此 Drive 已有其他綁定，或原帳號仍有公開卡及待清理的圖片權限',
      drive_missing:'Drive 的角色或圖片已移除，或目前無法存取',
      drive_permission:'圖片的分享權限已變更，請檢查 Drive 後重試',
      drive_anonymous_read:'有圖片無法在未登入的情況下讀取，請檢查 Drive 分享設定',
      drive_invalid_folder:'圖片不在目前帳號已驗證的 FICTIO 圖片集範圍內，請確認圖片集資料夾位置',
      drive_invalid_image:'有圖片已移除或格式不支援公開',
      card_state:'公開狀態已變更，請重新開啟角色卡',
      card_revision:'找不到對應的已儲存版本',
      busy:'目前正在處理分享設定，請稍後重試',
    };
    throw Object.assign(new Error(messages[result?.error] ?? '公開角色卡服務目前無法使用，請稍後重試'),{code:result?.error});
  },
  async resourceList({category,filter='all',q='',id,offset=0}={}) {
    const query=new URLSearchParams({filter,...(category?{category}:{}),...(q?{q}:{}),...(id?{id}:{}),...(offset?{offset:String(offset)}:{})});
    const key=query.toString();
    if(resourceRequests.has(key))return resourceRequests.get(key);
    const task=fetch('/api/fictio-resources?'+query,{cache:'no-store'}).then(async response=>{
      const result=await response.json().catch(()=>null);
      if(!response.ok||!Array.isArray(result))throw new Error('創作資源庫目前無法載入，請稍後重試');
      return result;
    }).finally(()=>resourceRequests.delete(key));
    resourceRequests.set(key,task);
    return task;
  },
  async resourcePreview(id) {
    const response=await fetch('/api/fictio-resources?'+new URLSearchParams({id,preview:'structure'}),{cache:'no-store'});
    if(!response.ok)throw new Error(response.status===404?'目前沒有可預覽的發布版本':'無法載入資源預覽，請重試');
    const result=await response.json();
    if(!result?.payload)throw new Error('無法辨識目前的發布版本');
    return result;
  },
  async resource(operation,payload={}, {expectedOwner}={}) {
    if(!client)throw new Error('請先登入 ORDO 帳號');
    const {data,error}=await client.auth.getSession();
    if(error||!data.session)throw new Error('請重新登入 ORDO');
    if(expectedOwner&&data.session.user.id!==expectedOwner)throw new Error('ORDO 帳號已變更');
    const response=await fetch('/api/fictio-resources',{
      method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
      body:JSON.stringify({operation,payload}),
    });
    const result=await response.json().catch(()=>null);
    if(response.ok)return result;
    const messages={session:'請重新登入 ORDO',unavailable:'創作資源庫服務目前無法使用',
      forbidden:'此管理操作僅限資源庫管理員',conflict:'草稿已在其他位置更新，請重新載入後再試',
      not_found:'找不到此投稿或它目前無法使用',duplicate:'你已檢舉過此投稿',
      confirmation:'請再次確認永久刪除操作'};
    throw new Error(messages[result?.error]??'創作資源庫操作失敗，請檢查內容後重試');
  },
  async publicCard(slug) {
    if (!/^[a-z0-9-]{12,80}$/.test(slug)) return null;
    if(!config.authKey)throw new Error('此部署尚未設定公開角色卡讀取服務');
    const url=new URL('/rest/v1/rpc/read_public_character_card',fictioDataOrigin);
    const response=await fetch(url,{method:'POST',headers:{apikey:config.authKey,'Content-Type':'application/json'},
      body:JSON.stringify({card_slug:slug}),cache:'no-store'});
    if(!response.ok) throw new Error('公開角色卡目前無法讀取');
    return response.json();
  },
};

