import * as T from 'three';
import { clamp, rng } from './river.js';

export function createSpray(env) {
  const random=rng(23426);
  const tint={value:new T.Color(0xe3e9e3)};
  const count=env.mobile?24:46;
  const cloudData=Array.from({length:count},()=>[random(),random(),random(),random()]);
  const palette={tint, opacity:{value:.14}};
  const mistMat=new T.ShaderMaterial({
    uniforms:palette, transparent:true, depthWrite:false, side:T.DoubleSide,
    vertexShader:`
      varying vec2 uv0;
      void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 uv0;uniform vec3 tint;uniform float opacity;
      void main(){
        vec2 p=uv0*2.-1.;float r=dot(p,p);
        float wisps=.7+.18*sin(p.x*13.+p.y*11.)+.09*cos(p.y*16.-p.x*7.);
        gl_FragColor=vec4(tint,exp(-r*4.9)*(1.-smoothstep(.24,1.,r))*wisps*opacity);
        #include <colorspace_fragment>
      }
    `
  });
  const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),mistMat,count);
  mist.frustumCulled=false;
  mist.renderOrder=12;
  const dropletData=Array.from({length:env.mobile?48:100},()=>[random(),random(),random(),random()]);
  const dropletMat=new T.MeshStandardMaterial({color:0xe1ebe3,roughness:.61,metalness:.12});
  const droplets=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),dropletMat,dropletData.length);
  droplets.frustumCulled=false;
  const particles=[];
  const dummy=new T.Object3D();
  env.scene.add(mist,droplets);

  return {
    blade(x,y,z,t) {
      const f=env.river.field(x,-z);
      for(let i=0;i<7;i++) particles.push({x,y,z,t,dx:f.vx*.35+(random()-.5)*1.48,dz:f.vz*.33+(random()-.5)*1.7,dy:1.35+random()*1.8});
      if(particles.length>48) particles.splice(0,particles.length-48);
    },
    update(s,t) {
      const r=env.river,fall=r.fallAt(s),active=Math.abs(fall-s)<61;
      const pool=fall+1.8;
      const poolY=r.base(pool);
      const centre=r.center(pool);
      const width=r.width(pool);
      mist.visible=active;
      palette.opacity.value=.18+.08*Math.min(1,r.rapid(pool));
      tint.value.copy(env.scene.fog.color).lerp(new T.Color(0xe5ede5),.55);
      if(active) {
        cloudData.forEach(([a,b,c,d],i)=>{
          const age=(d+t*(.22+.27*c))%1;
          const spread=(a-.5)*width*1.55;
          const sn=pool+age*(2+5*b);
          dummy.position.set(centre+spread+age*env.wind,poolY+.24+age*(1+2.0*c),-sn);
          dummy.quaternion.copy(env.camera.quaternion);
          dummy.scale.set(.52+age*3.7+c*.83,.38+age*2.3,.9);
          dummy.updateMatrix();mist.setMatrixAt(i,dummy.matrix);
        });
        mist.instanceMatrix.needsUpdate=true;
      }
      let used=0;
      if(active) {
        const budget=env.quality==='low'?36:dropletData.length-25;
        for(let i=0;i<budget;i++){
          const [a,b,c,d]=dropletData[i];
          const age=((t*(1.6+.9*c)+d)%1)*.72;
          const vy=1.9+b*3.2;
          const lateral=(a-.5)*width*1.5;
          const y=poolY+.07+vy*age-5.1*age*age;
          if(y<poolY)continue;
          dummy.position.set(centre+lateral+(a-.5)*age*1.2,y,-pool-.2-age*(1.1+1.8*b));
          const size=(.012+c*.030)*(1-.6*age);
          dummy.rotation.set(.5*a,.5*b,0);
          dummy.scale.set(size,size*(1.2+.5*age),size);
          dummy.updateMatrix();droplets.setMatrixAt(used++,dummy.matrix);
        }
      }
      for(let i=particles.length-1;i>=0;i--){
        const a=particles[i],age=t-a.t;
        if(age>.67){particles.splice(i,1);continue}
        if(used>=dropletData.length)break;
        const x=a.x+a.dx*age,z=a.z+a.dz*age,y=a.y+a.dy*age-5.4*age*age;
        if(y<r.base(-z)-.02)continue;
        dummy.position.set(x,y,z);
        dummy.scale.setScalar(clamp(.031*(1-age),.005,.03));
        dummy.updateMatrix();droplets.setMatrixAt(used++,dummy.matrix);
      }
      droplets.count=used;
      droplets.visible=used>0;
      droplets.instanceMatrix.needsUpdate=true;
    }
  };
}
