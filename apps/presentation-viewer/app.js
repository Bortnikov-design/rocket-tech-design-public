import {createDemoDeck} from './demo.js';
import {validateDeck} from './model.js';
import {renderSlide,prepareFonts,prepareWordmarks,measureInk} from './render.js';
import {clampIndex,WheelPager} from './navigation.js';
const $=s=>document.querySelector(s),host=$('#slide-host'),stage=$('#stage'),wheel=new WheelPager();
let state={kind:'model',deck:{title:'Rocket Tech',width:1920,height:1080,slides:[]},index:0,pdf:null,original:null},generation=0,toastTimer,controlsTimer,busy=false,overviewOpen=false,overviewObserver,ready=false;
const demo=()=>validateDeck(createDemoDeck(measureInk));
let viewTransition;
function transitionView(change){
  viewTransition?.skipTransition();
  if(document.startViewTransition&&!matchMedia('(prefers-reduced-motion: reduce)').matches){viewTransition=document.startViewTransition(change);viewTransition.finished.catch(()=>{});}
  else change();
}
const count=()=>state.kind==='pdf'?state.pdf.numPages:state.deck.slides.length;
const title=()=>state.deck.title;
const pageName=i=>state.kind==='pdf'?`Слайд ${i+1}`:state.deck.slides[i].title;
const genericName=name=>/^слайд\s*\d+$/i.test(name.trim());
const modalOpen=()=>!!document.querySelector('dialog[open]');
const number=n=>String(n).padStart(2,'0');
function toast(message,persistent=false){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').hidden=false;if(!persistent)toastTimer=setTimeout(()=>$('#toast').hidden=true,5000);}
function fit(ratio=Number(host.dataset.ratio)||state.deck.width/state.deck.height){
  const css=getComputedStyle(stage),w=stage.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),h=stage.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);const width=Math.max(0,Math.min(w,h*ratio));host.style.width=`${width}px`;host.style.height=`${width/ratio}px`;
}
function updateChrome(){
  $('#deck-title').textContent=title();document.title=title()+' · Rocket Tech';$('#current').textContent=number(state.index+1);$('#total').textContent=number(count());$('#previous').disabled=state.index===0;$('#next').disabled=state.index===count()-1;$('#progress-fill').style.width=`${(state.index+1)/count()*100}%`;$('#slide-number').max=count();
  $('#pptx-note').textContent=state.kind==='pdf'||state.kind==='images'?'Страницы как изображения':'Редактируемые текст и фигуры';
  $('[data-export="json"]').hidden=state.kind==='pdf';
  $('#announcement').textContent=`Слайд ${state.index+1} из ${count()}${genericName(pageName(state.index))?'':'. '+pageName(state.index)}`;
  try{history.replaceState(null,'',`#slide=${state.index+1}`);}catch{}
}
async function show(index,{animate=true}={}){
  if(!ready)return;
  closeOverview();
  state.index=clampIndex(index,count());const token=++generation;updateChrome();stage.setAttribute('aria-busy','true');$('#loading').hidden=state.kind!=='pdf';
  try{
    let node,ratio;
    if(state.kind==='pdf'){const {pdfPageCanvas}=await import('./pdf-view.js');node=await pdfPageCanvas(state.pdf,state.index,Math.min(2560,Math.max(1600,Math.ceil(stage.clientWidth*devicePixelRatio))));ratio=node.width/node.height;node.setAttribute('role','img');node.setAttribute('aria-label',pageName(state.index));}
    else{node=renderSlide(state.deck,state.deck.slides[state.index]);ratio=state.deck.width/state.deck.height;}
    if(token!==generation)return;
    host.replaceChildren(node);host.dataset.ratio=ratio;fit(ratio);host.classList.remove('enter');if(animate){void host.offsetWidth;host.classList.add('enter');}
  }catch(error){if(token===generation)toast('Не удалось показать слайд: '+error.message);}
  finally{if(token===generation){stage.setAttribute('aria-busy','false');$('#loading').hidden=true;}}
}
const go=delta=>show(state.index+delta);
function closeMenu(){$('#export-menu').hidden=true;$('#export').setAttribute('aria-expanded','false');}
function closeOverview(){const wasOpen=overviewOpen;overviewOpen=false;overviewObserver?.disconnect();document.body.classList.remove('overview-mode');$('#overview-screen').hidden=true;stage.setAttribute('aria-label','Слайд презентации');if(wasOpen)wheel.reset();fit();}
function closeDialogs(){for(const d of document.querySelectorAll('dialog[open]'))d.close();closeOverview();wheel.reset();}
function controls(){document.body.classList.add('controls-visible');clearTimeout(controlsTimer);controlsTimer=setTimeout(()=>{if(!document.querySelector('.bottom-bar:focus-within')&&!modalOpen())document.body.classList.remove('controls-visible');},2400);}
$('#previous').onclick=()=>go(-1);$('#next').onclick=()=>go(1);
$('#export').onclick=()=>{const open=$('#export-menu').hidden;$('#export-menu').hidden=!open;$('#export').setAttribute('aria-expanded',String(open));};
document.addEventListener('click',e=>{if(!e.target.closest('.menu-anchor'))closeMenu();});
$('#open').onclick=()=>{if(!ready)return;closeMenu();$('#open-dialog').showModal();};
for(const b of document.querySelectorAll('.close-dialog'))b.onclick=()=>b.closest('dialog').close();
for(const d of document.querySelectorAll('dialog')){d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});d.addEventListener('close',()=>wheel.reset());}
async function fullScreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();controls();}catch{toast('Полноэкранный режим недоступен в этом браузере.');}}
$('#fullscreen').onclick=fullScreen;document.addEventListener('fullscreenchange',()=>{fit();controls();});
$('#counter').onclick=()=>{const d=$('#goto-dialog');d.returnValue='cancel';$('#slide-number').value=state.index+1;d.showModal();$('#slide-number').focus();$('#slide-number').select();};
$('#goto-dialog').addEventListener('close',()=>{if($('#goto-dialog').returnValue==='go'){const n=Number($('#slide-number').value);if(Number.isInteger(n)&&n>=1&&n<=count())show(n-1);}});
function buildOverview(){
  closeMenu();overviewObserver?.disconnect();overviewOpen=true;document.body.classList.add('overview-mode');$('#overview-screen').hidden=false;stage.setAttribute('aria-label','Все слайды презентации');const grid=$('#slide-grid');grid.replaceChildren();let queue=Promise.resolve();const pdf=state.pdf;
  let observer;
  if(state.kind==='pdf')observer=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting)continue;observer.unobserve(entry.target);const i=+entry.target.dataset.index;queue=queue.then(async()=>{if(!overviewOpen||state.pdf!==pdf)return;const {pdfPageCanvas}=await import('./pdf-view.js');const canvas=await pdfPageCanvas(pdf,i,400);entry.target.querySelector('.thumb-preview').replaceChildren(canvas);}).catch(()=>{});}},{root:stage,rootMargin:'80px'});
  for(let i=0;i<count();i++){
    const b=document.createElement('button');b.className='thumb';b.dataset.index=i;b.setAttribute('aria-current',String(i===state.index));b.setAttribute('aria-label',`Слайд ${i+1}${genericName(pageName(i))?'':'. '+pageName(i)}`);const preview=document.createElement('div');preview.className='thumb-preview';preview.setAttribute('aria-hidden','true');
    if(state.kind!=='pdf')preview.append(renderSlide(state.deck,state.deck.slides[i]));
    else if(i===state.index&&host.firstElementChild?.tagName==='CANVAS'){const source=host.firstElementChild,copy=document.createElement('canvas');copy.width=source.width;copy.height=source.height;copy.getContext('2d').drawImage(source,0,0);preview.append(copy);}
    const label=document.createElement('div');label.className='thumb-label';const num=document.createElement('span');num.textContent=number(i+1);label.append(num);if(!genericName(pageName(i))){const name=document.createElement('span');name.textContent=pageName(i);label.append(name);}b.append(preview,label);b.onclick=()=>{for(const t of grid.querySelectorAll('.thumb'))t.setAttribute('aria-current',String(t===b));transitionView(()=>show(i,{animate:false}));};grid.append(b);if(observer)observer.observe(b);
  }
  overviewObserver=observer;stage.scrollTop=0;grid.querySelector('[aria-current=true]')?.focus({preventScroll:true});
}
function overview(){if(ready&&!overviewOpen)transitionView(buildOverview);}
$('#overview').onclick=overview;
$('#close-overview').onclick=()=>transitionView(()=>{closeOverview();stage.focus();});
document.addEventListener('keydown',e=>{
  if(!ready)return;
  if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(e.key==='Escape'){closeMenu();if(overviewOpen)transitionView(closeOverview);else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});return;}
  if(modalOpen())return;
  if(overviewOpen){if(/^[gп]$/i.test(e.key)){e.preventDefault();transitionView(closeOverview);}return;}
  let delta=0;
  if(['ArrowRight','ArrowDown','PageDown'].includes(e.key))delta=1;
  else if(['ArrowLeft','ArrowUp','PageUp'].includes(e.key))delta=-1;
  else if(e.key===' '&&!e.target.closest('button,a'))delta=e.shiftKey?-1:1;
  if(delta){e.preventDefault();if(!e.repeat)go(delta);return;}
  if(e.key==='Home'){e.preventDefault();show(0);}else if(e.key==='End'){e.preventDefault();show(count()-1);}else if(/^[gп]$/i.test(e.key)){e.preventDefault();overview();}else if(/^[fа]$/i.test(e.key)){e.preventDefault();fullScreen();}
});
document.addEventListener('wheel',e=>{
  if(modalOpen()||overviewOpen||!$('#export-menu').hidden||e.ctrlKey)return;
  e.preventDefault();const delta=Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX;const step=wheel.step(delta*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1),performance.now());if(step)go(step);
},{passive:false});
let pointer;
stage.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!overviewOpen)pointer={x:e.clientX,y:e.clientY,id:e.pointerId};});
stage.addEventListener('pointercancel',()=>pointer=null);
stage.addEventListener('pointerup',e=>{if(!pointer||e.pointerId!==pointer.id)return;const dx=pointer.x-e.clientX,dy=pointer.y-e.clientY;pointer=null;const d=Math.abs(dx)>Math.abs(dy)?dx:dy;if(Math.abs(d)>45)go(Math.sign(d));});
document.addEventListener('pointermove',controls);document.addEventListener('focusin',controls);window.addEventListener('resize',()=>fit());
window.addEventListener('hashchange',()=>{const n=Number(new URLSearchParams(location.hash.slice(1)).get('slide'));if(Number.isInteger(n)&&n>0)show(n-1);});
const fileData=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Не удалось прочитать файл.'));reader.readAsDataURL(file);});
async function replaceState(next){const old=state.pdf;state=next;wheel.reset();closeDialogs();await show(0,{animate:false});if(old&&old!==next.pdf)await old.destroy();}
async function openFiles(files){
  if(!ready||busy||!files.length)return;
  try{
    if([...files].some(f=>f.size>100*1024*1024))throw Error('Размер одного файла должен быть не больше 100 МБ.');
    const file=files[0],name=file.name.replace(/\.[^.]+$/,'');
    if(/\.pdf$/i.test(file.name)){
      if(files.length>1)throw Error('Выберите один PDF.');toast('Открываю PDF…',true);const {openPDF}=await import('./pdf-view.js');const pdf=await openPDF(new Uint8Array(await file.arrayBuffer()));const p=await pdf.getPage(1),v=p.getViewport({scale:1});await replaceState({kind:'pdf',pdf,original:file,index:0,deck:{title:name,width:v.width,height:v.height}});
    }else if(/\.json$/i.test(file.name)){
      if(files.length>1)throw Error('Выберите один исходник.');const deck=validateDeck(JSON.parse(await file.text()));await replaceState({kind:'model',deck,index:0,pdf:null,original:null});
    }else{
      if([...files].some(f=>!/^image\/(png|jpeg|webp)$/.test(f.type)))throw Error('Откройте PDF, JSON или изображения PNG / JPG / WebP.');if(files.length>300)throw Error('Выберите не более 300 изображений.');
      const slides=[];for(const f of files){const src=await fileData(f),image=new Image();image.src=src;await image.decode();if(image.naturalWidth*image.naturalHeight>50000000)throw Error('Изображение слишком большое.');slides.push({title:f.name,background:'#FFFFFF',elements:[{type:'image',src,x:0,y:0,w:1920,h:1080}]});}
      const deck=validateDeck({title:files.length===1?name:'Презентация из изображений',width:1920,height:1080,slides});await replaceState({kind:'images',deck,index:0,pdf:null,original:null});
    }
    $('#toast').hidden=true;
  }catch(error){toast(error instanceof SyntaxError?'В исходнике некорректный JSON.':error.message);}
  finally{$('#file-input').value='';}
}
$('#file-input').onchange=e=>openFiles(e.target.files);
document.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();$('.drop-zone').classList.add('dragging');}});
document.addEventListener('dragleave',()=>$('.drop-zone').classList.remove('dragging'));
document.addEventListener('drop',e=>{e.preventDefault();$('.drop-zone').classList.remove('dragging');openFiles(e.dataTransfer.files);});
$('#demo').onclick=()=>replaceState({kind:'model',deck:demo(),index:0,pdf:null,original:null});
function safeName(s){return s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').trim().slice(0,100)||'presentation';}
async function exportFile(format){
  if(!ready||busy)return;closeMenu();busy=true;$('#open').disabled=$('#export').disabled=true;
  try{
    const {download,makePDF,makePPTX,pdfToPPTX}=await import('./export.js');const name=safeName(title());
    if(format==='json'){download(new Blob([JSON.stringify(state.deck,null,2)],{type:'application/json'}),name+'.json');return;}
    if(format==='pdf'&&state.kind==='pdf'){download(state.original,state.original.name);return;}
    toast('Подготовка файла…',true);const progress=(n,total)=>toast(`Подготовка ${format.toUpperCase()} · ${n} / ${total}`,true);
    const blob=format==='pdf'?await makePDF(state.deck,progress):state.kind==='pdf'?await pdfToPPTX(state.pdf,title(),progress):await makePPTX(state.deck,progress);
    download(blob,name+'.'+format);toast('Файл готов.');
  }catch(error){console.error(error);toast('Не удалось создать файл. '+error.message);}
  finally{busy=false;$('#open').disabled=$('#export').disabled=false;}
}
for(const b of document.querySelectorAll('[data-export]'))b.onclick=()=>exportFile(b.dataset.export);
try{
  await Promise.all([prepareFonts(),prepareWordmarks()]);state.deck=demo();ready=true;const n=Number(new URLSearchParams(location.hash.slice(1)).get('slide'));await show(Number.isInteger(n)&&n>0?n-1:0,{animate:false});
}catch(error){$('#loading').hidden=true;toast('Не удалось загрузить просмотрщик. '+error.message,true);}
