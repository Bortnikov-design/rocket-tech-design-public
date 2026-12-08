import assert from 'node:assert/strict';
import test from 'node:test';
import {outlineCommands, parseContour, pathData} from './outline-paths.mjs';

test('contours retain quadratic and cubic curves and a closed path', () => {
  const source='M 0 0 L 10 0 Q 11 0 11 1 C 11 2 10 3 9 3 Z';
  const commands=parseContour(source);
  assert.deepEqual(commands.map(command=>Object.keys(command)[0]), ['moveTo','lineTo','quadBezTo','cubicBezTo','close']);
  assert.deepEqual(parseContour(pathData(commands)),commands);
});

test('outline preserves the authored width and closed filled geometry', () => {
  const calls=[];
  class Path2D {
    constructor(d){calls.push(['path',d]);}
    dash(...args){calls.push(['dash',...args]);return this;}
    stroke(options){calls.push(['stroke',options]);return this;}
    toSVGString(){return 'M0 -.5 L10 -.5 L10 .5 L0 .5 Z';}
  }
  const canvas={Path2D,StrokeCap:{Round:'round'},StrokeJoin:{Round:'round'}};
  const result=outlineCommands([{moveTo:{x:0,y:0}},{lineTo:{x:10,y:0}}],1,canvas,true);
  assert.equal(calls.find(call=>call[0]==='stroke')[1].width,1);
  assert.deepEqual(calls.find(call=>call[0]==='dash'),['dash',5,5,0]);
  assert.deepEqual(result.at(-1),{close:{}});
  assert.throws(()=>outlineCommands([],0,canvas),/positive/);
});
