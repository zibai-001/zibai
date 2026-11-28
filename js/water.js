import * as T from 'three';
import { CHUNK_LENGTH, clamp } from './river.js';

const columns = 72;
const rows = 101;
const velocityRange = 8;

export function makeWaterMaps(river, chunk, margin) {
  const speed = new Uint8Array(columns * rows * 4);
  const bed = new Uint8Array(speed.length);
  const sample = {};
  const encode = x => Math.round(clamp(x, 0, 1) * 255);
  for (let y = 0; y < rows; y++) {
    const s = (chunk + y / (rows - 1)) * CHUNK_LENGTH;
    const centre = river.center(s);
    const width = river.width(s) + margin;
    const drop = s - river.fallAt(s);
    for (let j = 0; j < columns; j++) {
      const x = centre + (j / (columns - 1) * 2 - 1) * width;
      const f = river.field(x, s, sample);
      const index = (y * columns + j) * 4;
      speed[index] = encode(.5 + f.vx / (2 * velocityRange));
      speed[index + 1] = encode(.5 + f.vz / (2 * velocityRange));
      speed[index + 2] = encode(f.turbulence);
      speed[index + 3] = encode(f.foam);
      bed[index] = encode(Math.sqrt(f.depth / 5));
      bed[index + 1] = encode(f.rapid);
      bed[index + 2] = encode(Math.exp(-(((drop - 1.20) / 2.1) ** 2)));
      bed[index + 3] = encode(Math.exp(-(((drop + .65) / .88) ** 2)));
    }
  }
  const texture = array => {
    const tex = new T.DataTexture(array, columns, rows);
    tex.minFilter = tex.magFilter = T.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };
  return [texture(speed), texture(bed)];
}

const vertex = /* glsl */ `
uniform float clock;
attribute float activity;
varying vec3 worldPoint;
varying vec2 fieldUV;
void main() {
  vec3 p = position;
  float s = -p.z;
  float a = .012 + .10 * activity;
  float t = clock * (1.7 + activity * 2.1);
  p.y += a * (sin(s*1.83+p.x*.72-t) + .37*sin(s*4.14-p.x*2.02-1.56*t));
  worldPoint = p;
  fieldUV = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
}`;

const fragment = /* glsl */ `
uniform sampler2D flowMap, depthMap, refractionColor, refractionDepth, reflection, skyMap;
uniform mat4 reflProject, refrProject, refrInverse;
uniform float clock, uRain, wind, air, sunPower, planeHeight, craftSpeed;
uniform vec3 airColor, sunDir, sunlight, hull, heading;
uniform vec4 wakes[6];
uniform vec2 cameraClip;
varying vec3 worldPoint;
varying vec2 fieldUV;

float hash(vec2 p) {
  vec3 q = fract(p.xyx*.1031);
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec2 projectUv(vec4 p){return p.xy/max(p.w,.001)*.5+.5;}
vec3 worldAt(vec2 uv, float z) {
  vec4 p=refrInverse*vec4(uv*2.-1.,z*2.-1.,1.);
  return p.xyz/p.w;
}
float eyeDepth(float d) {
  return cameraClip.x*cameraClip.y/(cameraClip.y-d*(cameraClip.y-cameraClip.x));
}
float ridge(vec2 p) {return 1.-abs(noise(p)*2.-1.);}
vec2 skyUv(vec3 d) {
 return vec2(atan(d.z,d.x)*.159154943+.5,asin(clamp(d.y,-1.,1.))*.318309886+.5);
}
float edgeFade(vec2 p) {
  vec2 a = smoothstep(vec2(.0),vec2(.055),min(p,1.-p));
  return a.x*a.y;
}
void main() {
  vec2 uv = fieldUV * vec2(71./72.,100./101.) + vec2(.5/72.,.5/101.);
  vec4 flow = texture2D(flowMap,uv), bed = texture2D(depthMap,uv);
  vec2 velocity = (flow.rg-.5)*16.;
  float activity=bed.g, turnover=flow.b, stain=flow.a;
  float riverDepth=bed.r*bed.r*5.;
  float impact=bed.b;
  float fall=bed.a;
  vec3 V=normalize(cameraPosition-worldPoint);
  vec2 xz=worldPoint.xz;
  float speed=length(velocity);
  vec2 direction=normalize(velocity+vec2(.001,-.025));
  vec2 across=vec2(-direction.y,direction.x);
  vec2 stream=vec2(dot(xz,across)*.76,dot(xz,direction));
  float phase=fract(clock*.22);
  vec2 sp0=xz-velocity*phase*4.545;
  vec2 sp1=xz-velocity*fract(phase+.5)*4.545;
  float w=abs(phase*2.-1.);
  float fine=mix(noise(sp0*8.9),noise(sp1*8.9),w);
  float waves0=sin(dot(xz,vec2(2.82,.88))-clock*(1.3+speed*.26));
  float waves1=sin(dot(xz,vec2(-1.14,6.17))-clock*(1.9+speed*.52));
  float ripple=(fine-.5)*(.11+.22*turnover+.18*uRain);
  vec3 geoN=normalize(cross(dFdx(worldPoint),dFdy(worldPoint)));
  geoN*=geoN.y<0.?-1.:1.;
  fall=max(fall*.88,smoothstep(.22,.75,1.-geoN.y)*smoothstep(.65,.89,activity));
  float small=.30+wind*.54+turnover*.55+uRain*.25;
  vec3 N=normalize(geoN+vec3((waves0*.10+waves1*.027)*small+ripple,0.,
                          (waves1*.077-waves0*.026)*small-ripple*.71));
  float cosView=clamp(dot(V,N),.012,1.);
  float fresnel=.021+.979*pow(1.-cosView,5.);
  vec4 ref=reflProject*vec4(worldPoint,1.);
  vec2 reflectUV=projectUv(ref);
  vec2 deviation=(N.xz-geoN.xz)*(.037+turnover*.026);
  vec3 refl=texture2D(reflection,clamp(reflectUV+deviation,.002,.998)).rgb;
  vec3 reflected=reflect(-V,N);
  // Local planar mirrors keep nearby banks, trees and boat in frame.
  vec3 fallback=texture2D(skyMap,skyUv(vec3(reflected.x,max(.025,reflected.y),reflected.z))).rgb*.67;
  float reflectWeight=edgeFade(reflectUV)*step(0.,ref.w)*
    (1.-smoothstep(.18,1.4,abs(worldPoint.y-planeHeight)))*(1.-.84*fall);
  refl=mix(fallback,refl,reflectWeight);

  vec4 viewPos=refrProject*vec4(worldPoint,1.);
  vec2 refrUv=projectUv(viewPos);
  float waterFront=eyeDepth(viewPos.z/viewPos.w*.5+.5);
  vec2 warped=clamp(refrUv-deviation*clamp(riverDepth*1.7,.25,.9),.003,.997);
  float sceneZ=texture2D(refractionDepth,warped).x;
  if(eyeDepth(sceneZ)<waterFront+.035) {
    warped=clamp(refrUv,.003,.997);
    sceneZ=texture2D(refractionDepth,warped).x;
  }
  float gap=eyeDepth(sceneZ)-waterFront;
  float valid=step(0.,viewPos.w)*step(.02,gap)*step(sceneZ,.99998)*edgeFade(refrUv);
  vec3 receive=texture2D(refractionColor,warped).rgb;
  vec3 bottom=worldAt(warped,min(sceneZ,.99998));
  float path=mix(riverDepth/max(.20,cosView),clamp(distance(bottom,worldPoint),.07,14.),valid*.8);
  vec3 absorb=exp(-vec3(.60,.32,.42)*path);
  vec3 deep=vec3(.023,.070,.055);
  vec2 causticPoint=bottom.xz*3.7;
  float causticA=sin(causticPoint.x+sin(causticPoint.y*.65+clock*.74)*.9+clock*.50);
  float causticB=sin(causticPoint.y*1.12+sin(causticPoint.x*.65-clock*.55)+clock*.45);
  float caustic=pow(1.-min(1.,abs(causticA+causticB)*.81),8.)*.26;
  receive*=1.+caustic*exp(-path*.43)*sunPower*(1.-turnover)*(1.-uRain)*valid;
  vec3 color=mix(deep, receive*absorb+deep*(1.-absorb),valid);
  color=mix(color,refl,fresnel);
  vec3 H=normalize(sunDir+V);
  color+=sunlight*pow(max(0.,dot(N,H)),116.-turnover*77.-uRain*22.)*(.105+turnover*.029);

  float foam0=ridge(vec2(dot(sp0,across)*6.5,dot(sp0,direction)*1.67));
  float foam1=ridge(vec2(dot(sp1,across)*6.5,dot(sp1,direction)*1.67));
  float ridges=mix(foam0,foam1,w);
  float body=mix(noise(sp0*vec2(1.63,1.24)),noise(sp1*vec2(1.63,1.24)),w);
  float foam=smoothstep(.69,.96,ridges*.52+body*.30+stain*.47)*smoothstep(.06,.48,stain);
  float shoal=(1.-smoothstep(.06,.32,riverDepth))*smoothstep(.17,.54,activity);
  foam+=shoal*smoothstep(.63,.96,ridges*.64+fine*.36)*.58;
  float threads=.36+.64*noise(vec2(stream.x*10.+sin(stream.y*2.)*.36,(stream.y-clock*3.5)*2.1));
  foam=max(foam,fall*threads*(.55+activity*.28));
  foam+=impact*smoothstep(.34,.86,body*.66+fine*.42)*.92;
  vec2 local=xz-hull.xz;
  vec2 right=vec2(-heading.z,heading.x);
  float fwd=dot(local,heading.xz), side=abs(dot(local,right));
  float rip=smoothstep(.10,1.6,craftSpeed)*exp(-abs(side-(.28+max(0.,-fwd-1.)*.17)) * 12.) *
    exp(min(0.,fwd+1.)*.27)*(1.-smoothstep(1.15,1.61,fwd));
  color+=rip*(.025+.048*ridges)*smoothstep(.2,2.4,speed);
  foam+=rip*smoothstep(.43,.90,ridges*.69+fine*.31)*(.22+turnover*.46);
  for (int i=0;i<6;i++){
   vec4 ring=wakes[i];
   float wave=exp(-abs(distance(xz,ring.xy)-ring.z)*13.)*ring.w;
   color+=wave*.035;
   foam+=wave*smoothstep(.39,.85,body*.55+fine*.49)*.74;
  }
  color*=1.-.30*exp(-pow(side/.55,4.)-pow(abs(fwd)/1.37,6.));
  color=mix(color,vec3(.54,.66,.62)*(1.+sunlight*.15),clamp(foam,0.,.91));
  float dist=distance(cameraPosition,worldPoint);
  color=mix(color,airColor,1.-exp(-air*air*dist*dist));
  gl_FragColor=vec4(color,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createWater(env) {
  const reflection = new T.WebGLRenderTarget(2, 2, { type:T.HalfFloatType });
  const refraction = new T.WebGLRenderTarget(2, 2, {
    type:T.HalfFloatType, depthTexture:new T.DepthTexture(2,2,T.UnsignedIntType)
  });
  const mirror = new T.PerspectiveCamera();
  const plane = new T.Plane();
  const normal = new T.Vector3(0,1,0);
  const look = new T.Vector3();
  const point = new T.Vector3();
  const reflectedUp = new T.Vector3();
  const rendered = [];
  const hidForRefraction=[];
  const ripples = [];
  const U = value => ({ value });
  const u = {
    flowMap:U(null), depthMap:U(null), clock:U(0), uRain:U(0), wind:U(.2),
    refractionColor:U(refraction.texture), refractionDepth:U(refraction.depthTexture),
    reflection:U(reflection.texture), skyMap:U(env.sky),
    reflProject:U(new T.Matrix4()), refrProject:U(new T.Matrix4()), refrInverse:U(new T.Matrix4()),
    air:U(.006), craftSpeed:U(0), airColor:U(new T.Color()), sunDir:U(new T.Vector3()), sunlight:U(new T.Color()),
    sunPower:U(1), planeHeight:U(0), hull:U(new T.Vector3()), heading:U(new T.Vector3(0,0,-1)),
    wakes:U(Array.from({ length:6 }, () => new T.Vector4())), cameraClip:U(new T.Vector2())
  };
  const mat = new T.ShaderMaterial({ uniforms:u, vertexShader:vertex, fragmentShader:fragment });
  let drawEvery = 4, lastFrame = -200;
  let tier = env.mobile ? 'balanced' : 'high';

  function resize() {
    const w = tier === 'high' ? 640 : tier === 'balanced' ? 390 : 260;
    const a = env.camera.aspect;
    reflection.setSize(w, Math.round(w/a));
    refraction.setSize(w, Math.round(w/a));
    lastFrame=-200;
  }

  function attach(mesh, maps) {
    mesh.userData.water = true;
    mesh.userData.waterMaps = maps;
    mesh.onBeforeRender = () => {
      u.flowMap.value = maps[0];
      u.depthMap.value = maps[1];
      mat.uniformsNeedUpdate = true;
    };
  }

  function quality(next) {
    const value = typeof next === 'boolean' ? (next ? 'high':'low') : next;
    drawEvery = value === 'high' ? 2 : value === 'balanced' ? 4 : 8;
    if (value === tier) return;
    tier = value;
    resize();
  }

  function draw(boat, scene, camera, time, force = false) {
    const { renderer, river, sun, wind } = env;
    u.clock.value = time;
    u.wind.value = wind;
    u.air.value = scene.fog.density;
    u.airColor.value.copy(scene.fog.color);
    u.sunDir.value.copy(sun.position).sub(sun.target.position).normalize();
    u.sunlight.value.copy(sun.color).multiplyScalar(sun.intensity*.33);
    u.sunPower.value = Math.min(1.5,sun.intensity*.58);
    u.hull.value.copy(boat.position);
    const water=river.field(boat.position.x,boat.s);
    const body=boat.rigid.linvel();
    u.craftSpeed.value=Math.hypot(body.x-water.vx,body.z-water.vz);
    u.heading.value.set(0,0,-1).applyQuaternion(boat.orientation);
    for (let i=0; i<6; i++) {
      const a = ripples[i];
      if (!a) { u.wakes.value[i].set(0,0,0,0); continue; }
      const age=time-a.t;
      u.wakes.value[i].set(a.x+a.vx*age*.38,a.z+a.vz*age*.38,.13+age*.84,Math.max(0,1-age*.82));
    }
    if (!force && env.frame-lastFrame<drawEvery) return;
    lastFrame=env.frame;
    rendered.length=0;
    for (const group of env.chunks.values()) {
      for (const obj of group.children) {
        if (!obj.visible || !obj.userData.water) continue;
        rendered.push(obj);
        obj.visible=false;
      }
    }
    const shadows=renderer.shadowMap.autoUpdate;
    const target=renderer.getRenderTarget();
    renderer.shadowMap.autoUpdate=false;
    try {
      camera.updateMatrixWorld();
      u.cameraClip.value.set(camera.near,camera.far);
      u.refrProject.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      u.refrInverse.value.copy(u.refrProject.value).invert();
      const s = -camera.position.z;
      const cameraChunk = Math.floor(s/CHUNK_LENGTH);
      hidForRefraction.length=0;
      for(const [id,group] of env.chunks) {
        for(const obj of group.children) {
          if(!obj.visible)continue;
          if(obj.userData.detail && !obj.userData.rock || Math.abs(id-cameraChunk)>3) {
            obj.visible=false;
            hidForRefraction.push(obj);
          }
        }
      }
      renderer.setRenderTarget(refraction);
      renderer.render(scene,camera);
      for(const obj of hidForRefraction)obj.visible=true;
      const slope = (river.base(s+.3)-river.base(s-.3))/.6;
      normal.set(0,1,clamp(slope,-.07,.07)).normalize();
      point.set(camera.position.x,river.base(s),camera.position.z);
      u.planeHeight.value=point.y;
      plane.setFromNormalAndCoplanarPoint(normal,point);
      camera.getWorldDirection(look).reflect(normal);
      mirror.copy(camera);
      mirror.position.addScaledVector(normal,-2*plane.distanceToPoint(camera.position));
      reflectedUp.copy(camera.up).reflect(normal).negate();
      mirror.up.copy(reflectedUp);
      mirror.lookAt(point.copy(mirror.position).add(look));
      mirror.updateMatrixWorld();
      u.reflProject.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      plane.constant+=.032;
      renderer.clippingPlanes=[plane];
      renderer.setRenderTarget(reflection);
      renderer.render(scene,mirror);
    } finally {
      renderer.clippingPlanes=[];
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate=shadows;
      for (const obj of rendered) obj.visible=true;
      for (const obj of hidForRefraction) obj.visible=true;
    }
  }

  resize();
  return {
    mat,u,attach,resize,draw,quality,
    splash(x,z,t) {
      const f=env.river.field(x,-z);
      ripples.unshift({x,z,t,vx:f.vx,vz:f.vz});
      if (ripples.length>6) ripples.pop();
    },
    dispose() { reflection.dispose(); refraction.dispose(); mat.dispose(); }
  };
}
