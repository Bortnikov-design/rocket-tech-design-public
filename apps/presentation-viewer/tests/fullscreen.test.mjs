import test from 'node:test';
import assert from 'node:assert/strict';
import {bindFullscreenControls} from '../navigation.js';

test('fullscreen chrome is revealed by motion and fades after the last motion, even with focused controls',()=>{
  const classes=new Set(),listeners=new Map(),timers=new Map();let sequence=0,changed=0;
  const root={fullscreenElement:null,body:{classList:{add:v=>classes.add(v),remove:v=>classes.delete(v)}},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),querySelector:()=>{throw Error('Focus must not pin controls');}};
  const cleanup=bindFullscreenControls({root,onFullscreenChange:()=>changed++,schedule:(fn,delay)=>{assert.equal(delay,1800);timers.set(++sequence,fn);return sequence;},cancel:id=>timers.delete(id)});
  listeners.get('pointermove')();assert.equal(timers.size,0);
  root.fullscreenElement={};listeners.get('fullscreenchange')();assert.equal(classes.has('controls-visible'),false);assert.equal(changed,1);
  listeners.get('pointermove')();assert.equal(classes.has('controls-visible'),true);assert.equal(timers.size,1);
  const first=sequence;listeners.get('pointermove')();assert.equal(timers.has(first),false);assert.equal(timers.size,1);
  const fire=timers.get(sequence);timers.delete(sequence);fire();assert.equal(classes.has('controls-visible'),false);
  listeners.get('pointermove')();root.fullscreenElement=null;listeners.get('fullscreenchange')();assert.equal(classes.has('controls-visible'),false);assert.equal(timers.size,0);
  cleanup();assert.equal(listeners.size,0);
});
