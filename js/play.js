import {River,clamp} from './river.js';
import {createScene} from './environment.js';
import {Boat,prepareModels,releaseModels} from './boat.js';
import {loadForest} from './forest.js';
import {createSpray} from './spray.js';
import {createSchools} from "./wildlife.js";
import {makeCamera} from './camera.js';
import {makeWeather} from './weather.js';
import {makeAudio} from './audio.js';
import {exportPNG} from './photo.js';

export async function openRun(canvas,seed,entry,ui){
 const river=new River(seed),env=createScene(canvas,river,ui.quality);
 prepareModels(env.renderer);
 const boat=await Boat.create(river);
 await Promise.all([boat.loadModel(env.scene),loadForest(env,boat)]);
 const input={has(key){return ui.keys.has(key)||Array.from(ui.touches.values()).includes(key)}};
 const camera=makeCamera(env,boat,input),weather=makeWeather(env),spray=createSpray(env),schools=createSchools(env),audio=makeAudio();
 let ts=performance.now(),time=0,acc=0,active=true,lastImpact=-10,frames=0,sample=0,fps=60,lowStreak=0;
 let raf;
 const startAt=entry==='falls'?river.firstFall-11:0;
 function reset(from=entry){const s=from==='falls'?river.firstFall-11:0;boat.reset(s);env.stream(s);env.updateForest(s,time);acc=0;camera.change('follow');lastImpact=-10}
 reset(entry);
 boat.onImpact=()=>{if(time-lastImpact>.33){audio.play('wood',boat.position,.34);lastImpact=time}};
 boat.onStroke=(side,splash)=>{
  env.waterFx.splash(splash.x,splash.z,time);spray.blade(splash.x,river.base(-splash.z),splash.z,time);audio.play('paddle',splash,.48)
 };
 function recover(){const s=boat.s;boat.reset(s+1.8);env.stream(boat.s);env.updateForest(boat.s,time);camera.state.initialized=false;ui.toast('已回到航道')}
 function frame(now){
  if(!active)return;
  raf=requestAnimationFrame(frame);
  const raw=(now-ts)*.001;ts=now;
  if(!ui.isRunning())return;
  const dt=clamp(raw,0,.32);time+=dt;sample+=raw;frames++;
  const photo=ui.isPhoto();
  if(!photo){
   const touch=Array.from(ui.touches.values()),both=input.has('Space')||input.has('KeyW')||input.has('ArrowUp');
   if(both||input.has('KeyA')||input.has('ArrowLeft')||touch.includes('left'))boat.stroke(0);
   if(both||input.has('KeyD')||input.has('ArrowRight')||touch.includes('right'))boat.stroke(1);
   acc+=dt;boat.time=time-acc;
   while(acc>=1/60){boat.step(1/60);acc-=1/60}
   boat.updateRig();
   if(Math.abs(boat.position.x-river.center(boat.s))>river.width(boat.s)+9||boat.position.y<river.base(boat.s)-6||Math.abs(boat.orientation.x)>.8||Math.abs(boat.orientation.z)>.8)recover()
  }
  env.stream(boat.s);env.updateForest(boat.s,time);
  camera.update(dt,photo);weather.update(dt,time,boat);spray.update(boat.s,time);schools.update(boat.s,time);audio.update(env.camera,boat,river,weather);
  env.frame++;
  env.waterFx.draw(boat,env.scene,env.camera,time);
  env.renderer.render(env.scene,env.camera);
  if(sample>2.3){
   fps=frames/sample;sample=0;frames=0;lowStreak=fps<28?lowStreak+1:0;
   if(lowStreak>=2&&env.quality!=='low'&&ui.quality==='auto'){
    env.applyQuality(env.quality==='high'?'balanced':'low');lowStreak=0;
   }
  }
 }

 raf=requestAnimationFrame(frame);
 return {seed,startAt,reset,recover,camera,weather,audio,save(){exportPNG(env,boat,time,seed,ui.toast)},
  dispose(){
   active=false;cancelAnimationFrame(raf);audio.toggle(false);window.removeEventListener('resize',env.resize);releaseModels();
   for(const [key,group] of env.chunks)env.remove(key,group);
   const tex = new Set();env.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();for(const m of Array.isArray(o.material)?o.material:[o.material])if(m){for(const v of Object.values(m))if(v?.isTexture)tex.add(v);m.dispose()}});
   tex.add(env.sky);tex.add(env.environmentPhoto);for(const t of tex)t.dispose();
   env.waterFx.dispose();env.skyDome.dispose();env.disposeForest?.();audio.dispose();env.renderer.dispose();boat.events.free();boat.world.free();
  }
 };
}
