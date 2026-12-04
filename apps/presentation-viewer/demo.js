import {cardRow,table,textPanel} from './layout.js';
const C={ink:'#000000',paper:'#FFFFFF',accent:'#F87528',support:'#FEF1E9',gray:'#9C9C9C',line:'#F0F0F0'};
const text=(text,x,y,w,h,size=32,color=C.ink,weight=400,extra={})=>({type:'text',text,x,y,w,h,size,color,weight,...extra});
const rect=(x,y,w,h,fill,radius=16,extra={})=>({type:'rect',x,y,w,h,fill,radius,...extra});
const line=(x,y,w,color=C.gray)=>({type:'line',x,y,w,h:0,stroke:color,strokeWidth:1});
const base=(title,kicker='ДЕМОНСТРАЦИЯ ПРОСМОТРЩИКА',dark=false)=>[
  text(kicker,60,56,1500,30,18,dark?C.paper:C.ink,500),{type:'wordmark',x:1732,y:56,w:132,h:20,dark},
  text(title,60,116,1800,150,56,dark?C.paper:C.ink,500,{leading:65})
];
const foot=(n,dark=false)=>[text('Rocket Tech · Учебный пример, не данные клиента',60,1004,1500,24,16,dark?C.gray:C.ink),text(String(n).padStart(2,'0')+' / 07',1720,1004,140,24,16,dark?C.gray:C.ink,400,{align:'right'})];
export function createDemoDeck(measure){
  const focus=cardRow({id:'focus',x:56,y:280,w:1808,palette:C,padding:40,paddingY:64,gap:16,badgeSize:28,badgeFontSize:18,markerGap:32,titleSize:48,titleLeading:58,bodySize:36,bodyLeading:48,bodyGap:24,items:[
    {title:'ОДНА МЫСЛЬ',body:'Слайд целиком помещается на экране. Полотно не нужно прокручивать вниз.'},
    {title:'ПОНЯТНЫЙ РИТМ',body:'Одно движение скролла — один слайд. Стрелки работают точно так же.'},
    {title:'НИЧЕГО ЛИШНЕГО',body:'Навигация и скачивание под рукой. Всё внимание — самой презентации.'}
  ]},measure);
  const workflow=cardRow({id:'workflow',x:56,y:280,w:1808,palette:C,padding:40,paddingY:64,gap:16,badgeSize:28,badgeFontSize:18,markerGap:24,titleSize:44,titleLeading:52,bodyGap:20,items:[
    {title:'СОБРАТЬ',body:'Один исходник содержит текст,\nгеометрию, изображения и цвета.'},
    {title:'ПОКАЗАТЬ',body:'Просмотрщик показывает\nслайды в нужном порядке.'},
    {title:'ПЕРЕДАТЬ',body:'PDF — для просмотра.\nPowerPoint — для работы.'}
  ]},measure);
  const formats=table({id:'formats',x:60,y:320,widths:[420,680,700],palette:C,
    headers:['ФОРМАТ','ДЛЯ ЧЕГО','ЧТО МОЖНО РЕДАКТИРОВАТЬ'],
    rows:[['PDF','Отправить, распечатать, согласовать','Сохранённый вид слайдов'],['PowerPoint','Продолжить работу с презентацией','Текст и фигуры из исходной модели'],['Исходник JSON','Открыть презентацию здесь снова','Содержимое и геометрия слайдов']]});
  return {version:1,title:'Rocket Tech · Демонстрация',width:1920,height:1080,slides:[
 {id:'cover',title:'Презентация. Без лишнего.',background:C.paper,elements:[
  text('ROCKET TECH / ПРОСМОТР ПРЕЗЕНТАЦИЙ',60,56,1400,30,18,C.ink,500),{type:'wordmark',x:1732,y:56,w:132,h:20},
  text('ПРЕЗЕНТАЦИЯ.\nБЕЗ ЛИШНЕГО.',60,240,1600,280,112,C.ink,500,{leading:124}),
  ...textPanel({id:'cover-panel',x:60,y:700,w:1800,h:232,palette:C,title:'ОДИН СЛАЙД НА ЭКРАНЕ',body:'Листайте скроллом или стрелками клавиатуры.\nМасштаб подстроится под размер окна.'},measure),...foot(1)]},
 {id:'focus',title:'Внимание — содержанию',background:C.paper,elements:[...base('ВНИМАНИЕ — СОДЕРЖАНИЮ'),
 ...focus.elements,...foot(2)]},
 {id:'data',title:'Акцент помогает читать данные',background:C.paper,elements:[...base('АКЦЕНТ ПОМОГАЕТ ЧИТАТЬ ДАННЫЕ','ПРИМЕР КОМПОЗИЦИИ / УЧЕБНЫЕ ДАННЫЕ'),
  rect(60,320,540,600,C.ink),text('КЛЮЧЕВОЙ ПОКАЗАТЕЛЬ',92,352,476,36,22,C.paper,500),text('70 %',92,420,476,224,184,C.accent,500,{leading:210}),text('Выделенный сегмент\nучебной выборки.',92,788,476,100,30,C.paper,400,{leading:40,valign:'bottom'}),
  text('СОСТАВ ВЫБОРКИ',680,330,1160,48,28,C.ink,500),
  ...[['Выделенный сегмент',70,C.accent],['Вторая группа',22,C.gray],['Третья группа',8,C.gray]].flatMap(([label,value,color],i)=>{const y=470+i*146;return[text(label,680,y,450,44,28,C.ink,400,{valign:'middle'}),rect(1160,y,Math.round(value*7.9),44,color,6),text(String(value)+' %',1160,y+58,650,40,26,C.ink,500)];}),...foot(3)]},
 {id:'formats',title:'Просмотр и передача',background:C.paper,elements:[...base('ПРОСМОТР И ПЕРЕДАЧА'),
  ...formats.elements,
  text('У готового PDF и изображений PPTX сохраняет страницы как изображения.',60,924,1800,36,22),...foot(4)]},
 {id:'workflow',title:'От исходника к просмотру',background:C.paper,elements:[...base('ОТ ИСХОДНИКА К ПРОСМОТРУ'),
 ...workflow.elements,
  rect(56,workflow.bottom+32,1808,112,C.accent),text('ОДНА ПРЕЗЕНТАЦИЯ — В БРАУЗЕРЕ И В ФАЙЛЕ',88,workflow.bottom+32,1744,112,36,C.paper,500,{valign:'middle'}),...foot(5)]},
 {id:'divider',title:'Материалы',background:C.paper,elements:[text('ДЕМОНСТРАЦИЯ / ОТБИВКА',60,56,1400,30,18,C.ink,500),{type:'wordmark',x:1732,y:56,w:132,h:20},text('МАТЕРИАЛЫ',60,136,1700,132,88,C.ink,500,{leading:104}),...foot(6)]},
 {id:'closing',title:'Спасибо за внимание',background:C.ink,elements:[{type:'wordmark',x:1732,y:56,w:132,h:20,dark:true},text('СПАСИБО ЗА ВНИМАНИЕ',60,136,1650,132,88,C.paper,500,{leading:104}),text('Теперь можно открыть свою презентацию\nили скачать этот учебный пример.',60,770,1650,120,36,C.paper,400,{leading:48}),...foot(7,true)]}
]};
}
