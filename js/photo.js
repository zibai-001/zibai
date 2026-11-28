export function exportPNG(env,boat,time,seed,status){
 env.waterFx.draw(boat,env.scene,env.camera,time,true);
 env.renderer.render(env.scene,env.camera);
 env.renderer.domElement.toBlob(blob=>{
  if(!blob){status('未能生成截图');return}
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='RIVER-'+seed+'-'+Math.round(boat.s)+'m.png';
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);
  status('PNG 已保存')
 },'image/png');
}
