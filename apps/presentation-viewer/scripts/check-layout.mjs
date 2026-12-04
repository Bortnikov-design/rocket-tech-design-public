import {GlobalFonts,createCanvas} from '@napi-rs/canvas';
import {createDemoDeck} from '../demo.js';
import {auditDeckLayout} from '../layout.js';
import {prepareAssets} from './prepare-assets.mjs';
const {fontPaths}=await prepareAssets();
for(const [weight,name] of [[300,'Light'],[400,'Regular'],[500,'Medium']]) {
  if(!GlobalFonts.registerFromPath(fontPaths[name],`Stratos-${weight}`))throw Error(`Не удалось зарегистрировать Stratos ${name}`);
}
const ctx=createCanvas(1,1).getContext('2d');
function measure(text,size,weight=400){ctx.font=`${size}px Stratos-${weight}`;const m=ctx.measureText(text);return {width:m.width,left:m.actualBoundingBoxLeft,right:m.actualBoundingBoxRight,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent,fontAscent:m.fontBoundingBoxAscent,fontDescent:m.fontBoundingBoxDescent};}
const deck=createDemoDeck(measure);
const report=auditDeckLayout(deck,measure);
for(const [i,slide] of deck.slides.entries()) for(const e of slide.elements){
 if(e.layoutRole==='badge'&&(e.w!==28||e.h!==28))report.issues.push({slide:i+1,kind:'agreed-badge-size',expected:28});
 if(e.layoutRole==='badge-number'&&(e.size!==18||e.weight!==500||e.color!=='#FFFFFF'))report.issues.push({slide:i+1,kind:'agreed-number-style',expected:'18 Medium white'});
}
console.log(JSON.stringify(report,null,2));
if(report.issues.length)process.exitCode=1;
