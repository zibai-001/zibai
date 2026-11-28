import * as T from 'three';
import {rng} from './river.js';
const modes={
 clear:{name:'晴天',fog:0x899e9e,density:.0044,sky:1,sun:2.85,hemi:1.68,env:.54,color:0xffe5c0,alt:52,wind:.22,rain:0},
 clouds:{name:'阴天',fog:0x9faeac,density:.009,sky:.91,sun:.72,hemi:1.82,env:.34,color:0xe9edf1,alt:44,wind:.44,rain:0},
 rain:{name:'雨天',fog:0x77898b,density:.015,sky:.56,sun:.30,hemi:1.25,env:.30,color:0xd7e4ef,alt:32,wind:.90,rain:1},
 mist:{name:'雾天',fog:0xb4c0b8,density:.045,sky:.98,sun:.42,hemi:1.74,env:.33,color:0xe7e7db,alt:42,wind:.10,rain:0},
 dusk:{name:'黄昏',fog:0xb3a38a,density:.009,sky:.67,sun:2.33,hemi:.92,env:.36,color:0xffbd7b,alt:9,wind:.29,rain:0}
};
export function makeWeather(env){

 const count=env.mobile?460:800,geo=new T.BufferGeometry(),arr=new Float32Array(count*6),random=rng(6432);
 const drops=Array.from({length:count},()=>[random()*25-12.5,random()*13,random()*29-15,random()]);
 geo.setAttribute('position',new T.BufferAttribute(arr,3).setUsage(T.DynamicDrawUsage));
 const material=new T.LineBasicMaterial({color:0xa8c1c6,transparent:true,opacity:0,depthWrite:false});
 const lines=new T.LineSegments(geo,material);lines.frustumCulled=false;lines.renderOrder=20;env.scene.add(lines);
 const colorA=new T.Color(),colorFog=new T.Color();let mode='clear',rain=0,clouds=0,dusk=0,altitude=52;
 function apply(key){if(modes[key])mode=key}
 function update(dt,t,boat){
  const q=modes[mode],a=1-Math.exp(-dt*1.2),lerp=(x,y)=>x+(y-x)*a;
  const {scene,sun,hemi}=env;
  clouds=lerp(clouds,mode==='clear'||mode==='dusk'?0:mode==='clouds'?.94:1);
  dusk=lerp(dusk,mode==='dusk'?1:0);
  altitude=lerp(altitude,q.alt);
  scene.fog.color.lerp(colorFog.set(q.fog),a);scene.fog.density=lerp(scene.fog.density,q.density);
  scene.backgroundIntensity=lerp(scene.backgroundIntensity,q.sky);scene.environmentIntensity=lerp(scene.environmentIntensity,q.env);
  env.skyDome.update({blend:clouds,dusk,brightness:scene.backgroundIntensity,fog:scene.fog.color});
  sun.color.lerp(colorA.set(q.color),a);sun.intensity=lerp(sun.intensity,q.sun);hemi.intensity=lerp(hemi.intensity,q.hemi);
  env.wind=lerp(env.wind,q.wind);rain=lerp(rain,q.rain);env.waterFx.u.uRain.value=rain;
  if(env.groundWetness)env.groundWetness.value=rain;
  sun.target.position.copy(boat.position);sun.position.set(boat.position.x-32,boat.position.y+altitude,boat.position.z-24);
  lines.visible=rain>.015;material.opacity=rain*.5;
  if(lines.visible){
   const c=env.camera.position;
   for(let i=0;i<count;i++){const [x,y,z,v]=drops[i],h=(y+13000-t*(8+6*v))%13-4,k=i*6;
    arr[k]=c.x+x+h*.10;arr[k+1]=c.y+h;arr[k+2]=c.z+z;
    arr[k+3]=arr[k]-.037*env.wind;arr[k+4]=arr[k+1]-(.22+v*.38);arr[k+5]=arr[k+2]+.065
   }geo.attributes.position.needsUpdate=true
  }
 }
 return {apply,update,get mode(){return mode},get rain(){return rain},get wind(){return env.wind},get name(){return modes[mode].name}};
}
