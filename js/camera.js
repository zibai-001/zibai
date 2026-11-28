import * as T from 'three';
import {clamp} from './river.js';
export function makeCamera(env,boat,input){
 const camera=env.camera,forward=new T.Vector3(),pos=new T.Vector3(),look=new T.Vector3(),eye=new T.Vector3(),heading=new T.Vector3();
 const aim=new T.Euler(0,0,0,'YXZ');
 const state={mode:'follow',view:'follow',yaw:0,pitch:0,mm:28,free:null,initialized:false};
 function change(mode){
  state.mode=mode;state.yaw=0;state.pitch=0;state.initialized=false;
  if(mode==='free'){
   state.free=camera.position.clone();aim.setFromQuaternion(camera.quaternion);state.yaw=aim.y;state.pitch=aim.x;
  }else state.view=mode;
  boat.model.traverse(o=>{if(o.material?.name==='Face'||o.name==='PilotHelmet')o.visible=mode!=='pilot'});
 }
 function update(dt,photo){
  const p=boat.position,r=env.river;
  heading.set(0,0,-1).applyQuaternion(boat.orientation);heading.y=0;heading.normalize();
  const angle=Math.atan2(-heading.x,-heading.z),yaw=state.mode==='free'?state.yaw:angle+state.yaw;
  aim.set(state.pitch,yaw,0);
  if(state.mode==='free'){
   const x=Number(input.has('KeyD'))-Number(input.has('KeyA'))+(Number(input.has('ArrowRight'))-Number(input.has('ArrowLeft')));
   const z=Number(input.has('KeyS'))-Number(input.has('KeyW'))+(Number(input.has('ArrowDown'))-Number(input.has('ArrowUp')));
   const y=Number(input.has('KeyE'))-Number(input.has('KeyQ'));
   forward.set(x,y,z).applyEuler(aim).multiplyScalar(dt*(input.has('ShiftLeft')?13:5.5));state.free.add(forward);pos.copy(state.free);
   const dz=clamp(pos.z,p.z-80,p.z+55);pos.z=dz;state.free.z=dz;
   const cx=r.center(-pos.z);pos.x=clamp(pos.x,cx-47,cx+47);state.free.x=pos.x;
   look.copy(pos).add(forward.set(0,0,-1).applyEuler(aim));
  }else if(state.mode==='pilot'){
   const localEye=boat.model.getObjectByName('Eye');if(localEye)localEye.getWorldPosition(eye);else eye.set(0,1.23,.09).applyQuaternion(boat.orientation).add(p);
   pos.copy(eye);look.copy(pos).add(forward.set(0,-.55,-1).applyEuler(aim));
  }else{
   forward.set(0,0,-1).applyEuler(new T.Euler(0,yaw,0,'YXZ'));
   pos.copy(p).addScaledVector(forward,-3.85);
   pos.y+=1.78+state.pitch*2.72;
   look.copy(p).addScaledVector(forward,4.55).add(new T.Vector3(0,.48,0));
  }
  const s=-pos.z;
  pos.y=Math.max(pos.y,r.terrain(pos.x,s)+.34,r.base(s)+.24);
  if(state.mode==='free')state.free.y=pos.y;
  if(!state.initialized)camera.position.copy(pos);else camera.position.lerp(pos,1-Math.exp(-dt*(state.mode==='follow'?6.1:24)));
  if(state.mode==='pilot'||state.mode==='free')look.sub(pos).add(camera.position);
  camera.lookAt(look);state.initialized=true;
  const fov=photo?T.MathUtils.radToDeg(2*Math.atan(36/(2*state.mm*Math.max(1,camera.aspect)))):state.mode==='pilot'?71:env.mobile?60:53;
  const next=clamp(fov,23,93);if(Math.abs(camera.fov-next)>.001){camera.fov=next;camera.updateProjectionMatrix()}
 }
 return {state,change,update,drag(dx,dy){state.yaw-=dx*.005;state.pitch=clamp(state.pitch-dy*.004,-1.2,1.2)},zoom(delta){state.mm=clamp(state.mm+delta,16,70)}}
}
