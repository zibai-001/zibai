import * as T from 'three';
import { asset } from './assets.js';
import { rng } from './river.js';

function createNeedles(positions, atlas, detail) {
  const points=[], normals=[], uv=[], triangles=[], colors=[];
  const random=rng(detail===2?553:316);
  for (let i=0; i<positions.length; i+=detail) {
    const [x,y,z,size]=positions[i];
    const rotation=Math.atan2(z,x)+random()*.9;
    const scale=(.86+size*.84)*(detail===2?1.27:1.12);
    const tile=Math.floor(random()*3);
    const luminosity=.7+random()*.37;
    // Each twig card is located in the scanned canopy's original 3D volume.
    for (let side=0; side<(detail===2?1:2); side++) {
      const a=rotation+side*1.76;
      const cos=Math.cos(a), sin=Math.sin(a);
      const i0=points.length/3;
      points.push(
        x-cos*scale,y-.30*scale,z-sin*scale,
        x+cos*scale,y-.30*scale,z+sin*scale,
        x+cos*scale,y+.62*scale,z+sin*scale+.21*scale,
        x-cos*scale,y+.62*scale,z-sin*scale+.21*scale
      );
      for (let j=0;j<4;j++) {
        normals.push(-sin*.78,.62,cos*.78);
        colors.push(luminosity*.95,luminosity,luminosity*.89);
      }
      uv.push((tile+.012)/3,.014,(tile+.988)/3,.014,(tile+.988)/3,.986,(tile+.012)/3,.986);
      triangles.push(i0,i0+1,i0+2,i0,i0+2,i0+3);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setIndex(triangles);
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.computeBoundingBox();
  return { geo, mat:new T.MeshStandardMaterial({
    map:atlas, roughness:.92, color:0xd8e5ce, vertexColors:true,
    alphaTest:.43, side:T.DoubleSide, emissive:0x263321, emissiveIntensity:.32
  }) };
}

export async function loadTreeCanopies() {
  const atlas=await new T.TextureLoader().loadAsync(asset('assets/needle-sprays.webp'));
  atlas.colorSpace=T.SRGBColorSpace;
  const names=['fir_tree_01','pine_tree_01'];
  return Promise.all(names.map(async name=>{
    const response=await fetch(asset('assets/'+name+'-sprays.json'));
    if (!response.ok) throw new Error('Canopy geometry unavailable');
    const points=await response.json();
    return [createNeedles(points,atlas,1),createNeedles(points,atlas,2)];
  }));
}
