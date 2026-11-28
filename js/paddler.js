import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, mix, smooth } from './river.js';

export const STROKE_TIME = 1.04;
const gripWidth = .233;
const bladeStation = .98;
const entry = .17;
const exit = .72;
const axisX = new Vector3(1,0,0);
const basis = new Matrix4();

export function sampleStroke(phases, selected, out) {
  const side = selected === 0 ? -1 : 1;
  const t = clamp(phases[selected]/STROKE_TIME, 0, 1);
  const load = smooth(t/entry)*(1-smooth((t-exit)/.23));
  const pull = smooth((t-entry)/(exit-entry));
  const roll = -side*(.04+.565*load);
  const sweep = -side*(mix(.52,-.42,pull))*load;
  const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),roll);
  rotation.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-sweep));
  out.axis.copy(axisX).applyQuaternion(rotation);
  out.centre.set(side*.048*load,.545-.072*load,-.245+(.055+.185*pull)*load);
  out.twist=side*load*.32;
  out.turn=side*load*mix(.31,-.23,pull);
  out.drive=smooth((t-entry)/.13)*(1-smooth((t-.62)/.10));
  out.phase=t;
  return out;
}

export function strokeState() {
  return { axis:new Vector3(1,0,0), centre:new Vector3(), twist:0, turn:0, drive:0, phase:1 };
}

export function bladePoint(state, side, out) {
  return out.copy(state.centre).addScaledVector(state.axis,bladeStation*(side===0?-1:1));
}

export function rigPaddler(model) {
  const rig = model.getObjectByName('PaddlerRig');
  const paddle = model.getObjectByName('DoublePaddle');
  const rootRest = rig.quaternion.clone();
  const chest = model.getObjectByName('spine02');
  const neck = model.getObjectByName('neck02');
  const hip = model.getObjectByName('root');
  const tmp=new Vector3();
  const temp=new Vector3();
  const poseInverse=new Quaternion();
  const aim=new Quaternion();
  const Q=new Quaternion();
  const chains=[];
  const parentQuat=new Quaternion();
  rig.updateMatrixWorld(true);

  function position(object,out) {
    return rig.worldToLocal(object.getWorldPosition(out));
  }

  function limb(first,last,end) {
    const a=model.getObjectByName(first), b=model.getObjectByName(last), c=model.getObjectByName(end);
    const shoulder=position(a,new Vector3()),elbow=position(b,new Vector3()),wrist=position(c,new Vector3());
    return {
      a,b,c, upper:elbow.clone().sub(shoulder), lower:wrist.clone().sub(elbow),
      shoulder:new Vector3(),elbow:new Vector3(),end:new Vector3(),shoot:new Vector3(),
      plane:new Vector3(),d0:new Vector3(),d1:new Vector3()
    };
  }

  function swing(bone, reference, desired) {
    bone.parent.getWorldQuaternion(parentQuat);
    rig.getWorldQuaternion(Q);
    poseInverse.copy(parentQuat).invert().multiply(Q);
    tmp.copy(desired).applyQuaternion(poseInverse).normalize();
    bone.quaternion.copy(aim.setFromUnitVectors(temp.copy(reference).normalize(),tmp));
    bone.updateMatrixWorld(true);
  }

  function solve(chain,target,pole) {
    const {a,b,c,upper,lower,shoulder,elbow,end,shoot,plane,d0,d1}=chain;
    position(a,shoulder);
    shoot.copy(target).sub(shoulder);
    const reach=shoot.length();
    const L=upper.length(), R=lower.length();
    const d=clamp(reach,Math.abs(L-R)+.001,L+R-.0006);
    shoot.multiplyScalar(1/Math.max(reach,1e-5));
    plane.copy(pole).addScaledVector(shoot,-pole.dot(shoot)).normalize();
    const bend=(L*L-R*R+d*d)/(2*d);
    elbow.copy(shoulder).addScaledVector(shoot,bend).addScaledVector(plane,Math.sqrt(Math.max(0,L*L-bend*bend)));
    end.copy(shoulder).addScaledVector(shoot,d);
    swing(a,upper,d0.copy(elbow).sub(shoulder));
    swing(b,lower,d1.copy(end).sub(elbow));
    return c;
  }

  const legs=['L','R'].map(side=>limb('upperleg01'+side,'lowerleg01'+side,'foot'+side));
  for (let i=0; i<legs.length; i++) {
    const side=i===0?-1:1;
    solve(legs[i],new Vector3(side*.093,-.25,-.64),new Vector3(side*.44,1,-.15));
  }
  for (let i=0; i<2; i++) {
    const name=i===0?'L':'R', sign=i===0?-1:1;
    const arm=limb('upperarm01'+name,'lowerarm01'+name,'wrist'+name);
    // glTF reserves punctuation in animation names, so the loader normalizes joint names.
    const wrist=position(arm.c,new Vector3());
    const joint=key=>model.getObjectByName(key+name);
    const middle=position(joint('finger3-1'),new Vector3()).sub(wrist);
    const across=position(joint('finger5-1'),new Vector3()).sub(position(joint('finger2-1'),new Vector3())).normalize();
    const forward=middle.clone().addScaledVector(across,-middle.dot(across)).normalize();
    const palm=forward.clone().cross(across).normalize();
    const bindBasis=new Matrix4().makeBasis(across,palm,forward);
    const bindRotation=new Quaternion().setFromRotationMatrix(bindBasis).invert();
    const digits=[];
    for (const digit of rig.getObjectsByProperty('isBone',true)) {
      if (!new RegExp('^finger[2345]-?[123]'+name+'$').test(digit.name)) continue;
      const direction=digit.children.find(n=>n.isBone)?.position.clone().normalize();
      if (direction) digits.push({digit,direction,flex:digit.name.includes('-2')?.96:.68});
    }
    chains.push({arm,sign,middle,bindRotation,digits,target:new Vector3(),pole:new Vector3(),orientation:new Quaternion()});
  }
  const handDir=new Vector3();
  const handDown=new Vector3();
  const curlAxis=new Vector3();
  const handNormal=new Vector3();
  const paddleUp=new Vector3();
  const up=new Vector3();
  const paddleRight=new Vector3();
  const Z=new Vector3();
  const grip=new Vector3();

  function draw(stroke) {
    rig.quaternion.copy(rootRest);
    hip.rotation.set(-.20,stroke.turn*.22,-stroke.twist*.38,'YXZ');
    chest.rotation.set(-.105,stroke.turn*.71,stroke.twist*.13,'YXZ');
    neck.rotation.set(.166,-stroke.turn*.42,0);
    rig.updateMatrixWorld(true);
    paddle.position.copy(stroke.centre);
    up.set(0,1,0);
    Z.crossVectors(stroke.axis,up).normalize();
    up.crossVectors(Z,stroke.axis).normalize();
    basis.makeBasis(stroke.axis,up,Z);
    paddle.quaternion.setFromRotationMatrix(basis);
    for (const chain of chains) {
      const {arm,sign,target,pole,middle,bindRotation,orientation,digits}=chain;
      grip.copy(stroke.centre).addScaledVector(stroke.axis,sign*gripWidth);
      paddleRight.copy(stroke.axis).multiplyScalar(sign);
      handDir.set(0,-.26,-.97).addScaledVector(paddleRight,-paddleRight.dot(handDir)).normalize();
      handNormal.crossVectors(handDir,paddleRight).normalize();
      basis.makeBasis(paddleRight,handNormal,handDir);
      orientation.setFromRotationMatrix(basis).multiply(bindRotation);
      paddleUp.set(0,1,0).addScaledVector(paddleRight,-paddleRight.y).normalize();
      target.copy(grip).addScaledVector(paddleUp,.022).addScaledVector(handDir,.005)
        .sub(tmp.copy(middle).applyQuaternion(orientation));
      rig.worldToLocal(model.localToWorld(target));
      pole.set(sign*.9,-.45,.12);
      const wrist=solve(arm,target,pole);
      wrist.parent.getWorldQuaternion(parentQuat);
      rig.getWorldQuaternion(Q);
      wrist.quaternion.copy(parentQuat).invert().multiply(Q).multiply(orientation);
      handDown.copy(paddleUp).negate().applyQuaternion(aim.copy(orientation).invert());
      for (const {digit,direction,flex} of digits) {
        curlAxis.crossVectors(direction,handDown).normalize();
        digit.quaternion.setFromAxisAngle(curlAxis,flex);
      }
      wrist.updateMatrixWorld(true);
    }
  }
  return { draw };
}
