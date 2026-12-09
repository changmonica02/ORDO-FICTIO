import type {ReactNode} from 'react';
import FeatureIcon from './FeatureIcon';

export type WorkspaceSaveState='saved'|'dirty'|'saving'|'error'|'unavailable';
export function WorkspaceSaveStatus({state,label,workId,detail,retryLabel,onRetry,children}:{state:WorkspaceSaveState;label:string;workId?:string;detail?:string;retryLabel?:string;onRetry?:()=>void;children?:ReactNode}){
 return <div className="shared-save-status">
  <span className="shared-save-label" data-work-sync={workId} data-state={state} title={detail}>{label}</span>
  {retryLabel!==undefined&&<button type="button" className="work-save-retry" hidden={!retryLabel} onClick={onRetry}>{retryLabel}</button>}
  {children}
 </div>;
}

type Props={title:string;backLabel?:string;onBack?:()=>void;disabled?:boolean;center?:ReactNode;actions?:ReactNode};

export default function SharedWorkspaceHeader({title,backLabel='返回作品清單',onBack,disabled=false,center,actions}:Props){
 return <header className="shared-workspace-header work-editor-bar" aria-label="專用工作區">
  <div className="shared-workspace-leading">
   <button type="button" className="shared-workspace-back" aria-label={backLabel} title={backLabel} disabled={disabled} onClick={onBack}><FeatureIcon feature="closeSidebar" size={20}/></button>
   <h1 className="shared-workspace-title" title={title}>{title}</h1>
  </div>
  <div className="shared-workspace-center" role="status">{center}</div>
  <div className="shared-workspace-actions">{actions}</div>
 </header>;
}
