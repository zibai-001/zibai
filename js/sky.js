import * as T from 'three';
import { asset } from './assets.js';

export function buildSky(env) {
  const overcast=new T.TextureLoader().load(asset('assets/shudu_lake.webp'));
  overcast.colorSpace=T.SRGBColorSpace;
  const uniform=value=>({value});
  const u={
    clearPanorama:uniform(env.sky), cloudyPanorama:uniform(overcast),
    clouds:uniform(0), twilight:uniform(0), brightness:uniform(.85), haze:uniform(new T.Color())
  };
  const material=new T.ShaderMaterial({
    uniforms:u,side:T.BackSide,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec3 worldDirection;
      void main(){
        worldDirection=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w*.99999;
      }
    `,
    fragmentShader:`
      uniform sampler2D clearPanorama,cloudyPanorama;
      uniform float clouds,twilight,brightness;
      uniform vec3 haze;
      varying vec3 worldDirection;
      vec2 project(vec3 d,float rotation) {
        return vec2(fract(atan(d.z,d.x)*.159154943+.5+rotation),
                    asin(clamp(d.y,-1.,1.))*.318309886+.5);
      }
      void main(){
        vec3 d=normalize(worldDirection);
        vec3 clear=texture2D(clearPanorama,project(d,.286)).rgb;
        vec3 overcast=texture2D(cloudyPanorama,project(d,.019)).rgb;
        vec3 rgb=mix(clear,overcast,clouds)*brightness;
        float horizon=1.-smoothstep(-.035,.125,d.y);
        rgb=mix(rgb,haze,horizon*.71);
        rgb=mix(rgb,rgb*vec3(1.23,.88,.83)+vec3(.16,.075,.023)*horizon,twilight*.68);
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new T.Mesh(new T.SphereGeometry(35,30,16),material);
  mesh.frustumCulled=false;
  mesh.renderOrder=-200;
  env.scene.add(mesh);
  return {
    update({blend,dusk,brightness,fog}) {
      u.clouds.value=overcast.image?blend:0;
      u.twilight.value=dusk;
      u.brightness.value=brightness;
      u.haze.value.copy(fog);
    },
    dispose() {overcast.dispose()}
  };
}
