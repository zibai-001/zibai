import * as T from 'three';
import { hashSeed, rng } from './river.js';

function daceGeometry() {
  const p=[],n=[],t=[],c=[];
  const ringCount=18,sides=11;
  for(let i=0;i<=ringCount;i++) {
    const a=i/ringCount;
    const tapered=Math.sin(Math.PI*a)**.84;
    const cross=.024*tapered*(1-.52*a);
    const depth=.034*tapered*(1-.24*a);
    for(let j=0;j<=sides;j++) {
      const v=j/sides*Math.PI*2;
      const x=Math.cos(v), y=Math.sin(v);
      p.push(cross*x,depth*y+.006*(1-a),a*.235-.113);
      n.push(x,y,(a-.55)*.46);
      const back=y>.26, belly=y<-.25;
      const tone=back?[.18,.22,.135]:belly?[.66,.65,.48]:[.40,.46,.34];
      c.push(...tone);
      if(i&&j){const k=i*(sides+1)+j;t.push(k-sides-2,k-sides-1,k,k-sides-2,k,k-1)}
    }
  }
  const fin=(a,b,d,shade)=>{
    const i=p.length/3;
    p.push(...a,...b,...d);
    n.push(1,0,0,1,0,0,1,0,0);
    c.push(...shade,...shade,...shade);
    t.push(i,i+1,i+2);
  };
  const tail=[.31,.34,.24],membrane=[.27,.26,.18];
  fin([0,0,.099],[0,.045,.172],[0,.007,.151],tail);
  fin([0,0,.099],[0,.007,.151],[0,-.041,.173],tail);
  fin([0,.019,-.044],[0,.035,-.018],[0,.029,.018],membrane);
  fin([.012,-.006,-.067],[.051,-.014,-.016],[.016,-.013,-.028],membrane);
  fin([-.012,-.006,-.067],[-.051,-.014,-.016],[-.016,-.013,-.028],membrane);
  const geo=new T.BufferGeometry();
  geo.setIndex(t);
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(c,3));
  return geo;
}

export function createSchools(env) {
  const rngLocal=rng(hashSeed(env.river.seed+'|dace'));
  const count=22;
  const time={value:0};
  const material=new T.MeshStandardMaterial({vertexColors:true,metalness:.11,roughness:.54,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.swimTime=time;
    shader.vertexShader='uniform float swimTime;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed.x+=max(0.,position.z+.025)*.19*sin(swimTime*8.2+position.z*31.+instanceMatrix[3].x);
    `);
  };
  const school=new T.InstancedMesh(daceGeometry(),material,count);
  school.frustumCulled=false;
  const fish=Array.from({length:count},(_,i)=>({
    lateral:rngLocal()*.22, length:rngLocal()*7.1, phase:rngLocal()*6.283, scale:1.0+rngLocal()*.59,
    side:i<15?-1:1
  }));
  const model=new T.Object3D();
  env.scene.add(school);
  return {
    update(s,t) {
      const zone=env.river.zone(s);
      const start=zone.index*300+7.3;
      school.visible=Math.abs(s-start)<53;
      if (!school.visible) return;
      time.value=t;
      fish.forEach((data,i)=>{
        const rr=env.river;
        const z=start+data.length+Math.sin(t*.15+data.phase)*1.8;
        const x=rr.center(z)+data.side*rr.width(z)*(.60+data.lateral)+Math.sin(t*.5+data.phase)*.32;
        const bed=rr.terrain(x,z),surface=rr.base(z);
        model.position.set(x,Math.min(surface-.105,bed+.12+Math.sin(t*.45+data.phase)*.05),-z);
        model.rotation.set(.025,Math.PI+rr.tangent(z)+.25*Math.cos(t*.35+data.phase),0);
        model.scale.setScalar(data.scale);
        model.updateMatrix();
        school.setMatrixAt(i,model.matrix);
      });
      school.instanceMatrix.needsUpdate=true;
    }
  };
}
