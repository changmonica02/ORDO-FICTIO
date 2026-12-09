export function dialogHeader(title,close,{icon,closeText='關閉'}={}){
  const header=document.createElement('div');
  header.className='interface-dialog-header';
  const heading=document.createElement('h2');
  heading.textContent=title;
  const dismiss=document.createElement('button');
  dismiss.type='button';
  dismiss.className='interface-icon-button';
  dismiss.setAttribute('aria-label',closeText);
  dismiss.title=closeText;
  dismiss.textContent=icon?'':'×';
  dismiss.onclick=close;
  icon?.(dismiss,'close');
  header.append(heading,dismiss);
  return header;
}

export function outlinedField(title,field){
  const label=document.createElement('label');
  label.className='interface-outlined-field';
  const legend=document.createElement('span');
  legend.className='interface-field-legend';
  legend.textContent=title;
  label.append(legend,field);
  return label;
}

export function searchField(input,{icon}={}){
  const shell=document.createElement('div');
  shell.className='interface-search';
  icon?.(shell,'search');
  shell.append(input);
  return shell;
}

export function segmentedControl(label,options,value,onChange,{icon}={}){
  const group=document.createElement('div');
  group.className='interface-segments';
  group.setAttribute('role','group');
  group.setAttribute('aria-label',label);
  const buttons=options.map(([key,name,glyph])=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=glyph&&icon?'':name;
    button.title=name;
    button.setAttribute('aria-label',name);
    button.setAttribute('aria-pressed',String(key===value));
    if(glyph)icon?.(button,glyph);
    button.onclick=()=>{
      for(const control of buttons)control.setAttribute('aria-pressed',String(control===button));
      onChange(key);
    };
    return button;
  });
  group.append(...buttons);
  return group;
}

export function choiceContent(button,title,description,glyph,icon){
  const mark=document.createElement('span');
  mark.className='interface-choice-icon';
  icon?.(mark,glyph);
  const text=document.createElement('span');
  const label=document.createElement('strong');
  const detail=document.createElement('small');
  label.textContent=title;detail.textContent=description;
  text.append(label,detail);
  const next=document.createElement('span');
  next.className='interface-choice-next';
  icon?.(next,'next');
  button.append(mark,text,next);
  return button;
}

export function showInterfaceDialog(dialog){
  const viewport=window.visualViewport;
  const adjust=()=>{
    if(!viewport||viewport.scale!==1)return;
    const constrained=window.innerHeight-viewport.height>120;
    dialog.toggleAttribute('data-keyboard-viewport',constrained);
    if(!constrained)return;
    dialog.style.setProperty('--dialog-viewport-height',viewport.height+'px');
    dialog.style.setProperty('--dialog-viewport-top',viewport.offsetTop+'px');
    const active=document.activeElement;
    if(dialog.contains(active)&&active?.matches('input,textarea,select')&&
      active.getBoundingClientRect().bottom>viewport.height+viewport.offsetTop-16)
      active.scrollIntoView({block:'nearest'});
  };
  viewport?.addEventListener('resize',adjust);
  viewport?.addEventListener('scroll',adjust);
  dialog.addEventListener('close',()=>{
    viewport?.removeEventListener('resize',adjust);
    viewport?.removeEventListener('scroll',adjust);
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
  adjust();
}


export function overviewHeading(title,{action}={}){
  const heading=document.createElement('div');
  heading.className='shared-overview-heading work-overview-heading';
  const label=document.createElement('h1');label.textContent=title;
  heading.append(label);
  if(action){const slot=document.createElement('div');slot.className='shared-overview-primary';slot.append(action);heading.append(slot);}
  return heading;
}

export function overviewToolbar({primary=[],view}={}){
  const toolbar=document.createElement('div');toolbar.className='shared-overview-toolbar';
  const controls=document.createElement('div');controls.className='shared-overview-controls';
  controls.append(...primary.filter(Boolean));
  const display=document.createElement('div');display.className='shared-overview-view';
  if(view)display.append(view);
  toolbar.append(controls,display);
  return toolbar;
}

export function overviewPage(title,{action,search,toolbar,content,className=''}={}){
  const page=document.createElement('section');page.className=('shared-overview '+className).trim();
  page.append(overviewHeading(title,{action}));
  if(search)page.append(search);
  if(toolbar)page.append(toolbar);
  if(content)page.append(content);
  return page;
}

export function overviewCard({open,cover,title,date,more,className=''}={}){
  const row=document.createElement('div');row.className=('work-list-row shared-overview-card '+className).trim();
  open.classList.add('work-list-link');
  if(cover)open.append(cover);
  const caption=document.createElement('span');caption.className='work-card-caption';
  const name=document.createElement('strong');name.textContent=title;caption.append(name);
  const metadata=document.createElement('small');metadata.textContent=date??'';if(date)caption.append(metadata);
  open.append(caption);
  row.append(open);
  if(more){more.classList.add('work-list-more');row.append(more);}
  return row;
}

export function overviewStatus(kind,message,{action,icon,detail}={}){
  const state=document.createElement('div');state.className='work-overview-empty shared-overview-state';
  state.dataset.state=kind;
  if(kind!=='empty')state.setAttribute('role',kind==='error'?'alert':'status');
  if(kind==='empty'&&icon)icon(state,'inbox');
  const text=document.createElement('p');text.textContent=message;state.append(text);
  if(detail){const hint=document.createElement('small');hint.textContent=detail;state.append(hint);}
  if(action)state.append(action);
  return state;
}
