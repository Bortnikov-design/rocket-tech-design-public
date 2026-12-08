// PDF exporters can drop open custom-path strokes. Fill their actual contours.
export function pathData(commands) {
  return commands.map(c => c.moveTo ? `M${c.moveTo.x} ${c.moveTo.y}` :
    c.lineTo ? `L${c.lineTo.x} ${c.lineTo.y}` :
    c.quadBezTo ? `Q${c.quadBezTo.x1} ${c.quadBezTo.y1} ${c.quadBezTo.x} ${c.quadBezTo.y}` :
    c.cubicBezTo ? `C${c.cubicBezTo.x1} ${c.cubicBezTo.y1} ${c.cubicBezTo.x2} ${c.cubicBezTo.y2} ${c.cubicBezTo.x} ${c.cubicBezTo.y}` : 'Z').join(' ');
}
export function parseContour(d) {
  const tokens = d.match(/[MLQCZ]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || [];
  const commands = [];
  for (let i=0;i<tokens.length;) {
    const op=tokens[i++];const n=k=>Array.from({length:k},()=>Number(tokens[i++]));
    if(op==='M'){const [x,y]=n(2);commands.push({moveTo:{x,y}});}
    else if(op==='L'){const [x,y]=n(2);commands.push({lineTo:{x,y}});}
    else if(op==='Q'){const [x1,y1,x,y]=n(4);commands.push({quadBezTo:{x1,y1,x,y}});}
    else if(op==='C'){const [x1,y1,x2,y2,x,y]=n(6);commands.push({cubicBezTo:{x1,y1,x2,y2,x,y}});}
    else if(op==='Z')commands.push({close:{}});
    else throw Error('Unsupported contour command: '+op);
  }
  return commands;
}
export function outlineCommands(commands,width,canvas,dashed=false) {
  if (!Number.isFinite(width) || width <= 0) throw Error('Stroke width must be positive');
  let p=new canvas.Path2D(pathData(commands));
  if(dashed)p=p.dash(5,5,0);
  p=p.stroke({width,cap:canvas.StrokeCap.Round,join:canvas.StrokeJoin.Round});
  return parseContour(p.toSVGString());
}
