import R from '../vendor/rapier.js';
import * as T from 'three';
import {clamp} from './river.js';
import {asset} from './assets.js';
import {GLTFLoader} from '../vendor/loaders/GLTFLoader.js';
import {KTX2Loader} from '../vendor/loaders/KTX2Loader.js';
import {DRACOLoader} from '../vendor/loaders/DRACOLoader.js';
import {MeshoptDecoder} from '../vendor/libs/meshopt_decoder.module.js';
let ready;
let loader, draco, ktx;
export function prepareModels(renderer){
 draco=new DRACOLoader().setDecoderPath('vendor/libs/draco/').setWorkerLimit(1);
 ktx=new KTX2Loader().setTranscoderPath('vendor/libs/basis/').setWorkerLimit(2).detectSupport(renderer);
 loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco).setKTX2Loader(ktx);
}
export function gltfLoader(){return loader}
export function releaseModels(){draco?.dispose();ktx?.dispose()}

import { bladePoint, rigPaddler, sampleStroke, strokeState, STROKE_TIME } from './paddler.js';

const G = 9.81;
const WATER_DENSITY = 1000;
const MASS = 99;
// Cross sections are measured from the deck and hull rings of kayak.glb.
const stations = [
  [-1.22,.129,.083,-.028],[-.88,.234,.073,-.118],
  [-.42,.315,.074,-.159],[0,.338,.068,-.169],
  [.44,.293,.067,-.147],[.88,.187,.075,-.076],
  [1.20,.062,.113,.055]
];
const displacement = [
  [-1.00,.083,-.095,.041],[-.62,.176,-.130,.090],[-.21,.213,-.145,.112],
  [.20,.205,-.130,.105],[.65,.143,-.100,.061]
];

function hullBounds() {
  const vertices=[];
  for (const [z,width,deck,bottom] of stations) {
    for (let ring=0; ring<8; ring++) {
      const angle=ring*Math.PI*.25;
      const sine=Math.sin(angle);
      const y=deck+sine*(sine>0?.089:deck-bottom);
      vertices.push(Math.cos(angle)*width,y,z);
    }
  }
  return new Float32Array(vertices);
}

export class Boat {
  static async create(river) {
    await (ready ??= R.init());
    return new Boat(river);
  }

  constructor(river) {
    this.river=river;
    this.world=new R.World({x:0,y:-G,z:0});
    this.world.timestep=1/60;
    this.world.integrationParameters.maxCcdSubsteps=3;
    this.rigid=this.world.createRigidBody(R.RigidBodyDesc.dynamic().setAngularDamping(.72).setCcdEnabled(true).setCanSleep(false));
    const hull=R.ColliderDesc.convexHull(hullBounds());
    hull.setMassProperties(MASS,{x:0,y:.008,z:.07},{x:28,y:24,z:2.8},{x:0,y:0,z:0,w:1});
    this.hull=this.world.createCollider(hull.setFriction(.25).setRestitution(.075).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),this.rigid);
    this.events=new R.EventQueue(true);
    this.position=new T.Vector3();
    this.orientation=new T.Quaternion();
    this.points=displacement.flatMap(([z,x,y,area]) => [-1,1].map(side=>({ p:new T.Vector3(side*x,y,z), area })));
    this.phase=[STROKE_TIME,STROKE_TIME];
    this.pose=strokeState();
    this.bladeMemory=[new T.Vector3(),new T.Vector3()];
    this.wet=[false,false];
    this.field={};
    this.vectors=Array.from({length:10},()=>new T.Vector3());
    this.time=0;
    this.reset();
  }

  reset(s=0) {
    const river=this.river;
    const x=river.center(s);
    const course=-Math.atan(river.tangent(s));
    this.rigid.setTranslation({x,y:river.base(s)-.003,z:-s},true);
    this.rigid.setRotation({x:0,y:Math.sin(course/2),z:0,w:Math.cos(course/2)},true);
    const flow=river.current(x,s);
    this.rigid.setLinvel({x:flow.x*.72,y:0,z:flow.z*.72},true);
    this.rigid.setAngvel({x:0,y:0,z:0},true);
    this.s=s;
    this.distance=0;
    this.phase.fill(STROKE_TIME);
    this.wet.fill(false);
    this.selected=0;
    this.queued=[false,false];
    this.sync();
    sampleStroke(this.phase,this.selected,this.pose);
    this.primeBlade();
    this.updateRig();
  }

  stroke(side) {
    this.queued[side]=true;
    return true;
  }

  primeBlade() {
    for (let side=0;side<2;side++) {
      bladePoint(this.pose,side,this.bladeMemory[side]).applyQuaternion(this.orientation).add(this.position);
    }
  }

  updateStroke(dt) {
    const previous=this.phase[this.selected];
    this.phase[this.selected]=Math.min(STROKE_TIME,previous+dt);
    const finished=this.phase[this.selected]>=STROKE_TIME;
    if (finished && this.queued.some(Boolean)) {
      const opposite=1-this.selected;
      this.selected=this.queued[opposite]?opposite:this.selected;
      this.phase[this.selected]=0;
      this.queued[this.selected]=false;
    }
    sampleStroke(this.phase,this.selected,this.pose);
  }

  step(dt) {
    const body=this.rigid;
    const q=this.orientation,p=this.position,r=this.river,mass=body.mass();
    const lin=body.linvel(),ang=body.angvel();
    const [off,point,linear,angular,ahead,right,rel,force,tip,tipVelocity]=this.vectors;
    this.time+=dt;
    linear.set(lin.x,lin.y,lin.z);
    angular.set(ang.x,ang.y,ang.z);
    ahead.set(0,0,-1).applyQuaternion(q).setY(0).normalize();
    right.set(1,0,0).applyQuaternion(q).setY(0).normalize();

    for (const {p:sample,area} of this.points) {
      off.copy(sample).applyQuaternion(q);
      point.copy(p).add(off);
      const riverS=-point.z;
      const f=r.field(point.x,riverS,this.field);
      const immersion=f.height+r.wave(point.x,riverS,this.time)-point.y;
      if (immersion <= 0 || f.depth < .016) continue;
      rel.crossVectors(angular,off).add(linear);
      const cap=.21;
      const leak=clamp(immersion/.07,0,1);
      const lift=clamp(WATER_DENSITY*G*area*Math.min(cap,immersion)-rel.y*area*680*leak,0,area*3300);
      rel.x-=f.vx;
      rel.z-=f.vz;
      const side=rel.dot(right), forward=rel.dot(ahead);
      force.copy(right).multiplyScalar(-area*(230+Math.abs(side)*42)*side)
        .addScaledVector(ahead,-area*(73+Math.abs(forward)*21)*forward);
      force.multiplyScalar(leak).setY(lift).multiplyScalar(dt);
      body.applyImpulseAtPoint(force,point,true);
    }

    this.updateStroke(dt);
    for (let side=0;side<2;side++) {
      bladePoint(this.pose,side,tip).applyQuaternion(q).add(p);
      tipVelocity.copy(tip).sub(this.bladeMemory[side]).multiplyScalar(1/dt);
      this.bladeMemory[side].copy(tip);
      const s=-tip.z, f=r.field(tip.x,s,this.field);
      const immersion=f.height+r.wave(tip.x,s,this.time)-tip.y;
      const wet=f.depth>.14 && immersion>-.021 && this.pose.drive>.05 && side===this.selected;
      if (wet && !this.wet[side]) this.onStroke?.(side,tip);
      this.wet[side]=wet;
      if (!wet) continue;
      rel.set(tipVelocity.x-f.vx,0,tipVelocity.z-f.vz);
      const pull=Math.max(0,-rel.dot(ahead));
      const catchArea=clamp((immersion+.025)/.155,0,1);
      const magnitude=clamp(pull*pull*35+pull*44,0,335)*catchArea*this.pose.drive;
      force.copy(ahead).multiplyScalar(magnitude)
        .addScaledVector(right,-clamp(rel.dot(right)*29,-45,45)*catchArea);
      body.applyImpulseAtPoint(force.multiplyScalar(dt),tip,true);
    }
    // A seated paddler lightly braces, leaving pitch and roll free under impulses.
    body.applyTorqueImpulse({x:-q.x*mass*.14*dt,y:0,z:-q.z*mass*3.7*dt},true);
    const px=p.x,pz=p.z;
    this.world.step(this.events);
    this.events.drainCollisionEvents((a,c,started)=>{
      if (started && (a===this.hull.handle || c===this.hull.handle)) this.onImpact?.();
    });
    this.sync();
    this.distance+=Math.hypot(px-p.x,pz-p.z);
  }

  sync() {
    const body=this.rigid;
    this.position.copy(body.translation());
    this.orientation.copy(body.rotation());
    this.s=-this.position.z;
    const v=body.linvel();
    this.speed=Math.hypot(v.x,v.z);
    if (!this.model) return;
    this.model.position.copy(this.position);
    this.model.quaternion.copy(this.orientation);
    this.model.updateMatrixWorld(true);
  }

  updateRig() {
    this.paddler?.draw(this.pose);
  }

  async loadModel(scene) {
    const gltf=await gltfLoader().loadAsync(asset('assets/kayak.glb'));
    this.model=gltf.scene;
    this.model.traverse(mesh=>{
      if (!mesh.isMesh) return;
      mesh.castShadow=true;
      mesh.receiveShadow=true;
      if (mesh.isSkinnedMesh) mesh.frustumCulled=false;
    });
    scene.add(this.model);
    this.paddler=rigPaddler(this.model);
    this.sync();
    this.updateRig();
  }

  bank(geo) {
    const collider=R.ColliderDesc.trimesh(geo.attributes.position.array,new Uint32Array(geo.index.array));
    return this.world.createCollider(collider.setFriction(.58));
  }

  rock(verts,center) {
    const collider=R.ColliderDesc.convexHull(verts);
    if (!collider) return;
    return this.world.createCollider(collider.setTranslation(center.x,center.y,center.z).setFriction(.39).setRestitution(.05));
  }

  log(a,b,radius) {
    const direction=b.clone().sub(a);
    const middle=a.clone().add(b).multiplyScalar(.5);
    const rotation=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.clone().normalize());
    const collider=R.ColliderDesc.capsule(direction.length()*.5,radius)
      .setTranslation(middle.x,middle.y,middle.z).setRotation(rotation).setFriction(.48);
    return this.world.createCollider(collider);
  }
}
