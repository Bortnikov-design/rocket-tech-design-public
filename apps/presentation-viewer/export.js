import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import PptxGenJS from 'pptxgenjs';
import {textLines,wordmarkSVG} from './render.js';
const S=.5,IN=144;
const color=hex=>{const h=hex.slice(1);return rgb(parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255);};
export function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
const fontPath=weight=>`./assets/StratosLCWeb-${weight>=500?'Medium':weight<=300?'Light':'Regular'}.ttf`;
const face=weight=>weight>=500?'Stratos LC Web Medium':weight<=300?'Stratos LC Web Light':'Stratos LC Web';
function rounded(w,h,r){r=Math.min(r,w/2,h/2);return `M${r} 0H${w-r}Q${w} 0 ${w} ${r}V${h-r}Q${w} ${h} ${w-r} ${h}H${r}Q0 ${h} 0 ${h-r}V${r}Q0 0 ${r} 0Z`;}
async function imageBytes(src){return new Uint8Array(await(await fetch(src)).arrayBuffer());}
async function imageForPDF(pdf,src){if(src.startsWith('data:image/jpeg'))return pdf.embedJpg(await imageBytes(src));if(src.startsWith('data:image/png'))return pdf.embedPng(await imageBytes(src));const image=new Image();image.src=src;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext('2d').drawImage(image,0,0);return pdf.embedPng(await imageBytes(canvas.toDataURL('image/png')));}
export async function makePDF(deck,onProgress=()=>{}){
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);pdf.setTitle(deck.title);pdf.setCreator('Rocket Tech Presentation Viewer');
  const weights=new Set(deck.slides.flatMap(s=>s.elements.filter(e=>e.type==='text').map(e=>e.weight??400))),fonts=new Map();
  for(const w of weights){const response=await fetch(fontPath(w));if(!response.ok)throw Error('Не удалось загрузить фирменный шрифт для PDF.');fonts.set(w,await pdf.embedFont(await response.arrayBuffer(),{subset:true}));}
  for(let i=0;i<deck.slides.length;i++){
    const slide=deck.slides[i],page=pdf.addPage([deck.width*S,deck.height*S]),H=deck.height*S;
    page.drawRectangle({x:0,y:0,width:deck.width*S,height:H,color:color(slide.background)});
    for(const e of slide.elements){
      const stroke=e.stroke?color(e.stroke):undefined,fill=e.fill?color(e.fill):undefined,opacity=e.opacity??1;
      if(e.type==='rect')page.drawSvgPath(rounded(e.w,e.h,e.radius??0),{x:e.x*S,y:H-e.y*S,scale:S,color:fill,borderColor:stroke,borderWidth:stroke?(e.strokeWidth??1)*S:0,opacity});
      else if(e.type==='ellipse')page.drawEllipse({x:(e.x+e.w/2)*S,y:H-(e.y+e.h/2)*S,xScale:e.w*S/2,yScale:e.h*S/2,color:fill,borderColor:stroke,borderWidth:stroke?(e.strokeWidth??1)*S:0,opacity});
      else if(e.type==='line')page.drawLine({start:{x:e.x*S,y:H-e.y*S},end:{x:(e.x+e.w)*S,y:H-(e.y+e.h)*S},thickness:(e.strokeWidth??1)*S,color:color(e.stroke??'#000000'),opacity});
      else if(e.type==='text'){
        const font=fonts.get(e.weight??400);
        for(const p of textLines(e).positions){if(!p.text)continue;page.drawText(p.text,{x:p.x*S,y:H-p.baseline*S,size:e.size*S,font,color:color(e.color??'#000000'),opacity});}
      }else if(e.type==='image'){
        const image=await imageForPDF(pdf,e.src),k=Math.min(e.w/image.width,e.h/image.height);page.drawImage(image,{x:(e.x+(e.w-image.width*k)/2)*S,y:H-(e.y+(e.h+image.height*k)/2)*S,width:image.width*k*S,height:image.height*k*S,opacity});
      }else if(e.type==='wordmark'){
        const parsed=new DOMParser().parseFromString(wordmarkSVG(!!e.dark),'image/svg+xml');for(const path of parsed.querySelectorAll('path'))page.drawSvgPath(path.getAttribute('d'),{x:e.x*S,y:H-e.y*S,scale:e.w/132*S,color:color(e.dark?'#FFFFFF':'#000000')});
      }
    }onProgress(i+1,deck.slides.length);await new Promise(r=>setTimeout(r,0));
  }return new Blob([await pdf.save()],{type:'application/pdf'});
}
export async function makePPTX(deck,onProgress=()=>{}){
  const pptx=new PptxGenJS();pptx.defineLayout({name:'ROCKET',width:deck.width/IN,height:deck.height/IN});pptx.layout='ROCKET';pptx.title=deck.title;pptx.author='Rocket Tech';pptx.subject='Presentation';pptx.lang='ru-RU';
  for(let i=0;i<deck.slides.length;i++){
    const slide=pptx.addSlide();slide.background={color:deck.slides[i].background.slice(1)};
    for(const e of deck.slides[i].elements){
      const pos={x:e.x/IN,y:e.y/IN,w:e.w/IN,h:e.h/IN},fill=e.fill?{color:e.fill.slice(1),transparency:(1-(e.opacity??1))*100}:{color:'FFFFFF',transparency:100},line=e.stroke?{color:e.stroke.slice(1),width:(e.strokeWidth??1)*S}:{color:'FFFFFF',transparency:100};
      if(e.type==='rect'||e.type==='ellipse')slide.addShape(e.type==='ellipse'?pptx.ShapeType.ellipse:e.radius?pptx.ShapeType.roundRect:pptx.ShapeType.rect,{...pos,fill,line,radius:e.radius/IN,rectRadius:e.radius/IN,rotate:0});
      else if(e.type==='line')slide.addShape(pptx.ShapeType.line,{...pos,line:{color:(e.stroke??'#000000').slice(1),width:(e.strokeWidth??1)*S,beginArrowType:'none',endArrowType:'none'}});
      else if(e.type==='text'){
        const {positions,leading}=textLines(e);for(const p of positions)slide.addText(p.text,{x:p.x/IN,y:(p.baseline-p.fontAscent)/IN,w:pos.w,h:leading/IN,fontFace:face(e.weight??400),fontSize:e.size*S,color:(e.color??'#000000').slice(1),margin:0,breakLine:false,paraSpaceAfter:0,align:'left',valign:'top',transparency:(1-(e.opacity??1))*100});
      }else if(e.type==='image'){
        const image=new Image();image.src=e.src;await image.decode();slide.addImage({data:e.src,...pptxgenContain(image.naturalWidth,image.naturalHeight,pos)});
      }else if(e.type==='wordmark'){
        const raw=wordmarkSVG(!!e.dark);slide.addImage({data:'data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(raw))),...pos});
      }
    }onProgress(i+1,deck.slides.length);await new Promise(r=>setTimeout(r,0));
  }return pptx.write({outputType:'blob',compression:true});
}
function pptxgenContain(iw,ih,p){const k=Math.min(p.w/iw,p.h/ih),w=iw*k,h=ih*k;return{x:p.x+(p.w-w)/2,y:p.y+(p.h-h)/2,w,h};}
export async function pdfToPPTX(doc,title,onProgress=()=>{}){
  const {pdfPageCanvas}=await import('./pdf-view.js');const pptx=new PptxGenJS();
  const first=await doc.getPage(1),v=first.getViewport({scale:1});const width=13.333333,height=width*v.height/v.width;pptx.defineLayout({name:'PDF',width,height});pptx.layout='PDF';pptx.title=title;pptx.author='Rocket Tech';
  for(let i=0;i<doc.numPages;i++){const canvas=await pdfPageCanvas(doc,i,1920);const slide=pptx.addSlide();slide.addImage({data:canvas.toDataURL('image/jpeg',.95),...pptxgenContain(canvas.width,canvas.height,{x:0,y:0,w:width,h:height})});canvas.width=canvas.height=1;onProgress(i+1,doc.numPages);await new Promise(r=>setTimeout(r,0));}
  return pptx.write({outputType:'blob',compression:true});
}
