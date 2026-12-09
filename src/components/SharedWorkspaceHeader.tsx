import type {ReactNode} from 'react';

type Props={title:string;backLabel?:string;onBack?:()=>void;disabled?:boolean;center?:ReactNode;actions?:ReactNode};

export default function SharedWorkspaceHeader({title,backLabel='返回作品清單',onBack,disabled=false,center,actions}:Props){
 return <header className="shared-workspace-header work-editor-bar" aria-label="專用工作區">
  <div className="shared-workspace-leading">
   <button type="button" className="shared-workspace-back" aria-label={backLabel} title={backLabel} disabled={disabled} onClick={onBack}><span aria-hidden="true">←</span></button>
   <h1 className="shared-workspace-title" title={title}>{title}</h1>
  </div>
  <div className="shared-workspace-center" role="status">{center}</div>
  <div className="shared-workspace-actions">{actions}</div>
 </header>;
}
