import {createClient} from '@supabase/supabase-js';
import config from './config.mjs';

const centralAuthOrigin = 'https://ekwljqtenrmrijlmscnv.supabase.co';
const fictioDataOrigin = 'https://nfhhrrszncltxiuwyxty.supabase.co';
const client = config.centralAuthKey ? createClient(centralAuthOrigin, config.centralAuthKey, {
  auth: {flowType: 'pkce', storageKey: 'ordo-fictio-account'},
}) : null;

export const account = {
  enabled:Boolean(client),
  async user() {
    if (!client) return null;
    const {data,error} = await client.auth.getUser();
    if (error?.name === 'AuthSessionMissingError') return null;
    if (error) throw error;
    return data.user;
  },
  async signIn() {
    if (!client) throw new Error('中央帳號服務尚未設定');
    const {error} = await client.auth.signInWithOAuth({
      provider:'google',options:{redirectTo:location.origin+'/'},
    });
    if (error) throw error;
  },
  async signOut() {
    if (!client) return;
    const {error} = await client.auth.signOut({scope:'local'});
    if (error) throw error;
  },
  async publicCard(slug) {
    if (!config.authKey || !/^[a-z0-9-]{12,80}$/.test(slug)) return null;
    const url=new URL('/rest/v1/rpc/read_public_character_card',fictioDataOrigin);
    const response=await fetch(url,{method:'POST',headers:{apikey:config.authKey,'Content-Type':'application/json'},
      body:JSON.stringify({card_slug:slug}),cache:'no-store'});
    if(!response.ok) throw new Error('公開角色卡目前無法讀取');
    return response.json();
  },
};
