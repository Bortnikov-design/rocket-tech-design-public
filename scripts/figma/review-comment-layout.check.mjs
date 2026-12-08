import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source = await fs.readFile(new URL('./review-comment-layout.js',import.meta.url),'utf8');
const box = (x,y,width,height) => ({x,y,width,height});
const nodes = {
  slide:{absoluteBoundingBox:box(0,0,1920,1080)},
  card:{absoluteBoundingBox:box(984,636,880,308)},
  list:{id:'list',absoluteBoundingBox:box(1072,888,760,24)},
  axis:{id:'axis',absoluteBoundingBox:box(56,505,44,25)},
  hero:{id:'hero',absoluteBoundingBox:box(994,232,410,250)},
  metricCard:{absoluteBoundingBox:box(984,250,880,354)},
};
const orange={r:0.949,g:0.475,b:0.192};
nodes.color={id:'color',fills:[{type:'SOLID',color:{...orange},boundVariables:{color:{id:'accent'}}}]};
const context=vm.createContext({figma:{getNodeByIdAsync:async id=>nodes[id],variables:{
  getVariableByIdAsync:async()=>({resolveForConsumer:()=>({value:orange})})}}});
vm.runInContext(source,context);
const check=specs=>context.reviewCommentLayout(specs);
const list=[{id:'list',within:'card',inset:32}];
assert.equal((await check(list)).passed,true);
nodes.list.absoluteBoundingBox.y=913;
assert.equal((await check(list)).issues[0].code,'CARD_CONTENT_PADDING');
nodes.list.absoluteBoundingBox.y=888;
const axis=[{id:'axis',region:{root:'slide',x:48,y:250,width:60,height:650}}];
assert.equal((await check(axis)).passed,true);
nodes.axis.absoluteBoundingBox.x=1024;
assert.equal((await check(axis)).issues[0].code,'ROLE_REGION');
const metric=ink=>[{id:'hero',inkWithin:{id:'metricCard',padding:32,maxTop:40,bounds:ink}}];
assert.equal((await check(metric(box(1016,282,360,151)))).passed,true);
assert.equal((await check(metric(box(1016,360,360,151)))).issues[0].code,'METRIC_TOP_ANCHOR');
assert.equal((await check([{id:'color',boundColors:true}])).passed,true);
nodes.color.fills[0].color={r:0,g:0,b:0};
assert.equal((await check([{id:'color',boundColors:true}])).issues[0].code,'BOUND_COLOR_RESOLUTION');
console.log('PASS: padding, axis role, metric ink top and resolved colors; valid and broken cases.');
