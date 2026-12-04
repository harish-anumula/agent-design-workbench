(() => {
const add=(id,title,group,source,states,render,bind)=>window.WB_PARTS.push({id,title,group,source,states,render,bind});
const src=(file,line)=>'public/'+file+':'+line;
const output='<output class="event" aria-live="polite" data-out></output>';
const action=(id,label,attr='')=>'<button type="button" data-do="'+id+'" '+attr+'>'+label+'</button>';
const on=(root,id,callback)=>root.querySelector('[data-do="'+id+'"]')?.addEventListener('click',callback);
const say=(root,t)=>{const o=root.querySelector('[data-out]');if(o)o.textContent=t};
const idOf=s=>s.toLowerCase().replaceAll(' ','-');
function wrap({direction},target,controls,context='Selection toolbar'){
 const badge='<span class="kicker">'+context+'</span>';
 if(direction==='console')return '<div class="console-split"><aside>'+badge+'<div class="controls">'+controls+'</div></aside><section class="panel">'+target+'</section></div>'+output;
 if(direction==='proof')return '<article class="proof-sheet"><header>'+badge+'</header><section>'+target+'</section><aside class="margin-notes controls">'+controls+'</aside></article>'+output;
 return '<section class="panel"><div class="bar">'+badge+controls+'</div><div>'+target+'</div></section>'+output;
}
function demo(title,text=''){return '<div class="card"><strong>'+title+'</strong>'+(text?'<p>'+text+'</p>':'')+'</div>'}
const sampleRefs={Workspace:[['r2','Labelled toolbar'],['r1','Icon toolbar']],Comments:[['r3','Thread context'],['r2','Status actions'],['r1','First thread']]};
function opts(frame,current){return sampleRefs[frame].map(([id,name])=>'<option '+(id===current?'selected ':'')+'value="'+id+'">'+id+' · '+name+'</option>').join('')}
function frameOpts(chosen){return Object.keys(sampleRefs).map(f=>'<option '+(f===chosen?'selected':'')+'>'+f+'</option>').join('')}
function pairedMarkup(left,right,target){
 const side=(name,v)=>'<section class="card"><b>'+name+'</b><div><label>Frame <select data-frame="'+name+'">'+frameOpts(v[0])+'</select></label></div><label>Revision <select data-rev="'+name+'">'+opts(v[0],v[1])+'</select></label></section>';
 return '<div data-pair-fields class="row">'+side('Left',left)+side('Right',right)+'</div>';
}
function pairBind(root,ctx){
 const values=()=>['Left','Right'].map(k=>root.querySelector('[data-frame='+k+']').value+'@'+root.querySelector('[data-rev='+k+']').value);
 const note=()=>say(root,values().join(' ↔ '));
 for(const s of root.querySelectorAll('[data-frame]'))s.onchange=()=>{root.querySelector('[data-rev='+s.dataset.frame+']').innerHTML=opts(s.value); note()};
 for(const s of root.querySelectorAll('[data-rev]'))s.onchange=note;
 on(root,'open-pair',()=>{
 const [l,r]=values();if(l===r){say(root,'Select a different frame or revision for one side.');return;}
 root.querySelector('[data-result]').textContent=l+' ↔ '+r;say(root,'Opened temporary comparison.');
 });note();
}
for(const [side,field] of [['Left','frame'],['Left','revision'],['Right','frame'],['Right','revision']]){
 const id='compare-'+side.toLowerCase()+'-'+field;
 add(id,side+' '+field+' selector','Comparison setup',src('app.js','425–436, 610–613'),['Initial pair','Alternate frame','Previous revision'],ctx=>{
 const chosen=ctx.state==='Alternate frame'?'Comments':'Workspace';
 const initial=x=>x===side?[chosen,ctx.state==='Previous revision'?'r1':sampleRefs[chosen][0][0]]:x==='Left'?['Workspace','r1']:['Comments','r2'];
 const target=pairedMarkup(initial('Left'),initial('Right')); const controls=action('open-pair','Open comparison');
 return wrap(ctx,target+'<div data-result></div>',controls,side+' '+field);
 },pairBind)
}
add('compare-apply','Open comparison','Comparison setup',src('app.js','649–669'),['Valid pair','Identical pair','Unavailable revision'],ctx=>wrap(ctx,pairedMarkup(['Workspace','r1'],ctx.state==='Identical pair'?['Workspace','r1']:['Comments','r2'])+'<div data-result></div>',action('open-pair','Open comparison'),'Compare revisions'),(root,ctx)=>{
 if(ctx.state==='Unavailable revision'){on(root,'open-pair',()=>say(root,'Select two available revisions.'));return}pairBind(root,ctx)
});
add('compare-edit-existing','Edit existing pair','Comparison setup',src('app.js','283, 415–432'),['Temporary pair','Pinned pair'],ctx=>wrap(ctx,'<div data-summary>'+demo('Workspace@r1 ↔ Comments@r2',ctx.state)+'</div><div data-fields hidden>'+pairedMarkup(['Workspace','r1'],['Comments','r2'])+'<div data-result></div></div>',action('edit','Edit pair')+action('open-pair','Open comparison','hidden'),'Selection toolbar'),(root,ctx)=>{
 pairBind(root,ctx);on(root,'edit',()=>{root.querySelector('[data-fields]').hidden=false;root.querySelector('[data-do=open-pair]').hidden=false;root.querySelector('[data-frame=Left]').focus()})
});
add('navigation-history','Back and Forward','Navigation',src('app.js','805–858'),['Current screen','Back available','Forward available'],ctx=>wrap(ctx,'<h3 data-title></h3><code data-url></code>',action('back','← Back')+action('forward','Forward →')+action('open','Open comparison'),'Document history'),(root,ctx)=>{
 const stack=[['Patterns','?page=patterns'],['Toolbar · r2','?left=toolbar&lr=r2']],next=['Comparison','?left=toolbar&lr=r1&right=toolbar&rr=r2'];let index=1;if(ctx.state==='Forward available'){stack.push(next)}if(ctx.state==='Current screen'){index=0;stack.length=1}
 const draw=()=>{root.querySelector('[data-title]').textContent=stack[index][0];root.querySelector('[data-url]').textContent=stack[index][1];root.querySelector('[data-do=back]').disabled=index===0;root.querySelector('[data-do=forward]').disabled=index===stack.length-1};
 on(root,'back',()=>{if(index>0)index--;draw()});on(root,'forward',()=>{if(index<stack.length-1)index++;draw()});on(root,'open',()=>{stack.splice(index+1,Infinity,next);index++;draw()});draw()
});
add('handoff-focus-once','Component focus link','Preview & inspection',src('app.js','776–783, 838–858'),['Marked component','Nested HTML','Unavailable revision'],ctx=>wrap(ctx,'<div data-pane style="height:105px;overflow:auto" tabindex="0"><div style="height:85px">Toolbar overview</div><button data-component>Open screen</button><div style="height:65px"></div></div>',action('link','Open component link')+action('refresh','Refresh')+action('reset','Reset'),'Pinned revision'),(root,ctx)=>{
 const pane=root.querySelector('[data-pane]'),comp=root.querySelector('[data-component]');let focused=false;on(root,'link',()=>{if(ctx.state==='Unavailable revision'){say(root,'A revision in this link is unavailable.');return}if(!focused){pane.scrollTop=70;comp.style.outline='2px solid var(--accent)';focused=true}say(root,(ctx.state==='Nested HTML'?'screen/nested.html':'screen/index.html')+'#open-screen')});on(root,'refresh',()=>say(root,'Refreshed. Scroll retained at '+Math.round(pane.scrollTop)+' px.'));on(root,'reset',()=>{pane.scrollTop=0;comp.style.outline='';focused=false;say(root,'')})
});
add('review-frame-heading','Single-screen review title','Preview & inspection',src('app.js','274–284'),['Live screen','Older revision','Long screen name'],ctx=>wrap(ctx,'<h3 data-h></h3><p data-status></p>','<label>Revision <select data-choice><option value="live">Live · r3</option><option>r2</option><option>r1</option></select></label>','Design review'),(root,ctx)=>{
 const s=root.querySelector('[data-choice]');s.value=ctx.state==='Older revision'?'r1':'live';
 const draw=()=>{root.querySelector('[data-h]').textContent=ctx.state==='Long screen name'?'Mobile document navigation and comparison toolbar':'Selection toolbar';root.querySelector('[data-status]').textContent=s.value==='live'?'Following current revision r3.':'Viewing '+s.value+'.'};s.onchange=draw;draw()
});
const canvasUI=()=>'<div data-field tabindex="0" aria-label="Canvas control specimen" style="position:relative;touch-action:none;overflow:hidden;height:128px;border:1px solid var(--line);background:var(--paper)"><div data-object style="position:absolute;width:70px;height:38px;display:grid;place-items:center;top:40px;left:30px;border:1px solid var(--accent);background:var(--surface);transform-origin:center">Toolbar</div></div>';
const boardSpecs=[
 ['canvas-select-tool','Select tool','board.js:46,285,480,582',['Select','Pan'],[['select','Select'],['hand','Pan']]],
 ['canvas-hand-tool','Hand / pan tool','board.js:47,335,480,583',['Pan','Select'],[['hand','Pan'],['select','Select']]],
 ['canvas-zoom-in','Zoom in','board.js:49,486,580',['100%','At 400%'],[['plus','+'],['home','Reset']]],
 ['canvas-zoom-out','Zoom out','board.js:48,486,581',['100%','At lower bound'],[['minus','−'],['home','Reset']]],
 ['canvas-zoom-readout','Canvas zoom readout','board.js:48,285',['100%','Zoomed out'],[['minus','−'],['plus','+']]],
 ['canvas-zoom-gesture','Cursor and pinch zoom','board.js:187–195,322–365',['Wheel','Two fingers'],[['plus','Zoom in'],['minus','Zoom out']]],
 ['artboard-nudge','Artboard nudge','board.js:585–596',['Selected','Coarse step'],[['step','Move 8 px'],['bigstep','Move 80 px']]],
 ['fit-selected-screen','Fit selected screen','board.js:177–180,579',['Selected','Far away'],[['fit-one','Fit selection'],['far','Pan away']]],
 ['fit-whole-board','Fit all screens','board.js:155–175,578',['All visible','Far away'],[['fit','Fit all'],['far','Pan away']]],

];
for(const [id,title,source,states,buttons] of boardSpecs){
 add(id,title,'Canvas controls','public/'+source,states,ctx=>wrap(ctx,canvasUI()+'<output data-value class="readout"></output>',buttons.map(([k,t])=>action(k,t)).join(''),title),(root,ctx)=>{
 const field=root.querySelector('[data-field]'),obj=root.querySelector('[data-object]'),v=root.querySelector('[data-value]');
 let zoom=ctx.state==='At 400%'?4:ctx.state==='At lower bound'?.005:ctx.state==='Zoomed out'?.5:1;
 let x=ctx.state==='Far away'?-100:30,y=40,mode=ctx.state==='Pan'?'hand':'select',selected=ctx.state!=='Nothing selected',clip=(['Cut staged','Cut at pointer'].includes(ctx.state)?'cut':(/copied|copy|repeat/i.test(ctx.state)?'copy':'')),copies=0,p=[90,64],placing=false,drag=null;
 const pointers=new Map();let lastDistance=0;const read=()=>{obj.style.left=x+'px';obj.style.top=y+'px';obj.style.transform='scale('+zoom+')';obj.style.opacity=clip==='cut'?'.45':'1';obj.style.outline=selected?'2px solid var(--accent)':'';field.style.cursor=mode==='hand'?'grab':placing?'crosshair':'default';v.textContent=Math.round(zoom*100)+'% · '+x+', '+y+(copies?' · '+copies+' copies':'');for(const k of ['hand','select'])root.querySelector('[data-do="'+k+'"]')?.setAttribute('aria-pressed',String(mode===k));
 if(id==='screen-context-actions'){for(const k of ['open','cut','copy'])root.querySelector('[data-do='+k+']').disabled=!selected||ctx.state==='Paste pending';root.querySelector('[data-do=paste]').disabled=!clip||ctx.state==='Paste pending'}};
 function op(k){
 if(k==='select'||k==='hand')mode=k;
 if(k==='select-item')selected=true;
 if(k==='plus')zoom=Math.min(4,zoom*1.25);if(k==='minus')zoom=Math.max(.005,zoom*.8);
 if(k==='home'||k==='fit'||k==='fit-one'){x=30;y=40;zoom=k==='fit-one'?1.5:1;obj.textContent='Toolbar'}
 if(k==='far'){x=-100;y=-120}if(k==='step')x+=8;if(k==='bigstep')x+=80;
 if(k==='cut'||k==='copy'){clip=k;say(root,k==='cut'?'Screen ready to move. Paste on the destination page.':'Screen copied.')}
 if(k==='open'){obj.textContent='Preview';say(root,'Toolbar · r2')}
 if(k==='cancel'){clip='';placing=false;say(root,'Cut cancelled.')}
 if(k==='point'){placing=true;say(root,'Choose a location on the canvas.')}
 if(k==='paste'){if(!clip){say(root,'Copy or cut a screen first.');return}if(clip==='cut'){[x,y]=p;clip='';say(root,'Screen moved.')}else{const n=obj.cloneNode(true);n.removeAttribute('data-object');n.style.left=(p[0]+copies*8)+'px';n.style.top=(p[1]+copies*5)+'px';n.textContent='Copy '+(++copies);field.append(n);say(root,'Screen pasted.')}}
 read();field.focus({preventScroll:true});
 }
 for(const [k]of buttons)on(root,k,()=>op(k));field.onkeydown=e=>{const map={v:'select',h:'hand',f:'fit','+':'plus','=':'plus','-':'minus',Enter:'open',Escape:'cancel'};let k=e.shiftKey&&e.code==='Digit2'?'fit-one':e.shiftKey&&e.code==='Digit1'?'fit':map[e.key];if(e.ctrlKey||e.metaKey)k={c:'copy',x:'cut',v:'paste'}[e.key.toLowerCase()];if(k){e.preventDefault();op(k);return}if(e.key.startsWith('Arrow')){e.preventDefault();const n=e.altKey?(e.shiftKey?80:8):90;x+=e.key==='ArrowRight'?n:e.key==='ArrowLeft'?-n:0;y+=e.key==='ArrowDown'?n:e.key==='ArrowUp'?-n:0;read()}};
 field.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();const r=field.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top;const z=Math.min(4,Math.max(.005,zoom*Math.exp(-e.deltaY*.006)));x=Math.round(px-(px-x)*z/zoom);y=Math.round(py-(py-y)*z/zoom);zoom=z;read()}},{passive:false});
 field.onpointerdown=e=>{field.focus();field.setPointerCapture(e.pointerId);const r=field.getBoundingClientRect(),pt=[e.clientX-r.left,e.clientY-r.top];pointers.set(e.pointerId,pt);if(placing){p=pt.map(Math.round);placing=false;say(root,'Paste point '+p.join(', '));read();return}drag=[...pt,x,y];if(pointers.size===2){const [a,b]=[...pointers.values()];lastDistance=Math.hypot(a[0]-b[0],a[1]-b[1])}else selected=true;read()};
 field.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const r=field.getBoundingClientRect(),pt=[e.clientX-r.left,e.clientY-r.top];pointers.set(e.pointerId,pt);if(pointers.size===2){const [a,b]=[...pointers.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]);zoom=Math.min(4,Math.max(.005,zoom*d/Math.max(1,lastDistance)));lastDistance=d}else if(drag){x=Math.round(drag[2]+pt[0]-drag[0]);y=Math.round(drag[3]+pt[1]-drag[1])}read()};field.onpointerup=field.onpointercancel=e=>{pointers.delete(e.pointerId);drag=null};read()
 })
}
add('mark-comment-toggle','Add comment / cancel placement','Feedback',src('app.js','208,553–560'),['Ready','Placing','No revision'],ctx=>wrap(ctx,'<div class="card" data-canvas tabindex="0">Selection toolbar</div>',action('mark',ctx.state==='Placing'?'Cancel placement':'Add comment',ctx.state==='No revision'?'disabled':''),'Point feedback'),(root,ctx)=>{
 let active=ctx.state==='Placing';const mark=root.querySelector('[data-do=mark]'),canvas=root.querySelector('[data-canvas]');const draw=()=>{mark.textContent=active?'Cancel placement':'Add comment';mark.setAttribute('aria-pressed',String(active));canvas.style.cursor=active?'crosshair':'default';say(root,active?'Select a point in the preview. Press Escape to cancel.':'')};
 on(root,'mark',()=>{active=!active;draw();if(active)canvas.focus()});canvas.onkeydown=e=>{if(e.key==='Escape'){active=false;draw();mark.focus()}};canvas.onclick=()=>{if(active){active=false;draw();say(root,'Point selected.')}};draw()
});
function noteMarkup(state){return '<section class="card" data-modal><h3>Add a comment</h3><p class="kicker">Selection toolbar · r2 · 375 × 812</p><label>Comment<textarea data-note '+(state==='Posting'?'disabled':'')+'>'+((state==='Ready'||state==='Failed')?'Keep this label visible.':'')+'</textarea></label><div class="row">'+action('cancel','Cancel')+action('post',state==='Posting'?'Posting…':'Post comment')+'</div><p data-error role="alert"></p></section>'}
function noteBind(root,ctx){
 const modal=root.querySelector('[data-modal]'),note=root.querySelector('[data-note]'),post=root.querySelector('[data-do=post]'),cancel=root.querySelector('[data-do=cancel]'),err=root.querySelector('[data-error]');let pending=false,failNext=ctx.state==='Failed';
 function busy(value){pending=value;note.disabled=post.disabled=cancel.disabled=value;post.textContent=value?'Posting…':'Post comment'}
 function reset(){modal.hidden=false;err.textContent='';busy(false);note.focus();say(root,'')};
 on(root,'restore',reset);on(root,'cancel',()=>{if(pending)return;modal.hidden=true;say(root,'Draft closed.')});on(root,'post',()=>{if(!note.value.trim()){err.textContent='Enter a comment.';note.focus();return}busy(true);setTimeout(()=>{busy(false);if(failNext){failNext=false;err.textContent='Couldn’t save. Your draft is still here.';return}modal.hidden=true;note.value='';say(root,'Comment posted.')},350)});
 modal.onkeydown=e=>{if(e.key==='Escape'&&!pending){cancel.click();e.preventDefault()}};
 if(ctx.state==='Posting'){busy(true);setTimeout(()=>{busy(false);say(root,'Posting finished.')},700)}
 if(ctx.state==='Invalid')err.textContent='Enter a comment.'
}
for(const [id,title] of [['comment-body-input','Comment text field'],['comment-post-submit','Post comment'],['dialog-cancel-action','Cancel dialog']]){
 add(id,title,'Feedback',src('app.js','461–469,669–716'),['Ready','Empty','Invalid','Posting','Failed'],ctx=>wrap(ctx,noteMarkup(ctx.state),action('restore','Open draft'),'Point 1 · Selection toolbar'),noteBind)
}
add('component-dialog-close','Close component dialog','Feedback',src('app.js','561,743–752'),['Stable component','Unmarked element','Closed'],ctx=>wrap(ctx,'<div data-box class="card" '+(ctx.state==='Closed'?'hidden':'')+'><h3>Component ID</h3>'+(ctx.state==='Unmarked element'?'<p>This element has no stable component ID.</p>':'<code>selection-toolbar</code>')+action('close','Close')+'</div>',action('pick','Pick component'),'Component reference'),(root)=>{
 const box=root.querySelector('[data-box]'),pick=root.querySelector('[data-do=pick]'),close=root.querySelector('[data-do=close]');on(root,'pick',()=>{box.hidden=false;close.focus()});on(root,'close',()=>{box.hidden=true;pick.focus()});box.onkeydown=e=>{if(e.key==='Escape')close.click()}
});
add('component-copy-reference','Copy component ID','Feedback',src('app.js','544–552'),['Stable ID','Clipboard denied','Unmarked element'],ctx=>wrap(ctx,ctx.state==='Unmarked element'?'<p>This element has no stable component ID.</p>':'<label>Stable ID<input data-copy readonly value="selection-toolbar"></label>',ctx.state==='Unmarked element'?'':action('copy-id','Copy ID'),'Component ID'),(root,ctx)=>{
 on(root,'copy-id',async()=>{const field=root.querySelector('[data-copy]'),val='workspace/index.html#selection-toolbar';try{if(ctx.state==='Clipboard denied')throw Error();await navigator.clipboard.writeText(val);say(root,'Component ID copied.')}catch{field.value=val;field.focus();field.select();say(root,'Component reference selected. Use your copy shortcut.')}})
});

add('retry-load-document','Retry document request','Recovery',src('app.js','561–568,864–872'),['Failed','Retrying','Recovered'],ctx=>wrap(ctx,'<section class="card"><h3 data-caption></h3><p data-reason></p></section>',action('retry','Retry'),'Document load'),(root,ctx)=>{
 const cap=root.querySelector('[data-caption]'),why=root.querySelector('[data-reason]'),btn=root.querySelector('[data-do=retry]');
 function phase(s){cap.textContent=s==='Retrying'?'Loading design workbench…':s==='Failed'?'Couldn’t load the document':'Foundations';why.textContent=s==='Failed'?'The document could not be loaded.':s==='Recovered'?'2 frames':'';btn.disabled=s==='Retrying';btn.hidden=s==='Recovered'}
 const load=()=>{phase('Retrying');setTimeout(()=>{phase('Recovered');say(root,'Document loaded.')},450)};on(root,'retry',load);if(ctx.state==='Retrying')load();else phase(ctx.state)
});
add('spatial-empty-page','Empty spatial page','Workspace',src('board.js','38–43,101–110'),['Empty named page','Empty scratch','First screen arrives'],ctx=>wrap(ctx,'<section class="card" data-empty><h3>No screens on this page</h3></section><label>Locate screen <select data-locate disabled><option>Locate screen</option></select></label>',action('arrive','Simulate screen arrival'),ctx.state==='Empty scratch'?'Scratch frames':'New page'),(root,ctx)=>{
 const loaded=()=>{root.querySelector('[data-empty]').innerHTML='<strong>Selection toolbar</strong><p>r1</p>';const s=root.querySelector('[data-locate]');s.disabled=false;s.innerHTML='<option>Locate screen</option><option>Selection toolbar</option>';s.onchange=()=>{say(root,'Selection toolbar selected.');s.selectedIndex=0};root.querySelector('[data-do=arrive]').disabled=true;say(root,'First revision available.')};on(root,'arrive',loaded);if(ctx.state==='First screen arrives')loaded()
});
})();
