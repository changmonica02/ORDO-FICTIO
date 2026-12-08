import {useEffect,useId,useRef,type ReactNode} from 'react';
import FeatureIcon from './FeatureIcon';
import {bindActionMenu,closeActionMenu} from '../../product/action-menu.mjs';

export default function ActionMenu({label,children}:{label:string;children:ReactNode}){
  const id=useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(trigger.current&&panel.current)return bindActionMenu(trigger.current,panel.current);
  },[]);
  return <div className="work-actions">
    <button type="button" ref={trigger} popoverTarget={id} aria-label={label} aria-expanded={false}
      aria-controls={id} className="work-actions-trigger"><FeatureIcon feature="more" size={18}/></button>
    <div ref={panel} id={id} popover="auto" role="group" aria-label={label}
      className="work-actions-menu" onClick={event=>{
        if((event.target as HTMLElement).closest('button:not(:disabled)'))closeActionMenu(panel.current);
      }}>
      {children}
    </div>
  </div>;
}
