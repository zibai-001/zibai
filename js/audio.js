import {asset} from './assets.js';
import {clamp} from './river.js';
export function makeAudio(){
 let ctx,master,buffers={},loops={},enabled=false,error=null,loading;
 const names=['river','wind','birds','rain','rapids','waterfall','paddle','wood'];
 const set3=(obj,p)=>{obj.positionX.value=p.x;obj.positionY.value=p.y;obj.positionZ.value=p.z};
 const panner=()=>{const p=ctx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=6;p.maxDistance=140;p.rolloffFactor=1.05;return p};
 async function toggle(on){
  enabled=on;
  if(!on){if(master)master.gain.setTargetAtTime(0,ctx.currentTime,.11);return false}
  if(!ctx){const Audio=window.AudioContext||window.webkitAudioContext;ctx=new Audio();master=ctx.createGain();master.gain.value=0;master.connect(ctx.destination)}
  await ctx.resume();master.gain.setTargetAtTime(.74,ctx.currentTime,.17);
  if(!loading)loading=Promise.all(names.map(async(name,i)=>{
   const response=await fetch(asset('assets/audio/'+name+'.mp3'));if(!response.ok)throw new Error('音频读取失败');
   const b=await ctx.decodeAudioData(await response.arrayBuffer());buffers[name]=b;if(i>=6)return;
   const source=ctx.createBufferSource();source.buffer=b;source.loop=true;
   const g=ctx.createGain();g.gain.value=0;source.connect(g);let p;
   if(name==='wind'||name==='rain')g.connect(master);else{p=panner();g.connect(p);p.connect(master)}
   source.start(0,b.duration*(i*.119));loops[name]={g,p,source}
  })).catch(e=>{error=e;loading=null;throw e});
  await loading;return enabled
 }
 function update(cam,boat,river,weather){
  if(!ctx||!enabled)return;
  set3(ctx.listener,cam.position);const d=cam.getWorldDirection(cam.position.clone());ctx.listener.forwardX.value=d.x;ctx.listener.forwardY.value=d.y;ctx.listener.forwardZ.value=d.z;
  const fall=river.fallAt(boat.s),rapid=river.rapid(boat.s),p=boat.position,pt={x:p.x,y:p.y,z:p.z};
  function mix(name,gain,at){const a=loops[name];if(!a)return;a.g.gain.setTargetAtTime(gain,ctx.currentTime,.2);if(a.p&&at)set3(a.p,at)}
  mix('river',.32+.063*clamp(boat.speed,0,5),pt);mix('wind',.11+.23*weather.wind);
  mix('rain',weather.rain*.48);mix('birds',weather.rain>.3?.014:weather.mode==='dusk'?.105:.22,{x:river.center(boat.s+12)+14,y:p.y+7,z:p.z-11});
  mix('rapids',rapid*.56,{x:river.center(boat.s+5),y:p.y,z:p.z-5});
  mix('waterfall',.73,{x:river.center(fall),y:river.base(fall+2),z:-fall})
 }
 function play(name,pos,vol){
  if(!enabled||!buffers[name])return;
  const s=ctx.createBufferSource(),p=panner(),g=ctx.createGain();s.buffer=buffers[name];s.playbackRate.value=.92+Math.random()*.16;
  set3(p,pos);g.gain.value=vol;s.connect(p);p.connect(g);g.connect(master);s.onended=()=>{p.disconnect();g.disconnect()};s.start()
 }
 return {toggle,update,play,dispose(){enabled=false;if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});},get ready(){return !!buffers.wood&&!!buffers.waterfall},get error(){return error}};
}
