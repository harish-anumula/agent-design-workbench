'use strict';
const parts=window.WB_PARTS;
const directions=['studio','proof','console'];
const dirNames={studio:'Studio',proof:'Proof',console:'Console'};
const query=new URLSearchParams(location.search);
const part=parts.find(p=>p.id===document.body.dataset.part)||parts[0];
const statePick=document.querySelector('#state'),dirPick=document.querySelector('#direction'),nav=document.querySelector('.part-nav'),q=document.querySelector('#search');
document.querySelector('.title').textContent=part.title;
document.querySelector('.area').textContent=part.group;
document.querySelector('#source').textContent=part.source;
document.title=part.title+' · Component catalogue';
const onIndex=document.body.dataset.index==='yes';
const prefix=onIndex?'parts/':'';
function href(p){const filters=new URLSearchParams();if(dirPick.value!=='all')filters.set('direction',dirPick.value);const suffix=filters.toString();return prefix+p.id+'.html'+(suffix?'?'+suffix:'')}
for(const st of part.states){const title=String(st).replace(/[-_]/g,' ');statePick.add(new Option(title[0].toUpperCase()+title.slice(1),st))}
if(part.states.includes(query.get('state')))statePick.value=query.get('state');
if(directions.includes(query.get('direction')))dirPick.value=query.get('direction');
function drawNav(){const filtered=parts.filter(p=>(p.title+' '+p.group+' '+p.id+' '+p.states.join(' ')).toLowerCase().includes(q.value.trim().toLowerCase()));nav.replaceChildren();for(const group of [...new Set(filtered.map(p=>p.group))]){const h=document.createElement('h2');h.textContent=group;nav.append(h);for(const p of filtered.filter(p=>p.group===group)){const a=document.createElement('a');a.textContent=p.title;a.href=href(p);if(p.id===part.id)a.setAttribute('aria-current','page');nav.append(a)}}document.querySelector('#nofind').hidden=!!filtered.length;document.querySelector('.part-tally').textContent=filtered.length+' of '+parts.length+' parts'}
const partStyles=`
*,*::before,*::after{box-sizing:border-box} :host{display:block;color:var(--ink);min-width:0;font-family:var(--sans);font-size:14px;line-height:1.45;background:var(--paper);border:1px solid var(--line);border-radius:7px;overflow-wrap:anywhere} .sandbox{min-height:180px;padding:clamp(10px,1.2vw,20px);color:var(--ink);background:var(--paper);border-radius:inherit} .sandbox *{max-width:100%}h1,h2,h3,p{margin:.4em 0 .7em}p{line-height:1.45}button,input,select,textarea{font:inherit;color:inherit}button,select,summary{cursor:pointer}button,.button{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:5px;padding:6px 10px;min-height:33px}button:disabled{opacity:.5;cursor:default}button.primary,button[aria-pressed=true]{background:var(--accent);color:var(--on-accent,#fff);border-color:var(--accent)}:host([data-dir=console]){--on-accent:#102623}.panel,.card{background:var(--surface);border:1px solid var(--line);padding:10px;border-radius:6px}input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-radius:4px;padding:6px;min-width:0;max-width:100%}textarea{width:100%;resize:vertical}a{color:var(--accent)}.row,.bar,.controls{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.label,label,.kicker{font-size:12px}.kicker{font-weight:650;color:var(--muted)}.token,kbd,code,.readout{font:12px var(--mono)}.token,kbd{padding:2px 5px;background:var(--wash);border-radius:3px}.preview-mini{margin:10px 0;background:var(--surface);padding:12px;border:1px solid var(--line);border-radius:4px}.preview-mini span{display:block;background:var(--line);height:3px;width:52%;margin:6px 0}.preview-mini span+span{width:30%}.event,.feedback{display:block;font-size:12px;color:var(--muted);margin:5px 0}.margin-notes{border-top:1px solid var(--accent);padding-top:9px}.proof-sheet .preview-mini b{font:22px var(--serif)}.console-split{display:grid;gap:8px}.type-display{font-size:30px;letter-spacing:-.05em}.type-heading{font-weight:650;font-size:21px}.type-code{font:14px var(--mono)}.space-sample{display:flex;align-items:center}.space-sample i{width:20px;height:27px;background:var(--accent)}.focus-spec,:focus-visible{outline:2px solid var(--accent);outline-offset:2px}.detail{padding:10px;border-left:2px solid var(--accent)}dialog{width:min(420px,86vw);max-height:80vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:20px;background:var(--surface);color:var(--ink)}dialog::backdrop{background:#13131b66}fieldset{margin:0;padding:8px;border:1px solid var(--line)}svg{max-width:100%;max-height:92px}[hidden]{display:none!important}@media(max-width:800px){.sandbox{min-height:95px;padding:15px}}
`;
function draw(){
 const mode=dirPick.value;document.querySelector('.columns').classList.toggle('single',mode!=='all');
 for(const direction of directions){
 const host=document.querySelector('[data-dir="'+direction+'"]');host.closest('.column').hidden=mode!=='all'&&mode!==direction;
 const shadow=host.shadowRoot||host.attachShadow({mode:'open'});shadow.replaceChildren();const css=document.createElement('style');css.textContent=window.WB_THEMES[direction]+'\n'+partStyles;shadow.append(css);
 const root=document.createElement('div');root.className='sandbox '+direction;root.dataset.direction=direction;
 const ctx={direction,state:statePick.value,notify:message=>{const note=shadow.querySelector('.receipt');note.textContent=typeof message==='string'?message:String(message??'')}};
 root.innerHTML=part.render(ctx);shadow.append(root);const note=document.createElement('output');note.className='receipt event';note.setAttribute('aria-live','polite');shadow.append(note);part.bind?.(root,ctx);
 for(const sheet of document.head.querySelectorAll('style'))shadow.append(sheet.cloneNode(true));
 const fit=document.createElement('style');fit.textContent=`
 :host{container-type:inline-size}
 .wbf-ico{width:14px;height:14px;fill:none;stroke:currentColor}
 @container(max-width:495px){
 .wbf-grid2,.wbf-split-proof,.wbf-split-console,.wbf-console-columns,.wbf-split-grid,.wbf-console-grid,.wbf-grid-console,.wbf-split,.wb-proof-grid,.wb-nav.is-proof .wb-proof-grid,.wb-nav.is-console .wb-console-grid,.wbf-console-shell{grid-template-columns:minmax(0,1fr)!important}
 .wbf-proof-margin,.wb-nav.is-proof .wb-proof-margin{margin-top:8px;border-left:0;border-top:1px solid var(--line);padding:8px 0 0}
 .wbf-grid2 select,.wbf-grid2 label{display:block;width:100%}.wbf-proof-rule button{overflow-wrap:normal;word-break:normal}.wbf-proof-margin{margin:10px 0 0}
 .wbf-dialog .wbf-grid2{grid-template-columns:1fr 1fr!important}
 }
 .receipt:empty{display:none}.receipt:not(:empty){padding:5px 12px}
 `;shadow.append(fit);
 }
}
function sync(){const url=new URL(location.href);url.searchParams.set('state',statePick.value);url.searchParams.set('direction',dirPick.value);try{history.replaceState(null,'',url)}catch{}drawNav();draw()}
q.oninput=drawNav;statePick.onchange=dirPick.onchange=sync;document.querySelector('.mobile button').onclick=e=>{const opened=document.querySelector('aside').classList.toggle('open');e.currentTarget.setAttribute('aria-expanded',String(opened));if(opened)q.focus()};drawNav();draw();
