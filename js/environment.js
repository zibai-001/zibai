import * as T from 'three';
import { asset } from './assets.js';
import { CHUNK_LENGTH, clamp } from './river.js';
import { createWater, makeWaterMaps } from './water.js';
import { buildSky } from './sky.js';

function grid(rows, cols, project) {
  const positions = [];
  const colors = [];
  const uv = [];
  const indices = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++) {
      const p = project(col / cols, row / rows);
      positions.push(p[0], p[1], p[2]);
      uv.push(p[3], p[4]);
      colors.push(...(p[5] ?? [1,1,1]));
      if (!row || !col) continue;
      const d = row * (cols + 1) + col;
      indices.push(d-cols-2,d-cols-1,d,d-cols-2,d,d-1);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return geometry;
}

export function createScene(canvas, river, selectedQuality = 'auto') {
  const mobile = matchMedia('(pointer:coarse)').matches || innerWidth < 740;

  const renderer = new T.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
  const gl=renderer.getContext();
  const rendererInfo=gl.getExtension('WEBGL_debug_renderer_info');
  const backend=rendererInfo?gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL):'';
  const software=/SwiftShader|llvmpipe|Software Rasterizer/i.test(backend);
  const quality=selectedQuality==='auto'?(software?'low':mobile?'balanced':'high'):selectedQuality;
  const camera = new T.PerspectiveCamera(52, innerWidth/innerHeight, .09, 640);
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0xa7b4ac,.008);

  const loader = new T.TextureLoader();
  const sky = loader.load(asset('assets/valley-sky.webp'));
  const environmentPhoto=loader.load(asset('assets/alps.webp'));
  environmentPhoto.colorSpace=T.SRGBColorSpace;
  environmentPhoto.mapping=T.EquirectangularReflectionMapping;
  sky.colorSpace = T.SRGBColorSpace;
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.environment = environmentPhoto;
  scene.environmentRotation.y = 1.8;
  scene.backgroundIntensity = .68;
  scene.environmentIntensity = .44;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const hemi = new T.HemisphereLight(0xd6e3df,0x534a3b,1.30);
  const sun = new T.DirectionalLight(0xffe5c7,2.35);
  sun.position.set(-35,47,-26);
  sun.castShadow = true;
  sun.shadow.camera.left = -19;
  sun.shadow.camera.right = 19;
  sun.shadow.camera.top = 20;
  sun.shadow.camera.bottom = -20;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 115;
  sun.shadow.normalBias = .06;
  sun.shadow.bias = -.00032;
  scene.add(hemi,sun,sun.target);

  const ground = new T.MeshStandardMaterial({ color:0xffffff,roughness:.94,vertexColors:true });
  const earth = loader.load(asset('assets/forest_ground_04_color.webp'));
  earth.colorSpace = T.SRGBColorSpace;
  earth.wrapS = earth.wrapT = T.RepeatWrapping;
  ground.map = earth;

  const chunks = new Map();
  const env = { renderer,scene,camera,river,sun,hemi,mobile,sky,environmentPhoto,chunks,ground,frame:0,wind:.18,time:0,quality };
  env.skyDome = buildSky(env);
  env.waterFx = createWater(env);

  env.build = id => {
    const group = new T.Group();
    group.userData.id=id;
    const wetness=[], normal=[], steepness=[];
    const textureScale=.52;
    const groundGeometry=grid(45,72,(a,b) => {
      const s = (id+b)*CHUNK_LENGTH;
      const cross = a*2-1;
      const w = river.width(s);
      // Put more vertices on the bed and in the shore transition.
      const x = river.center(s)+cross*(w*1.61+48*cross**4);
      const y = river.terrain(x,s);
      const edge = Math.abs(x-river.center(s))-w;
      const dx=(river.terrain(x+.12,s)-river.terrain(x-.12,s))/.24;
      const dz=(river.terrain(x,s+.12)-river.terrain(x,s-.12))/.24;
      const length=Math.hypot(dx,1,dz);
      normal.push(-dx/length,1/length,dz/length);
      wetness.push(clamp((.83-edge)*.78,0,1));
      steepness.push(clamp((Math.hypot(dx,dz)-.44)*1.3,0,1)*clamp((edge+.8)*.92,0,1));
      const leaf = .43+.16*Math.sin(x*.67+s*.16)+.06*Math.cos(x*1.1+s*.42);
      const shore = clamp(1-edge*.21,0,1);
      return [x,y,-s,x*textureScale,s*textureScale,[leaf*(.63+shore*.29),leaf*(.87+shore*.12),leaf*(.64+shore*.21)]];
    });
    groundGeometry.setAttribute('wetness',new T.Float32BufferAttribute(wetness,1));
    groundGeometry.setAttribute('steepness',new T.Float32BufferAttribute(steepness,1));
    groundGeometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    const bank=new T.Mesh(groundGeometry,ground);
    bank.receiveShadow=true;
    group.add(bank);
    const activity=[];
    const margin=1;
    const waterGeometry=grid(96,36,(a,b) => {
      const s=(id+b)*CHUNK_LENGTH;
      const x=river.center(s)+(a*2-1)*(river.width(s)+margin);
      activity.push(river.rapid(s));
      return [x,river.surfaceBase(x,s),-s,a,b];
    });
    waterGeometry.setAttribute('activity',new T.Float32BufferAttribute(activity,1));
    const water=new T.Mesh(waterGeometry,env.waterFx.mat);
    env.waterFx.attach(water,makeWaterMaps(river,id,margin));
    group.add(water);
    env.decorate?.(group,id);
    scene.add(group);
    chunks.set(id,group);
  };

  env.remove = (key,group) => {
    env.recycle?.(group);
    scene.remove(group);
    for (const child of group.children) {
      if (child.geometry && !child.userData.shared) child.geometry.dispose();
      for (const map of child.userData.waterMaps || []) map.dispose();
    }
    chunks.delete(key);
  };

  env.stream = (s, force=false) => {
    const n=Math.floor(s/CHUNK_LENGTH);
    const downstream=env.quality==='low'?4:6;
    for (const [k,g] of chunks) if (force || k<n-2 || k>n+downstream) env.remove(k,g);
    for (let k=n-2;k<=n+downstream;k++) if (!chunks.has(k)) env.build(k);
  };

  env.resize = () => {
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth,innerHeight);
    env.waterFx.resize();
  };

  env.applyQuality = tier => {
    env.quality = tier;
    const ratios = { high:1.55, balanced:1, low:.72 };
    renderer.setPixelRatio(Math.min(devicePixelRatio,ratios[tier]));
    renderer.shadowMap.enabled=tier !== 'low';
    sun.shadow.mapSize.setScalar(tier==='high'?1024:512);
    if (sun.shadow.map && sun.shadow.map.width !== sun.shadow.mapSize.x) {
      sun.shadow.map.dispose();
      sun.shadow.map=null;
    }
    env.waterFx.quality(tier);
    env.resize();
  };

  env.applyQuality(quality);
  // Decoration and map construction start together once the licensed library is ready.
  window.addEventListener('resize',env.resize);
  return env;
}
