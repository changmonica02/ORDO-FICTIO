import {mapStatusMessages,type Language} from './i18n';

export function useLanguage(){
 return {language:'zh-TW' as Language,t:(key:keyof typeof mapStatusMessages)=>mapStatusMessages[key]};
}
