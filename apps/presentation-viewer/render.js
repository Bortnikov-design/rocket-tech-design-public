import {layoutText} from './model.js';
const NS='http://www.w3.org/2000/svg';
const ctx=document.createElement('canvas').getContext('2d');
const words=new Map();
export async function prepareFonts(){await Promise.all([300,400,500].map(w=>document.fonts.load(`${w} 32px Stratos`)));await document.fonts.ready;}
export async function prepareWordmarks(){for(const dark of [false,true]){const r=await fetch(`./assets/wordmark-${dark?'white':'black'}.svg`);if(!r.ok)throw Error('Не удалось загрузить фирменный знак.');words.set(dark,await r.text());}}
export function wordmarkSVG(dark=false){return words.get(dark);}
export function measureText(text,size,weight=400){ctx.font=`${weight} ${size}px Stratos`;return ctx.measureText(text).width;}
export function measureInk(text,size,weight=400){ctx.font=`${weight} ${size}px Stratos`;const m=ctx.measureText(text);return{width:m.width,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent,fontAscent:m.fontBoundingBoxAscent,fontDescent:m.fontBoundingBoxDescent};}
export function textLines(e){return layoutText(e,s=>measureText(s,e.size,e.weight??400),s=>measureInk(s,e.size,e.weight??400));}
const node=(tag,attrs={})=>{const el=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))if(v!==undefined)el.setAttribute(k,String(v));return el;};
export function renderSlide(deck,slide){
  const svg=node('svg',{viewBox:`0 0 ${deck.width} ${deck.height}`,role:'img','aria-label':slide.title});
  svg.append(node('rect',{width:deck.width,height:deck.height,fill:slide.background}));
  for(const e of slide.elements){
    let el;
    if(e.type==='rect')el=node('rect',{x:e.x,y:e.y,width:e.w,height:e.h,rx:e.radius??0,fill:e.fill??'none',stroke:e.stroke,'stroke-width':e.strokeWidth??1});
    else if(e.type==='ellipse')el=node('ellipse',{cx:e.x+e.w/2,cy:e.y+e.h/2,rx:e.w/2,ry:e.h/2,fill:e.fill??'none',stroke:e.stroke,'stroke-width':e.strokeWidth??1});
    else if(e.type==='line')el=node('line',{x1:e.x,y1:e.y,x2:e.x+e.w,y2:e.y+e.h,stroke:e.stroke??'#000000','stroke-width':e.strokeWidth??1});
    else if(e.type==='text'){
      el=node('g',{fill:e.color??'#000000','font-family':'Stratos, Arial, sans-serif','font-weight':e.weight??400,'font-size':e.size});
      for(const p of textLines(e).positions){const t=node('text',{x:p.x,y:p.baseline,'xml:space':'preserve'});t.textContent=p.text;el.append(t);}
    }else if(e.type==='image')el=node('image',{x:e.x,y:e.y,width:e.w,height:e.h,href:e.src,preserveAspectRatio:'xMidYMid meet'});
    else if(e.type==='wordmark'){
      const parsed=new DOMParser().parseFromString(wordmarkSVG(!!e.dark),'image/svg+xml');const original=parsed.documentElement;el=node('g',{transform:`translate(${e.x} ${e.y}) scale(${e.w/132} ${e.h/20})`});for(const path of original.querySelectorAll('path'))el.append(path.cloneNode(true));
    }
    if(el){if(e.opacity!==undefined)el.setAttribute('opacity',String(e.opacity));svg.append(el);}
  }return svg;
}
