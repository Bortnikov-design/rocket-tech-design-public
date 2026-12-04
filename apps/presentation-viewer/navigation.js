export const clampIndex=(index,total)=>Math.max(0,Math.min(Math.max(0,total-1),index));
// One gesture, one slide. Trackpad inertia must never run through the whole deck.
export class WheelPager{
  constructor(){this.last=-Infinity;this.lockUntil=0;this.fired=false;this.delta=0;}
  reset(){this.last=-Infinity;this.fired=false;this.delta=0;this.lockUntil=0;}
  step(delta,now){
    if(!Number.isFinite(delta)||Math.abs(delta)<.3)return 0;
    if(now-this.last>200&&now>=this.lockUntil){this.fired=false;this.delta=0;}
    this.last=now;
    if(this.fired||now<this.lockUntil)return 0;
    if(Math.sign(delta)!==Math.sign(this.delta))this.delta=0;
    this.delta+=delta;
    if(Math.abs(this.delta)<28)return 0;
    this.fired=true;this.lockUntil=now+450;return Math.sign(this.delta);
  }
}
