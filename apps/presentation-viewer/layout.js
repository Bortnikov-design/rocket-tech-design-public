import {wrapText,layoutText} from './model.js';
const text=(value,x,y,w,h,size,color,weight=400,extra={})=>({type:'text',text:value,x,y,w,h,size,color,weight,...extra});
function textHeight(value,width,size,weight,leading,measure){
  const lines=wrapText(value,width,s=>measure(s,size,weight).width);
  return lines.length*leading;
}
// Measure first; assign one shared heading/body grid to the whole card row.
export function cardRow({id,x,y,w,items,palette,padding=32,paddingY=padding,gap=12,titleSize=40,titleLeading=48,bodySize=30,bodyLeading=40,markerGap=20,bodyGap=24,badgeSize=28,badgeFontSize=18},measure){
  const width=(w-gap*(items.length-1))/items.length,inner=width-padding*2;
  const headingHeight=Math.ceil(Math.max(...items.map(i=>textHeight(i.title,inner,titleSize,500,titleLeading,measure))));
  const bodyHeight=Math.ceil(Math.max(...items.map(i=>textHeight(i.body,inner,bodySize,400,bodyLeading,measure))));
  const height=Math.ceil(paddingY*2+badgeSize+markerGap+headingHeight+bodyGap+bodyHeight),elements=[];
  items.forEach((item,i)=>{
    const left=x+i*(width+gap),group=`${id}-${i+1}`,numberY=y+paddingY,headingY=numberY+badgeSize+markerGap,bodyY=headingY+headingHeight+bodyGap;
    elements.push({type:'rect',x:left,y,w:width,h:height,fill:palette.support,radius:16,group,layoutRole:'card',padding,paddingY,markerGap,bodyGap},
      {type:'ellipse',x:left+padding,y:numberY,w:badgeSize,h:badgeSize,fill:palette.accent,group,layoutRole:'badge'},
      text(String(i+1),left+padding,numberY,badgeSize,badgeSize,badgeFontSize,palette.paper,500,{align:'center',valign:'middle',leading:badgeSize,group,layoutRole:'badge-number'}),
      text(item.title,left+padding,headingY,inner,headingHeight,titleSize,palette.ink,500,{leading:titleLeading,group,layoutRole:'card-heading'}),
      text(item.body,left+padding,bodyY,inner,bodyHeight,bodySize,palette.ink,400,{leading:bodyLeading,group,layoutRole:'card-body'}));
  });return {elements,height,bottom:y+height};
}

// One measured text stack: equal visible top/bottom space, explicit title/body gap.
export function textPanel({id,x,y,w,h,title,body,palette,padding=32,gap=24},measure){
 const inner=w-padding*2;
 const heading=text(title,x+padding,0,inner,100,28,palette.ink,500,{leading:36,valign:'middle',group:id,layoutRole:'panel-heading'});
 const paragraph=text(body,x+padding,0,inner,150,34,palette.ink,400,{leading:44,valign:'middle',group:id,layoutRole:'panel-body'});
 for(const e of [heading,paragraph])e.h=layoutText(e,s=>measure(s,e.size,e.weight).width,s=>measure(s,e.size,e.weight)).inkHeight;
 const inset=(h-heading.h-gap-paragraph.h)/2;
 if(inset<padding)throw Error('Text panel needs more vertical space');
 heading.y=y+inset;paragraph.y=heading.y+heading.h+gap;
 return [{type:'rect',x,y,w,h,fill:palette.support,radius:16,group:id,layoutRole:'text-panel',padding,gap},heading,paragraph];
}

export function table({id,x,y,widths,headers,rows,palette,headerHeight=80,rowHeight=148,padding=24}){
  const elements=[],width=widths.reduce((a,b)=>a+b,0);
  let left=x;headers.forEach((value,i)=>{elements.push(text(value,left+padding,y,widths[i]-padding*2,headerHeight,26,palette.ink,500,{valign:'middle',group:`${id}-header`,layoutRole:'table-cell'}));left+=widths[i];});
  rows.forEach((row,r)=>{const top=y+headerHeight+r*rowHeight;elements.push({type:'rect',x,y:top,w:widths[0],h:rowHeight,fill:palette.support,radius:0});let left=x;
    row.forEach((value,c)=>{elements.push(text(value,left+padding,top+padding,widths[c]-padding*2,rowHeight-padding*2,c===0?36:28,palette.ink,c===0?500:400,{leading:36,valign:'middle',group:`${id}-row-${r}`,layoutRole:'table-cell',cellTop:top,cellHeight:rowHeight}));left+=widths[c];});
    elements.push({type:'line',x,y:top+rowHeight,w:width,h:0,stroke:palette.gray,strokeWidth:1});
  });return {elements,bottom:y+headerHeight+rows.length*rowHeight};
}

export function auditDeckLayout(deck,measure){
  const issues=[];let cards=0,badges=0,cells=0;
  const near=(a,b,tolerance=1)=>Math.abs(a-b)<=tolerance;
  for(let index=0;index<deck.slides.length;index++){
    const slide=deck.slides[index],groups=new Map(),boxes=[];
    for(const e of slide.elements){
      if(e.group){if(!groups.has(e.group))groups.set(e.group,[]);groups.get(e.group).push(e);}
      if(e.type!=='text')continue;
      const m=layoutText(e,s=>measure(s,e.size,e.weight??400).width,s=>measure(s,e.size,e.weight??400));
      const ink=m.positions.filter(p=>p.text).map(p=>({x:p.x-p.left,y:p.baseline-p.ascent,w:p.left+p.right,h:p.ascent+p.descent}));
      const top=Math.min(...ink.map(b=>b.y)),bottom=Math.max(...ink.map(b=>b.y+b.h));
      if(m.overflow||ink.some(b=>b.x<e.x-1||b.x+b.w>e.x+e.w+1||b.y<e.y-1||b.y+b.h>e.y+e.h+1))issues.push({slide:index+1,kind:'text-outside-own-frame',text:e.text});
      if(e.layoutRole==='table-cell'){cells++;if(!near((top+bottom)/2,e.y+e.h/2,.5))issues.push({slide:index+1,kind:'table-cell-not-centered',text:e.text});}
      boxes.push({e,ink,top,bottom});
    }
    for(const [group,es]of groups){
      const panel=es.find(e=>e.layoutRole==='text-panel');
      if(panel){const head=boxes.find(b=>b.e.group===group&&b.e.layoutRole==='panel-heading'),body=boxes.find(b=>b.e.group===group&&b.e.layoutRole==='panel-body');
        if(!head||!body||!near(head.top-panel.y,panel.y+panel.h-body.bottom,.5)||!near(body.top-head.bottom,panel.gap,.5)||!near(head.ink[0].x-panel.x,panel.padding,.5)||!near(body.ink[0].x-panel.x,panel.padding,.5))issues.push({slide:index+1,kind:'text-panel-spacing',group});
      }
      const frame=es.find(e=>e.layoutRole==='card');if(!frame)continue;cards++;
      const circle=es.find(e=>e.layoutRole==='badge'),number=es.find(e=>e.layoutRole==='badge-number'),heading=es.find(e=>e.layoutRole==='card-heading'),body=es.find(e=>e.layoutRole==='card-body');
      if(!circle||!number||!heading||!body){issues.push({slide:index+1,kind:'incomplete-card',group});continue;}
      badges++;const n=boxes.find(b=>b.e===number),h=boxes.find(b=>b.e===heading),b=boxes.find(b=>b.e===body);
      const ink=n.ink[0];
      if(!near(ink.x+ink.w/2,circle.x+circle.w/2,.5)||!near(ink.y+ink.h/2,circle.y+circle.h/2,.5))issues.push({slide:index+1,kind:'badge-not-optically-centered',group});
      if(!near(circle.x-frame.x,frame.padding)||!near(circle.y-frame.y,frame.paddingY??frame.padding)||!near(heading.y-(circle.y+circle.h),frame.markerGap)||!near(body.y-heading.y-heading.h,frame.bodyGap))issues.push({slide:index+1,kind:'card-spacing',group});
      if(b.bottom>frame.y+frame.h-(frame.paddingY??frame.padding)+1)issues.push({slide:index+1,kind:'card-bottom-padding',group});
    }
    for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)for(const a of boxes[i].ink)for(const b of boxes[j].ink){const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);if(w>2&&h>2)issues.push({slide:index+1,kind:'text-overlap',a:boxes[i].e.text,b:boxes[j].e.text});}
  }
  return {slides:deck.slides.length,cards,badges,tableCells:cells,issues};
}
