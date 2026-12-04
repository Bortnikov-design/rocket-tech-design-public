const pdfjs=await import(new URL('./vendor/pdf.mjs',import.meta.url).href);
pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.mjs',import.meta.url).href;
export async function openPDF(bytes){
  const task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false});
  task.onPassword=(update,reason)=>{const password=prompt(reason===2?'Неверный пароль. Попробуйте ещё раз:':'Пароль для открытия PDF:');if(password===null)task.destroy();else update(password);};
  const doc=await task.promise;
  if(doc.numPages>300){await doc.destroy();throw Error('Откройте PDF не более чем на 300 страниц.');}
  return doc;
}
export async function pdfPageCanvas(doc,index,width=1920){
  const page=await doc.getPage(index+1),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:width/base.width});
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  await page.render({canvasContext:canvas.getContext('2d'),viewport,background:'#ffffff'}).promise;
  return canvas;
}
