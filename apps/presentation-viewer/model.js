const HEX=/^#[0-9a-f]{6}$/i;
export function validateDeck(input){
  if(!input||typeof input!=='object'||!Array.isArray(input.slides)||!input.slides.length)throw Error('В исходнике нет слайдов.');
  const width=input.width??1920,height=input.height??1080;
  if(![width,height].every(n=>Number.isFinite(n)&&n>=100&&n<=10000)||input.slides.length>300)throw Error('Неподдерживаемый размер презентации.');
  if(typeof input.title!=='string'||input.title.length>500)throw Error('Укажите название презентации.');
  const slides=input.slides.map((s,i)=>{
    if(!HEX.test(s.background)||!Array.isArray(s.elements)||s.elements.length>1500)throw Error(`Некорректный слайд ${i+1}.`);
    const elements=s.elements.map(e=>{
      if(!['text','rect','ellipse','line','image','wordmark'].includes(e.type))throw Error(`Неизвестный элемент на слайде ${i+1}.`);
      if(!['x','y','w','h'].every(k=>Number.isFinite(e[k]))||e.w<0||e.h<0||e.x<0||e.y<0||e.x+e.w>width+1||e.y+e.h>height+1)throw Error(`Элемент выходит за границы слайда ${i+1}.`);
      for(const k of ['fill','stroke','color'])if(e[k]!==undefined&&!HEX.test(e[k]))throw Error(`Некорректный цвет на слайде ${i+1}.`);
      if(e.type==='text'&&(typeof e.text!=='string'||e.text.length>20000||!Number.isFinite(e.size)||e.size<6||e.size>1000))throw Error(`Некорректный текст на слайде ${i+1}.`);
      if(e.type==='text'&&e.valign!==undefined&&!['top','middle','bottom'].includes(e.valign))throw Error('Некорректное вертикальное выравнивание.');
      if(e.type==='image'&&(typeof e.src!=='string'||!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(e.src)))throw Error('Изображения в JSON должны быть встроены в файл.');
      return {...e};
    });return {id:String(s.id??i+1),title:String(s.title??`Слайд ${i+1}`).slice(0,500),background:s.background,elements};
  });return {version:1,title:input.title,width,height,slides};
}
export function wrapText(text,maxWidth,measure){
  const result=[];
  for(const para of text.split('\n')){
    if(!para){result.push('');continue;}let line='';
    for(const word of para.split(/ +/)){
      const next=line?line+' '+word:word;
      if(line&&measure(next)>maxWidth){result.push(line);line=word;}else line=next;
    }result.push(line);
  }return result;
}
export function layoutText(e,measure,inkMetrics){
  if(typeof inkMetrics!=='function')throw Error('Для позиционирования текста нужны метрики загруженного шрифта.');
  const lines=wrapText(e.text,e.w,measure),leading=e.leading??e.size*1.25;
  const metrics=lines.map(s=>inkMetrics(s));
  const inkHeight=(lines.length-1)*leading+metrics[0].ascent+metrics.at(-1).descent;
  const offset=e.valign==='middle'?(e.h-inkHeight)/2:e.valign==='bottom'?e.h-inkHeight:0;
  const fontAscent=metrics[0].fontAscent??metrics[0].ascent,fontDescent=metrics[0].fontDescent??metrics[0].descent;
  const firstBaseline=e.valign==='middle'||e.valign==='bottom'?e.y+offset+metrics[0].ascent:e.y+fontAscent+Math.max(0,(leading-fontAscent-fontDescent)/2);
  const positions=lines.map((text,i)=>{
    const m=metrics[i];
    const x=e.align==='center'?e.x+e.w/2-(m.right-m.left)/2:e.align==='right'?e.x+e.w-m.right:e.x+m.left;
    return {text,x,baseline:firstBaseline+i*leading,width:m.width,ascent:m.ascent,descent:m.descent,left:m.left,right:m.right,fontAscent:m.fontAscent??m.ascent};
  });
  return {lines,leading,positions,inkHeight,overflow:inkHeight>e.h+2};
}
