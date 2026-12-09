"use client";
import {WorkspaceSaveStatus,type WorkspaceSaveState} from './SharedWorkspaceHeader';
import {useLanguage} from '../lib/LanguageContext';
export type RegisterMapFlush = (id: string, flush: () => Promise<void>) => () => void;
export function WorldMapSyncStatus({localLabel,localState,cloudState}:{localLabel:string;localState?:WorkspaceSaveState;cloudState?:{status:string;error?:string|null;pendingPushes?:number};warning?:boolean}){
  const {t}=useLanguage();
  const cloudLabel=cloudState?(cloudState.error||cloudState.status==='error'?t('worldMap.syncFailed'):cloudState.status==='syncing'?t('worldMap.syncing'):cloudState.status==='offline'?t('worldMap.offline'):cloudState.pendingPushes? t('worldMap.waitingSync'):cloudState.status==='connected'?t('worldMap.connected'):null):null;
  return <WorkspaceSaveStatus state={localState??'unavailable'} label={localLabel}>
    {cloudLabel&&<span className="shared-save-cloud" role={cloudState?.error||cloudState?.status==='error'?'alert':undefined} data-error={cloudState?.error||cloudState?.status==='error'?true:undefined}>{cloudLabel}</span>}
  </WorkspaceSaveStatus>;
}
