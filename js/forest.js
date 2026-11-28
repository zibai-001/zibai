import * as T from 'three';
import { gltfLoader } from './boat.js';
import { asset } from './assets.js';
import { CHUNK_LENGTH, hashSeed, rng } from './river.js';
import { loadTreeCanopies } from './woodland.js';

const canopy = [
  ['fir_tree_01-0',.421,15,26], ['fir_tree_01-1',.422,15,27],
  ['pine_tree_01-0',.498,14,24], ['pine_tree_01-1',.461,14,24],
  ['fir_sapling-0',.745,3,6], ['fir_sapling-1',.69,3,7]
];

function breeze(mat, uniforms, spread) {
  mat.onBeforeCompile=shader=>{
    shader.uniforms.riverTime=uniforms.time;
    shader.uniforms.riverWind=uniforms.wind;
    shader.vertexShader='uniform float riverTime,riverWind;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        float gust=sin(riverTime*1.1+instanceMatrix[3].x*.73+instanceMatrix[3].z*.23);
        gust+=.25*sin(riverTime*2.7+instanceMatrix[3].z*.55);
        transformed.x+=riverWind*gust*max(0.,position.y)*${spread.toFixed(4)};
      #endif
    `);
  };
  mat.customProgramCacheKey=()=>String(spread);
}

function meshParts(gltf) {
  const parts=[];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(node=>{
    if (!node.isMesh) return;
    const geo=node.geometry.clone();
    for (const name of ['position','normal','tangent']) {
      const a=geo.getAttribute(name);
      if (!a || a.array instanceof Float32Array) continue;
      const f=new Float32Array(a.count*a.itemSize);
      for (let i=0;i<a.count;i++) {
        const j=i*a.itemSize;
        f[j]=a.getX(i); f[j+1]=a.getY(i); f[j+2]=a.getZ(i);
        if(a.itemSize===4) f[j+3]=a.getW(i);
      }
      geo.setAttribute(name,new T.BufferAttribute(f,a.itemSize));
    }
    geo.applyMatrix4(node.matrixWorld);
    geo.computeBoundingBox();
    parts.push({geo,mat:node.material});
    node.geometry.dispose();
  });
  return parts;
}

function setupGround(env, loader, sharedTextures) {
  const texture=(name,color=false)=>{
    const tx=loader.load(asset('assets/'+name+'.webp'));
    tx.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
    tx.wrapS=tx.wrapT=T.RepeatWrapping;
    tx.anisotropy=env.mobile?2:4;
    sharedTextures.add(tx);
    return tx;
  };
  const ground=env.ground;
  ground.normalMap=texture('forest_ground_04_normal');
  ground.roughnessMap=texture('forest_ground_04_rough');
  ground.normalScale.set(.58,.58);
  const bed={
    color:texture('dry_river_pebbles_color',true), normal:texture('dry_river_pebbles_normal'),
    rough:texture('dry_river_pebbles_rough'), ao:texture('dry_river_pebbles_ao')
  };
  const cliff={
    color:texture('rock_face_03_color',true), normal:texture('rock_face_03_normal'),
    rough:texture('rock_face_03_rough'), ao:texture('rock_face_03_ao')
  };
  const wet={ value:0 };
  env.groundWetness=wet;
  ground.onBeforeCompile=shader=>{
    for (const [group,items] of Object.entries({bed,cliff})) {
      for (const [suffix,tx] of Object.entries(items)) shader.uniforms[group+'_'+suffix]={value:tx};
    }
    shader.uniforms.stormWetness=wet;
    shader.vertexShader='attribute float wetness, steepness; varying vec3 terrainPoint; varying vec2 strata;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      terrainPoint=(modelMatrix*vec4(position,1.)).xyz;
      strata=vec2(wetness,steepness);
    `);
    shader.fragmentShader=`
      varying vec3 terrainPoint; varying vec2 strata; uniform float stormWetness;
      uniform sampler2D bed_color,bed_normal,bed_rough,bed_ao,cliff_color,cliff_normal,cliff_rough,cliff_ao;
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 land=texture2D(map,vMapUv).rgb;
      vec2 bedUV=terrainPoint.xz*.94;
      vec2 cliffUV=vec2(terrainPoint.z*.71+terrainPoint.x*.34,terrainPoint.y*.66);
      float riverbank=clamp(strata.x,0.,1.);
      float exposed=clamp(strata.y*(1.-riverbank*.88),0.,1.);
      float bedOcclusion=texture2D(bed_ao,bedUV).r;
      float cliffOcclusion=texture2D(cliff_ao,cliffUV).r;
      vec3 aggregate=texture2D(bed_color,bedUV).rgb*mix(.75,1.02,bedOcclusion);
      vec3 granite=texture2D(cliff_color,cliffUV).rgb*mix(.71,1.19,cliffOcclusion);
      diffuseColor.rgb*=mix(mix(land,aggregate,riverbank),granite,exposed)*
                         (1.-stormWetness*(.23+exposed*.15));
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float bedR=texture2D(bed_rough,bedUV).r;
      float cliffR=texture2D(cliff_rough,cliffUV).r;
      roughnessFactor=mix(mix(roughnessFactor,bedR*.69,riverbank),cliffR*.89,exposed);
      roughnessFactor=max(.18,roughnessFactor-stormWetness*.18-riverbank*.13);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
      vec3 a=texture2D(bed_normal,bedUV).xyz*2.-1.;
      vec3 b=texture2D(cliff_normal,cliffUV).xyz*2.-1.;
      vec3 sandstone=normalize(mix(a,b,exposed));
      sandstone.xy*=.49;
      normal=normalize(mix(normal,tbn*sandstone,max(riverbank,exposed)*.79));
      #endif
    `);
  };
  ground.needsUpdate=true;
}

export async function loadForest(env, boat) {
  const loader=new T.TextureLoader(), gltf=gltfLoader();
  const uniforms={time:{value:0},wind:{value:.2}};
  const sharedTextures=new Set();
  const sharedMaterials=new Set();
  const sharedGeometry=new Set();
  const register=(p)=>{
    for(const mat of Array.isArray(p.mat)?p.mat:[p.mat])sharedMaterials.add(mat);
    sharedGeometry.add(p.geo);
    for(const item of Object.values(p.mat))if(item?.isTexture)sharedTextures.add(item);
    return p;
  };
  const readModel=name=>gltf.loadAsync(asset('assets/'+name+'.glb')).then(meshParts);
  const [[rocks, ferns, fir, pine], needles, sprites] = await Promise.all([
    Promise.all(['rock_moss_set_01','fern_02','fir_tree_01','pine_tree_01'].map(readModel)),
    loadTreeCanopies(),
    Promise.all(canopy.map(async ([name,aspect,min,max])=>{
      const map=await loader.loadAsync(asset('assets/'+name+'.webp'));
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=2;
      const geo=new T.PlaneGeometry(aspect,1).translate(0,.5,0);
      const mat=new T.MeshStandardMaterial({map,alphaTest:.45,side:T.DoubleSide,roughness:.96,color:0xd4ddcc});
      breeze(mat,uniforms,.029);
      return register({geo,mat,min,max});
    }))
  ]);
  for (const f of ferns) breeze(f.mat,uniforms,.065);
  needles.flat().forEach(p=>breeze(p.mat,uniforms,.012));
  const trunks=[fir,pine].map(t=>t.filter(part=>{
    if (!part.mat.alphaTest) return true;
    part.geo.dispose(); part.mat.map?.dispose(); part.mat.dispose();
    return false;
  }));
  const trees=trunks.map((bits,i)=>{
    const box=new T.Box3();
    const full=needles[i][0];
    for(const p of [...bits, full]) box.union(p.geo.boundingBox);
    return {bits, full, mid:needles[i][1], height:box.max.y-box.min.y, ground:box.min.y};
  });
  [...rocks,...ferns,...trunks.flat(),...needles.flat()].forEach(register);
  setupGround(env,loader,sharedTextures);

  // Sawn cross sections and bark come from the same tree material as the rooted trees.
  const logBark=loader.load(asset('assets/log-bark.webp'));
  logBark.colorSpace=T.SRGBColorSpace;
  logBark.wrapS=logBark.wrapT=T.RepeatWrapping;
  logBark.repeat.set(1,3);
  const trunkMat=new T.MeshStandardMaterial({map:logBark,color:0x8f8066,roughness:.88});
  const cutMat=new T.MeshStandardMaterial({map:logBark,color:0x947d57,roughness:.85});
  const logGeo=new T.CylinderGeometry(.18,.27,1,13,4);
  const logPosition=logGeo.attributes.position;
  for(let i=0;i<logPosition.count;i++) {
    const x=logPosition.getX(i),z=logPosition.getZ(i),y=logPosition.getY(i);
    const ridge=1+.065*Math.sin(x*48+z*23+y*8);
    logPosition.setXYZ(i,x*ridge,y,z*ridge);
  }
  logGeo.computeVertexNormals();
  const logPart=register({geo:logGeo,mat:[trunkMat,cutMat,cutMat]});
  sharedMaterials.add(trunkMat);sharedMaterials.add(cutMat);sharedTextures.add(logBark);

  const transform=new T.Object3D();
  const temp=new T.Vector3();
  const matrix=new T.Matrix4();
  const color=new T.Color();
  const farLod=[{...sprites[0]},{...sprites[2]}];

  env.decorate=(group,id)=>{
    const river=env.river, random=rng(hashSeed(river.seed+'|forest-v2|'+id));
    const range=(a,b)=>a+(b-a)*random();
    const batches=new Map();
    const rockColliders=[];
    const logs=[];
    const start=id*CHUNK_LENGTH;
    function collect(part,detail,shade) {
      if (!batches.has(part)) batches.set(part,{detail,items:[]});
      batches.get(part).items.push([transform.matrix.clone(),shade]);
    }
    function add(part,x,y,s,scale,yaw,shade=1,detail='any') {
      transform.position.set(x,y,-s);
      transform.rotation.set(0,yaw,0);
      transform.scale.copy(typeof scale==='number'?temp.setScalar(scale):scale);
      transform.updateMatrix();
      collect(part,detail,shade);
    }

    function boulder(rock,x,s,radius,height,rot,embedded) {
      const bounds=rock.geo.boundingBox;
      bounds.getSize(temp);
      const sx=radius*2/Math.max(temp.x,temp.z);
      const sy=sx*height;
      const placement=embedded ?? Math.min(river.terrain(x,s),
        river.terrain(x-radius*.48,s),river.terrain(x+radius*.48,s)) + (bounds.max.y-bounds.min.y)*sy-.065;
      const position=new T.Vector3(x,placement-bounds.max.y*sy,-s);
      const scale=new T.Vector3(sx,sy,sx*range(.86,1.13));
      add(rock,x,position.y,s,scale,rot,range(.76,1.04));
      const near=Math.abs(x-river.center(s))<river.width(s)+1.25;
      if(!near||radius<.27) return;
      const src=rock.geo.attributes.position;
      const vertices=[];
      matrix.copy(transform.matrix);
      matrix.setPosition(0,0,0);
      for(let k=0;k<src.count;k+=Math.max(1,Math.floor(src.count/113))) {
        temp.fromBufferAttribute(src,k).applyMatrix4(matrix);
        vertices.push(temp.x,temp.y,temp.z);
      }
      rockColliders.push([new Float32Array(vertices),position]);
    }

    for (const {x,s,radius,crown,variant,angle} of river.obstacles(id)) {
      boulder(rocks[variant],x,s,radius,range(.63,.98),angle,crown);
    }
    for (let j=0;j<26;j++) {
      const s=start+range(.5,35.5),side=random()<.5?-1:1;
      const w=river.width(s),bank=range(-1.0,11);
      const x=river.center(s)+side*(w+bank);
      const radius=range(.38,1.12)*(j%5===0?2.78:1);
      boulder(rocks[Math.floor(random()*rocks.length)],x,s,radius,range(.59,1.15),range(0,6.28));
    }

    for (const side of [-1,1]) {
      for(let j=0;j<22;j++) {
        const s=start+(j+range(.12,.91))/22*CHUNK_LENGTH;
        const bank=range(j%3===0?1.32:4.6,16.8);
        const x=river.center(s)+side*(river.width(s)+bank);
        const y=river.terrain(x,s);
        const cliff=Math.abs(river.terrain(x+.5,s)-river.terrain(x-.5,s));
        if (cliff>1.53 && j%3!==0) continue;
        const tree=trees[Math.floor(random()*trees.length)];
        const height=range(j%5?9:2.55,j%5?17.5:6.75);
        const scale=height/tree.height;
        const turn=range(0,6.28),shade=range(.64,1.08);
        const planted=y-tree.ground*scale-.22;
        for(const part of tree.bits) add(part,x,planted,s,scale,turn,shade,'trunk');
        add(tree.mid,x,planted,s,scale,turn,shade,'mid');
        add(tree.full,x,planted,s,scale,turn,shade,'near');
        // Reuse the same tree position and height when its detailed band retires.
        add(farLod[tree===trees[0]?0:1],x,y-.19,s,height,turn,shade*.91,'remote');
      }
      for(let j=0;j<35;j++) {
        const s=start+range(0,CHUNK_LENGTH), bank=range(21.5,64);
        const x=river.center(s)+side*(river.width(s)+bank);
        const y=river.terrain(x,s);
        const part=sprites[Math.floor(random()*4)];
        const size=range(part.min,part.max);
        const yaw=range(0,Math.PI);
        add(part,x,y-.61,s,size,yaw,range(.65,.99),'distant');
        if(j%2===0) add(part,x,y-.61,s,size,yaw+1.59,.78,'distant');
      }
      for(let j=0;j<39;j++) {
        const s=start+range(.3,35.7);
        const x=river.center(s)+side*(river.width(s)+range(.15,4.8));
        const y=river.terrain(x,s);
        const plant=ferns[Math.floor(random()*ferns.length)];
        add(plant,x,y-.006,s,range(.62,1.50),range(0,6.28),range(.62,1.14),'plants');
      }
    }

    if(id%3===1 || id===0) {
      const s=start+range(7.8,27.5),side=random()<.5?-1:1;
      const c=river.center(s),w=river.width(s);
      const a=new T.Vector3(c+side*(w+1.7),river.terrain(c+side*(w+1.7),s)+.15,-s);
      const dest=c+side*w*.49;
      const b=new T.Vector3(dest,Math.max(river.terrain(dest,s+4)+.22,river.base(s+4)+.13),-s-4);
      const direction=b.clone().sub(a);
      transform.position.copy(a).add(b).multiplyScalar(.5);
      transform.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),direction.clone().normalize());
      transform.scale.set(1,direction.length(),1);
      transform.updateMatrix();
      collect(logPart,'any',.73);
      logs.push([a,b,.20]);
    }

    for (const [part,{detail,items}] of batches) {
      const mesh=new T.InstancedMesh(part.geo,part.mat,items.length);
      mesh.userData.shared=true;
      mesh.userData.detail=detail;
      mesh.userData.rock=rocks.includes(part);
      mesh.castShadow=detail==='trunk'||detail==='near'||mesh.userData.rock;
      mesh.receiveShadow=detail!=='distant';
      items.forEach(([transform,luma],i)=>{
        mesh.setMatrixAt(i,transform);
        mesh.setColorAt(i,color.setRGB(luma,luma*range(.99,1.13),luma*range(.87,1.03)));
      });
      if(part.mat.alphaTest&&mesh.castShadow) {
        mesh.customDepthMaterial=new T.MeshDepthMaterial({
          depthPacking:T.RGBADepthPacking,map:part.mat.map,alphaTest:part.mat.alphaTest,side:T.DoubleSide
        });
      }
      group.add(mesh);
    }
    group.userData.collision=rockColliders;
    group.userData.logs=logs;
  };

  env.recycle=group=>{
    for(const c of group.userData.colliders||[])boat.world.removeCollider(c,false);
    for(const o of group.children)if(o.isInstancedMesh){o.customDepthMaterial?.dispose();o.dispose()}
  };

  env.updateForest=(s,t)=>{
    uniforms.time.value=t;
    uniforms.wind.value=env.wind;
    const id=Math.floor(s/CHUNK_LENGTH);
    for (const [key,group] of env.chunks) {
      const delta=Math.abs(key-id),high=env.quality==='high';
      for (const mesh of group.children) {
        const detail=mesh.userData.detail;
        if(detail==='trunk')mesh.visible=delta<=2;
        if(detail==='near')mesh.visible=high && delta<=1;
        if(detail==='mid')mesh.visible=delta<=2 && (!high||delta>1);
        if(detail==='remote')mesh.visible=delta>2;
        if(detail==='plants')mesh.visible=delta<=(high?2:1);
        if(detail==='distant')mesh.visible=env.quality!=='low'||delta<4;
      }
      if (delta<=2 && !group.userData.colliders) {
        const hull=[boat.bank(group.children[0].geometry)];
        for(const [v,p] of group.userData.collision){const c=boat.rock(v,p);if(c)hull.push(c)}
        for(const info of group.userData.logs) hull.push(boat.log(...info));
        group.userData.colliders=hull;
      } else if(delta>2 && group.userData.colliders){
        for(const c of group.userData.colliders)boat.world.removeCollider(c,false);
        group.userData.colliders=null;
      }
    }
  };
  env.disposeForest=()=>{
    for(const item of sharedGeometry)item.dispose();
    for(const item of sharedMaterials)item.dispose();
    for(const item of sharedTextures)item.dispose();
    env.ground.dispose();
    env.ground.map.dispose();
  };
}
