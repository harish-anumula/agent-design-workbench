'use strict';
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const mode=document.body.dataset.mode, proof=document.body.classList.contains('proof');
const params=new URLSearchParams(location.search);
const state={focus:'selection-toolbar',context:mode==='screen'||(mode==='pair'&&innerWidth>700),left:'r1',right:'r2',side:'right',history:'live',zoom:1,viewport:'auto',pinned:false,notes:[]};
const message=$('#message'),noteBox=$('#composer');let noteOn,noteComponent,toastTimer,focusBeforeNote=null;
for(const a of all('a[href^="?view="]'))a.href=a.getAttribute('href').slice(6)+'.html';
if(location.hash.startsWith('#pair=')){
 const ids=location.hash.slice(6).split('-');
 if(['r1','r2'].includes(ids[0])&&['r1','r2'].includes(ids[1])&&ids[1]!==ids[0]){
  [state.left,state.right]=ids;state.pinned=true;
 }
}
const small=matchMedia('(max-width:700px)');
const svgOpen='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 14 14 4M6 4h8v8"/></svg>';
function notify(text){const o=$('#notice');o.textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>o.textContent='',2200)}
function revision(){return mode==='screen'?(state.history==='live'?'r2':state.history):state[state.side]}
function figure(id,side){
 const figure=document.createElement('article');figure.className='figure'+(side===state.side?' chosen':'');figure.dataset.side=side;
 const context=state.context||state.focus==='screen-canvas';
 figure.innerHTML='<div class="figcaption"><strong></strong><span></span></div><div class="specimen"><div class="ctx"'+(context?'':' hidden')+'><div class="art"><span class="artpack">Field Editions</span></div><h2 class="arttitle">Materials &amp; proportions</h2><span class="specmeta">Foundations / Type specimen</span></div><div class="selwrap" data-revision="'+id+'" data-wb-id="selection-toolbar"><button type="button" class="open" data-action="open" aria-label="Open screen">'+(id==='r2'?'Open screen '+svgOpen:svgOpen)+'</button><span class="sep" aria-hidden="true"></span><button type="button" data-action="copy" aria-label="Copy component ID">Copy</button><button type="button" data-action="note">Comment</button></div></div>';
 figure.querySelector('strong').textContent=(mode==='screen'?'Preview':id===state.left?'Before':'After')+' / '+id;
 figure.querySelector('.figcaption span').textContent=id==='r1'?'Icon only':'Labelled action';
 const payload=figure.querySelector('.specimen');
 const canvas=document.createElement('div'),box=document.createElement('div');
 canvas.className='viewport';box.className='scaled-box';
 payload.replaceWith(canvas);canvas.append(box);box.append(payload);
 return figure;
}
function setText(s,t){const el=$(s);if(el)el.textContent=t}
let observer;
function sizeFigures(){
 for(const canvas of all('.viewport')){
  const natural=state.viewport==='auto'?canvas.clientWidth:Number(state.viewport);
  const scale=Math.min(1,canvas.clientWidth/natural)*state.zoom;
  const item=canvas.querySelector('.specimen'),box=canvas.querySelector('.scaled-box');
  item.style.width=natural+'px';item.style.transform='scale('+scale+')';
  box.style.width=(natural*scale)+'px';box.style.height=Math.ceil(item.offsetHeight*scale)+'px';
 }
}
function draw(){
 if(observer)observer.disconnect();
 const holder=$('#figures'),r=revision();
 if(mode==='pair')holder.replaceChildren(figure(state.left,'left'),figure(state.right,'right'));
 else holder.replaceChildren(figure(r,state.side));
 observer=new ResizeObserver(sizeFigures);for(const c of all('.viewport'))observer.observe(c);sizeFigures();
 setText('#state',mode==='screen'?(state.history==='live'?'Live / r2':'History / '+r):mode==='pair'?(state.pinned?'Pinned':'Temporary')+' / '+state.left+' → '+state.right:'Review / '+r);
 setText('#hash',state.focus);setText('#ref',state.focus);setText('[data-credit]',r);
 if($('#revision'))$('#revision').value=state.history;
 const quick=$('#quickNote');if(quick)quick.textContent='Leave feedback';
 if($('#from')){$('#from').value=state.left;$('#to').value=state.right;}
 for(const btn of all('[data-action="left"],[data-action="right"]')){
  btn.setAttribute('aria-pressed',String(btn.dataset.action===state.side));btn.textContent=btn.dataset.action==='left'?'Before · '+state.left:'After · '+state.right;
 }
 for(const btn of all('[data-action="target"]'))btn.setAttribute('aria-pressed',String(btn.dataset.target===state.focus));
 setText('[data-action="context"]',state.context?'Focus toolbar':'Show full screen');
 setText('[data-action="pin"]',state.pinned?'Unpin comparison':'Pin comparison');
}
function startNote(el){
 focusBeforeNote=el;noteComponent=state.focus;
 noteOn=(el?.closest('.figure')?.dataset.side ? state[el.closest('.figure').dataset.side] : revision());
 noteBox.hidden=false;setText('#noteTarget',state.focus+' · '+noteOn);message.focus();message.scrollIntoView({block:'nearest'});
}
function closeNote(){noteBox.hidden=true;message.value='';message.removeAttribute('aria-invalid');focusBeforeNote?.focus({preventScroll:true})}
function send(){
 const text=message.value.trim();if(!text){message.setAttribute('aria-invalid','true');notify('Write a note first.');message.focus();return;}
 const p=document.createElement('p');p.className='comment';const small=document.createElement('small');small.textContent='You / '+noteOn+' / '+noteComponent;p.append(small,document.createTextNode(text));$('#comments').append(p);closeNote();notify('Note added to '+noteOn);
}
async function copy(){
 const locationId='selection-study/index.html#'+state.focus;
 try{await navigator.clipboard.writeText(locationId);notify('Component ID copied.')}catch{const input=$('#copyref');input.hidden=false;input.value=locationId;input.select();notify('Select and copy the component ID.')}
}
document.addEventListener('click',e=>{
 const el=e.target.closest('[data-action]');if(!el)return;
 switch(el.dataset.action){
 case 'left':case 'right': state.side=el.dataset.action;if(mode==='pair'&&!small.matches)holderFocus(state.side);break;
 case 'context':state.context=!state.context;state.focus=state.context?'screen-canvas':'selection-toolbar';break;
 case 'open':state.context=true;state.focus='screen-canvas';notify('Full screen in view.');break;
 case 'target':state.focus=el.dataset.target;state.context=state.focus==='screen-canvas';break;
 case 'copy':copy();return;
 case 'note':startNote(el);return;
 case 'cancel':closeNote();return;
 case 'send':send();return;
 case 'pin':state.pinned=!state.pinned;location.hash=state.pinned?'pair='+state.left+'-'+state.right:'';notify(state.pinned?'Pinned to this preview URL.':'Comparison unpinned.');break;
 }
 draw();
});
function holderFocus(side){const el=$('[data-side="'+side+'"]');if(el)el.scrollIntoView({block:'nearest',inline:'nearest'})}
$('#viewport').onchange=e=>{state.viewport=e.target.value;draw()};
$('#zoom').onchange=e=>{state.zoom=Number(e.target.value);draw()};
if($('#revision'))$('#revision').onchange=e=>{state.history=e.target.value;draw()};
function changePair(){
 const l=$('#from').value,r=$('#to').value;
 if(l===r){setText('#pairError','Choose two different revisions.');return}
 setText('#pairError','');state.left=l;state.right=r;state.pinned=false;location.hash='';draw();
}
if($('#from')){$('#from').onchange=changePair;$('#to').onchange=changePair}
if($('#query'))$('#query').oninput=e=>{
 const q=e.target.value.toLowerCase().trim();let visible=0;for(const b of all('#targets button')){b.hidden=!b.textContent.toLowerCase().includes(q);if(!b.hidden)visible++}$('.no-match').hidden=Boolean(visible);
};
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!noteBox.hidden){closeNote();return}
 if(e.target===message&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send();return}
 if(proof||e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,select,textarea,button,a'))return;
 if(e.key==='/'){e.preventDefault();$('#query')?.focus()}
 if(e.key.toLowerCase()==='n'){e.preventDefault();startNote($('[data-action="note"]'))}
 if(mode!=='screen'&&(e.key==='1'||e.key==='2')){state.side=e.key==='1'?'left':'right';draw()}
});
small.addEventListener('change',draw);
draw();
