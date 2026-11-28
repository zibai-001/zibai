const byId=name=>document.getElementById(name);
const canvas=byId('river'),landing=byId('landing'),hud=byId('hud'),load=byId('load');
const seedField=byId('seed'),qualityField=byId('quality'),pausePanel=byId('pause-panel');
const params=new URLSearchParams(location.search);
const keys=new Set(),touches=new Map();
const movement=['KeyA','KeyD','KeyW','KeyS','KeyQ','KeyE','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','ShiftLeft'];
const controls=document.querySelectorAll('[data-paddle],[data-move]');
const readSetting=(key,fallback)=>{
  try {return localStorage.getItem('river-'+key)??fallback}
  catch {return fallback}
};
function remember(key,value){
  try {localStorage.setItem('river-'+key,value)}
  catch {}
}

let run, pendingModule, booting=false, running=false, paused=false, photo=false, hidden=false;
let sound=readSetting('sound','on')==='on', notice;
seedField.value=(params.get('seed')||'0427').slice(0,24);
const storedQuality=readSetting('quality','auto');
qualityField.value=['auto','low','balanced','high'].includes(storedQuality)?storedQuality:'auto';

function toast(message){
  const n=byId('toast');
  n.textContent=message;
  n.hidden=false;
  clearTimeout(notice);
  notice=setTimeout(()=>{n.hidden=true},2200);
}

function clearInput(){
  keys.clear();
  touches.clear();
  for(const b of controls)b.classList.remove('held');
}
window.addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearInput()});

function syncSound(){
  const button=byId('sound');
  button.textContent=sound?'开启':'关闭';
  button.setAttribute('aria-pressed',String(sound));
  run?.audio.toggle(sound&&running&&!paused).catch(()=>toast('音频读取失败'));
}

function hideInterface(value){
  hidden=value;
  hud.hidden=!running||value;
  byId('restore').hidden=!value;
}

function refreshCamera(){
  if(!run)return;
  const {view,mode,mm}=run.camera.state;
  byId('view').textContent=view==='pilot'?'第一人称':'第三人称';
  byId('lens').value=mm;
  byId('focal').value=mm+' mm';
  byId('touch-camera').hidden=!(photo&&mode==='free');
  byId('touch').hidden=photo||paused;
}

function changeView(){
  if(!run)return;
  const next=run.camera.state.view==='follow'?'pilot':'follow';
  run.camera.change(next);
  byId('shot').value=next;
  refreshCamera();
  canvas.focus();
}

function setPhoto(on){
  if(!run||!running||paused)return;
  photo=on;
  clearInput();
  hideInterface(false);
  byId('framing').hidden=!photo;
  byId('camera-panel').hidden=!photo;
  byId('photo').setAttribute('aria-pressed',String(photo));
  if(!on){
    run.camera.change(run.camera.state.view);
    byId('shot').value=run.camera.state.view;
  }
  refreshCamera();
}

function pause(){
  if(!running||paused)return;
  clearInput();
  if(hidden)hideInterface(false);
  paused=true;
  pausePanel.showModal();
  syncSound();
  refreshCamera();
}

function resume(){
  paused=false;
  if(pausePanel.open)pausePanel.close();
  syncSound();
  refreshCamera();
  canvas.focus();
}

function returnToMenu(){
  if(pausePanel.open)pausePanel.close();
  paused=false;
  running=false;
  photo=false;
  clearInput();
  hideInterface(false);
  landing.hidden=false;
  syncSound();
  byId('start').focus();
}

byId('shuffle').onclick=()=>{seedField.value=crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase()};
byId('start').onclick=start;
byId('route').onsubmit=e=>{e.preventDefault();start()};
byId('help').onclick=()=>byId('instructions').showModal();
byId('help-close').onclick=()=>byId('instructions').close();
byId('pause').onclick=pause;
byId('resume').onclick=resume;
pausePanel.oncancel=e=>{e.preventDefault();resume()};
byId('recover').onclick=()=>{run?.recover();resume()};
byId('menu').onclick=returnToMenu;
byId('restore').onclick=()=>hideInterface(false);
byId('hide').onclick=()=>hideInterface(true);
byId('view').onclick=changeView;
byId('photo').onclick=()=>setPhoto(!photo);
byId('photo-close').onclick=()=>setPhoto(false);
byId('save').onclick=()=>{if(photo)run.save()};
byId('weather').onchange=e=>{run?.weather.apply(e.target.value);canvas.focus()};
byId('shot').onchange=e=>{run.camera.change(e.target.value);refreshCamera()};
byId('lens').oninput=e=>{run.camera.state.mm=Number(e.target.value);refreshCamera()};
byId('sound').onclick=()=>{sound=!sound;remember('sound',sound?'on':'off');syncSound()};
qualityField.onchange=()=>remember('quality',qualityField.value);
syncSound();

window.addEventListener('keydown',e=>{
  if(!running||paused||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea'))return;
  if(movement.includes(e.code)){
    if(e.code==='Space'&&e.target.matches('button'))return;
    e.preventDefault();
    keys.add(e.code);
  }
  if(e.repeat)return;
  if(e.code==='KeyV')changeView();
  if(e.code==='KeyP')setPhoto(!photo);
  if(e.code==='KeyH'&&photo)hideInterface(!hidden);
  if(e.code==='KeyF'&&!photo)run.recover();
  if(e.code==='Enter'&&photo&&!e.target.matches('button'))run.save();
  if(e.code==='Escape') photo?setPhoto(false):pause();
});
window.addEventListener('keyup',e=>keys.delete(e.code));

for(const button of controls){
  const command=button.dataset.paddle||button.dataset.move;
  button.addEventListener('pointerdown',e=>{
    if(!running||paused)return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,command);
    button.classList.add('held');
  });
  const release=e=>{
    touches.delete(e.pointerId);
    if(!Array.from(touches.values()).includes(command))button.classList.remove('held');
  };
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,release);
}

let drag;
canvas.addEventListener('pointerdown',e=>{
  if(!running||paused||drag)return;
  canvas.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
});
canvas.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  run.camera.drag(e.clientX-drag.x,e.clientY-drag.y);
  drag.x=e.clientX;drag.y=e.clientY;
});
for(const type of ['pointerup','pointercancel','lostpointercapture'])
  canvas.addEventListener(type,e=>{if(drag?.id===e.pointerId)drag=null});
canvas.addEventListener('wheel',e=>{
  if(!photo)return;
  e.preventDefault();
  run.camera.zoom(Math.sign(e.deltaY)*2);
  refreshCamera();
},{passive:false});

async function start(){
  if(booting)return;
  const seed=seedField.value.trim()||'0427';
  const quality=qualityField.value;
  const entry=params.get('entry')==='falls'?'falls':'upstream';
  seedField.value=seed;
  booting=true;
  byId('start').disabled=true;
  load.hidden=false;
  load.textContent='正在准备河道…';
  try{
    const {openRun}=await(pendingModule??=import('./play.js'));
    if(run?.seed===seed&&run.quality===quality){
      run.reset(entry);
    }else{
      run?.dispose();
      run=null;
      run=await openRun(canvas,seed,entry,{
        keys,touches,toast,quality,isRunning:()=>running&&!paused,isPhoto:()=>photo
      });
      run.quality=quality;
    }
    run.weather.apply(byId('weather').value);
    run.camera.change('follow');
    byId('shot').value='follow';
    running=true;
    landing.hidden=true;
    setPhoto(false);
    syncSound();
    canvas.focus();
  }catch(error){
    console.error(error);
    load.textContent=/WebGL/i.test(error.message)?'浏览器无法启用 WebGL 2。':'河道加载失败，请重试。';
  }finally{
    load.hidden=running;
    byId('start').disabled=false;
    booting=false;
  }
}
