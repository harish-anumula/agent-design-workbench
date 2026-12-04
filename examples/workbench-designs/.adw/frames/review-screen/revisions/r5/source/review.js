'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const q=new URLSearchParams(location.search), modes=['screen','pair','brief'];
const rawMode=q.get('mode')||document.body.dataset.initial,mode=modes.includes(rawMode)?rawMode:'screen';
document.body.dataset.mode=mode;
let selected=q.get('state')==='history'?'r1':'r2',before='r1',after='r2',width=innerWidth<=600?375:960,height=innerWidth<=600?500:550;
let fullContext=false, mobileSide='after';
let pinned=q.get('pin')==='1',kind=null,interaction=null,target=null,notes=[],timer;
const original=Object.fromEntries(all('.poster').map(n=>[n.dataset.rev,n.outerHTML]));
const names={screen:'Selection toolbar',pair:'Compare revisions',brief:'Name the primary action'};
const descriptions={screen:'Inspect the actions available on a selected screen.',pair:'Compare the same selection before and after the toolbar change.',brief:'The selected screen now has a labelled Open action. Copy and feedback stay within reach.'};
$('h1').textContent=names[mode];$('.summary').textContent=mode==='brief'?descriptions[mode]:'';document.title=names[mode]+' · Design Workbench';
$('.jump[href="?mode='+mode+'"]').setAttribute('aria-current','page');
const status=msg=>{clearTimeout(timer);$('#notice').textContent=msg;timer=setTimeout(()=>$('#notice').textContent='',2400)};
const board=()=>all('.panel').filter(n=>!n.hidden);
function focusAvailable(){return mode==='brief'||(mode==='pair'&&innerWidth<=650);}
function show(){
 for(const p of all('.panel')){
 const left=p.dataset.side==='before',v=mode==='pair'?(left?before:after):selected;
 const narrowPair=mode==='pair'&&innerWidth<=650;
 p.hidden=(mode!=='pair'&&left)||(narrowPair&&p.dataset.side!==mobileSide);
 p.querySelector('.sized').innerHTML=original[v];
 p.dataset.revision=v;p.querySelector('strong').textContent=mode==='pair'?(left?'Before':'After'):(mode==='brief'?(v==='r1'?'Before':'After'):'Preview');
 p.querySelector('.version').textContent=v;p.querySelector('.desc').textContent=v==='r1'?'Icon toolbar':'Labelled primary action';
 }
 document.body.dataset.crop=focusAvailable()&&!fullContext?'yes':'no';
 $('#context').hidden=!focusAvailable();$('#context').textContent=fullContext?'Focus component':'Show full screen';
 $('.switcher').hidden=mode==='screen'||(mode==='pair'&&innerWidth>650);
 for(const button of all('[data-view]')){
   const leftButton=button.dataset.view==='r1';button.textContent=(leftButton?'Before · ':'After · ')+(mode==='pair'?(leftButton?before:after):(leftButton?'r1':'r2'));
 }
 $('#pin').hidden=mode!=='pair';$('#pair-edit').hidden=mode!=='pair';$('#revision-label').hidden=mode!=='screen';
 $('#pin').lastChild.textContent=pinned?'Pinned':'Pin comparison';$('#pin').setAttribute('aria-pressed',String(pinned));
 $('.reviewfoot a').hidden=mode==='pair';$('#revision').value=selected==='r1'?'r1':q.get('state')==='history'?'r2':$('#revision').value;
 $('.activity').textContent=mode==='pair'?(pinned?'Pinned · '+before+' / '+after:'Temporary · '+before+' / '+after):mode==='brief'?'selection-toolbar':'selection-toolbar · '+selected;
 all('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(mode==='pair'?((b.dataset.view==='r1')===(mobileSide==='before')):b.dataset.view===selected)));renderNotes();resize();
}
function resize(){
 $('#dim').textContent=width+' × '+height;
 for(const p of board()){
 const stage=p.querySelector('.stage'),mount=p.querySelector('.mount'),box=p.querySelector('.sized'),s=getComputedStyle(stage);
 const availW=stage.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),availH=stage.clientHeight-parseFloat(s.paddingTop)-parseFloat(s.paddingBottom);
 const cropped=focusAvailable()&&!fullContext,fit=$('#zoom').value==='fit';
 const docW=cropped?Math.min(600,availW):width, docH=cropped?Math.min(180,availH):height;
 const scale=cropped?1:fit?Math.min(availW/width,1):Number($('#zoom').value);
 if(fit&&!cropped&&width>600&&innerWidth>650)stage.style.height=Math.round(Math.min(innerHeight*.60,Math.max(340,docH*scale+52)))+'px';
 else stage.style.height='';
 if(scale<=0)continue;
 box.style.width=docW+'px';box.style.height=docH+'px';box.style.transform='scale('+scale+')';
 mount.style.width=docW*scale+'px';mount.style.height=docH*scale+'px';
 }
}
function dialog(type,title,body,submit){
 const d=$('dialog');kind=type;$('#dialog-body').innerHTML='<h2></h2>'+body;$('#dialog-body h2').textContent=title;$('#submit').textContent=submit;
 $('#submit').hidden=!submit;$('#cancel').textContent=type==='pick'?'Close':'Cancel';d.showModal();
}
const op=(v,t,active)=>'<option value="'+v+'"'+(active?' selected':'')+'>'+t+'</option>';
function versions(val){return op('r1','r1 · Icon toolbar',val==='r1')+op('r2','r2 · Labelled action',val==='r2')}
$('#pair-edit').onclick=()=>dialog('pair','Compare revisions','<label>Before<select name="before" class="wb-field">'+versions(before)+'</select></label><label>After<select name="after" class="wb-field">'+versions(after)+'</select></label><p id="error" role="alert"></p>','Compare');
$('#pin').onclick=()=>{pinned=!pinned;const link=new URL(location.href);if(pinned)link.searchParams.set('pin','1');else link.searchParams.delete('pin');link.searchParams.set('before',before);link.searchParams.set('after',after);try{history.replaceState({},'',link)}catch{};show();status(pinned?'Comparison pinned to this link.':'Comparison unpinned.')};
$('#viewport').onclick=()=>{
 dialog('viewport','Preview size','<label>Preset<select name="preset" class="wb-field">'+op('custom','Custom',true)+op('375,812','Phone',false)+op('768,1024','Tablet',false)+op('1280,800','Desktop',false)+'</select></label><label>Width (px)<input class="wb-field" type="number" name="w" min="160" max="4096" value="'+width+'" required></label><label>Height (px)<input class="wb-field" type="number" name="h" min="160" max="4096" value="'+height+'" required></label>','Apply');
 const f=$('dialog form');f.preset.onchange=()=>{if(f.preset.value!=='custom')[f.w.value,f.h.value]=f.preset.value.split(',')};
};
$('#revision').onchange=e=>{selected=e.target.value==='r1'?'r1':'r2';show();status(e.target.value==='live'?'Following the latest revision.':'Showing '+selected+'.')};$('#zoom').onchange=resize;
function begin(which){
 interaction=interaction===which?null:which;document.body.dataset.pick=interaction?'yes':'no';
 if(interaction)status('Select a part of the preview.');else status('Selection cancelled.');
 for(const stage of all('.stage'))stage.setAttribute('aria-label',interaction?'Select a component. Press Enter for the selection toolbar.':'Design preview');
 if(interaction)board()[0].querySelector('.stage').focus();
}
function select(p,node){
 const v=p.dataset.revision,part=node?.closest('.type-tile')?'type-specimen':node?.closest('.swatch')?'color-pairings':'selection-toolbar';
 target={side:p.dataset.side,rev:v,part};
 const which=interaction;interaction=null;document.body.dataset.pick='no';
 if(which==='pick'){dialog('pick','Component reference','<label>Stable ID<input readonly class="wb-field" value="patterns/index.html#'+part+'"></label>','Copy ID');return;}
 dialog('note','Leave feedback','<div class="wb-mono">'+part+' · '+v+'</div><label>Comment<textarea name="text" class="wb-field" rows="4" required></textarea></label>','Add comment');$('textarea').focus()
}
$('#pick').onclick=()=>begin('pick');$('#comment').onclick=()=>{
 if(mode==='brief'){interaction='note';select(board()[0],board()[0].querySelector('.selection-actions'))}
 else begin('note')
};
$('#context').onclick=()=>{fullContext=!fullContext;show()};
for(const p of all('.panel')){const stage=p.querySelector('.stage');stage.onclick=e=>{
 if(interaction){select(p,e.target);return;}
 const act=e.target.closest('[data-act]')?.dataset.act;if(!act)return;
 if(act==='open'){
   if(mode==='brief'){fullContext=!fullContext;show()}
   else{dialog('specimen','Type specimen','<div class="type-tile specimen-dialog"><span>Display</span><strong>Aa<span>.</span></strong><small>Editorial serif</small></div>', '');}
 }else{interaction=act==='copy'?'pick':'note';select(p,e.target);}
};stage.onkeydown=e=>{if(interaction&&e.key==='Enter'){e.preventDefault();select(p,null)}}}
function renderNotes(){const visible=notes.filter(n=>board().some(p=>p.dataset.revision===n.rev));$('#total').textContent=visible.length;const entries=$('#entries');entries.replaceChildren();if(!visible.length){entries.textContent='No feedback on this revision.';return;}for(const n of visible){const a=document.createElement('article'),s=document.createElement('small'),p=document.createElement('p');s.textContent=n.part+' · '+n.rev;p.textContent=n.text;a.append(s,p);entries.append(a);}}
$('#thread').onclick=()=>{$('.thread').hidden=!$('.thread').hidden;resize()};$('#close-thread').onclick=()=>{$('.thread').hidden=true;resize()};
$('dialog form').onsubmit=async e=>{
 e.preventDefault();const f=e.target,d=$('dialog');if(e.submitter.id==='cancel'){d.close();return}
 if(kind==='pair'){if(f.before.value===f.after.value){$('#error').textContent='Choose two different revisions.';return}before=f.before.value;after=f.after.value;pinned=false;const link=new URL(location.href);link.searchParams.delete('pin');link.searchParams.set('before',before);link.searchParams.set('after',after);try{history.replaceState({},'',link)}catch{}}
 if(kind==='viewport'){width=Number(f.w.value);height=Number(f.h.value)}
 if(kind==='note'){if(!f.text.value.trim()){f.text.setCustomValidity('Enter a comment.');f.text.reportValidity();f.text.setCustomValidity('');return}notes.push({...target,text:f.text.value.trim()});$('.thread').hidden=false;status('Feedback added to '+target.rev+'.')}
 if(kind==='pick'){const field=f.querySelector('input');try{await navigator.clipboard.writeText(field.value);status('Component reference copied.')}catch{field.select();status('Copy the selected reference.');return}}
 d.close();show()
};
for(const b of all('[data-view]'))b.onclick=()=>{selected=b.dataset.view;mobileSide=b.dataset.view==='r1'?'before':'after';show()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&interaction){interaction=null;document.body.dataset.pick='no';status('Selection cancelled.')}});
if(q.get('before')==='r2'&&q.get('after')==='r1'){before='r2';after='r1'}
if(q.get('state')==='pinned'){pinned=true}
show();new ResizeObserver(resize).observe($('.panels'));let wasNarrow=innerWidth<=650;
window.addEventListener('resize',()=>{const narrow=innerWidth<=650;if(narrow!==wasNarrow){wasNarrow=narrow;show()}else resize()});
if(q.get('state')==='working'&&mode==='screen'){board()[0].querySelector('.stage').classList.add('wb-live');$('.activity').textContent='Layout agent · Revising the action group';}
// The review host runs prototypes in a sandbox. Local state changes do not require form navigation.
for(const button of ['submit','cancel']){
 const el=document.getElementById(button);
 el.type='button';
 el.onclick=()=>{const form=$('dialog form');if(button==='submit'&&!form.reportValidity())return;form.onsubmit({target:form,submitter:el,preventDefault(){}})};
}
$('dialog form').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input')){e.preventDefault();$('#submit').click();}});
