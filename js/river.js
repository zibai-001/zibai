export const CHUNK_LENGTH = 36;
export const SAMPLE_SEED = '0427';
export const SAMPLE_LENGTH = 300;
export const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));
export const mix = (a, b, ratio) => a + (b - a) * ratio;
export const smooth = value => {
  const x = clamp(value, 0, 1);
  return x * x * (3 - 2 * x);
};

export function hashSeed(seed) {
  let hash = 2166136261;
  for (const character of String(seed)) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }
  return hash >>> 0;
}

export function rng(initial) {
  let seed = initial | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const band = (s, a, b, ramp) => smooth((s - a) / ramp) * (1 - smooth((s - b) / ramp));
const bell = (x, width) => Math.exp(-((x / width) ** 2));
const ZONE_LENGTH = 300;

export class River {
  constructor(seed = SAMPLE_SEED) {
    this.seed = seed;
    const rand = rng(hashSeed(seed));
    this.phase = Array.from({ length: 8 }, () => rand() * 6.283185307);
    this.firstFall = seed === SAMPLE_SEED ? 149 : 140 + rand() * 22;
    this.grade = .005 + rand() * .003;
    this.ridge = 0.83 + rand() * .44;
    this.features = new Map();
    this.rockFields = new Map();
  }

  zone(s) {
    const index = Math.floor(s / ZONE_LENGTH);
    const local = s - index * ZONE_LENGTH;
    let detail = this.features.get(index);
    if (!detail) {
      const rand = rng(hashSeed(this.seed + '|valley|' + index));
      const fall = index === 0 ? this.firstFall : 112 + rand() * 78;
      const drop = index === 0 && this.seed === SAMPLE_SEED ? 2.42 : 1.9 + rand() * 1.05;
      detail = { fall, drop, narrow: .8 + rand() * .35, bend: rand() * Math.PI };
      this.features.set(index, detail);
      if (this.features.size > 12) this.features.delete(this.features.keys().next().value);
    }
    return { index, local, ...detail };
  }

  center(s) {
    const p = this.phase;
    return 10 * Math.sin(s * .020 + p[0]) + 5.8 * Math.sin(s * .036 + p[1]) +
      21 * Math.sin(s * .0040 + p[2]);
  }

  tangent(s) {
    const p = this.phase;
    return .20 * Math.cos(s * .020 + p[0]) + .2088 * Math.cos(s * .036 + p[1]) +
      .084 * Math.cos(s * .0040 + p[2]);
  }

  width(s) {
    const { local, fall, narrow } = this.zone(s);
    const basin = band(local, 29, 80, 17) + .6 * band(local, fall + 8, fall + 45, 16);
    const narrows = band(local, fall - 65, fall + 2, 22);
    return 9.5 + this.ridge * 1.4 * Math.sin(s * .028 + this.phase[3]) +
      .65 * Math.cos(s * .061 + this.phase[1]) + basin * 3.25 - narrows * 3.6 * narrow;
  }

  fallAt(s) {
    const { index, local, fall } = this.zone(s);
    const here = index * ZONE_LENGTH + fall;
    const prev = (index - 1) * ZONE_LENGTH + this.zone((index - 1) * ZONE_LENGTH).fall;
    const next = (index + 1) * ZONE_LENGTH + this.zone((index + 1) * ZONE_LENGTH).fall;
    return local < fall ? (s - prev < here - s ? prev : here) : (next - s < s - here ? next : here);
  }

  base(s) {
    const { index, local, fall, drop } = this.zone(s);
    // Each zone has a continuous reference grade and a local plunge profile.
    // Drift from prior drops is represented by a shared 2.4 m datum per zone.
    const plunge = smooth((local - fall + 1.7) / 2.2);
    const deltaReturn = smooth((local - fall - 12) / (ZONE_LENGTH - fall - 12));
    return -s * this.grade - 2.4 * index - drop * plunge - (2.4 - drop) * deltaReturn;
  }

  surfaceBase(x, s) {
    const level=this.base(s);
    const { fall, local, drop }=this.zone(s);
    const relative=local-fall;
    if(relative < -3 || relative > 2.4)return level;
    const cross=clamp((x-this.center(s))/this.width(s),-1.18,1.18);
    // Broken rock under the lip shifts neighbouring chutes by a fraction of a metre.
    const ridge=.29*Math.sin(cross*10.4)+.22*cross+.15*Math.sin(cross*25.1);
    const original=smooth((relative+1.7)/2.2);
    const chute=smooth((relative+1.7+ridge)/2.2);
    return level+drop*(original-chute);
  }

  rapid(s) {
    const { fall, local } = this.zone(s);
    const boulderRun = band(local, fall - 66, fall - 5, 17);
    const plunge = band(local, fall - 6, fall + 1.6, 2.5);
    const boil = band(local, fall, fall + 10, 4.5);
    return clamp(.025 + boulderRun * .54 + plunge * .87 + boil * .33, .025, 1);
  }

  terrain(x, s) {
    const distance = x - this.center(s);
    const w = this.width(s);
    const bank = Math.abs(distance) - w;
    const { local, fall } = this.zone(s);
    const floor = this.surfaceBase(x,s);
    const shelf = smooth(-bank / (2.2 + .6 * Math.sin(s * .068)));
    const channel = smooth((-bank - 1.40) / (w * .82));
    const pool = .7 + 1.55 * band(local, 24, 86, 21) + 2.15 * band(local, fall, fall + 39, 8);
    const depth = shelf * .36 + channel * pool;
    const layer = .22 * Math.sin(x * .21 + s * .25) + .12 * Math.sin(x * .61 - s * .38) +
      .076 * Math.sin(x * 1.33 + s * .89);
    const shoulder = Math.max(0, bank);
    const spur = (1 - Math.cos(s * .039 + Math.sign(distance) * 1.64)) * .5;
    const wall = smooth((shoulder - 2.8) / (8.5 + spur * 8)) *
      (4.8 + spur * 17 * this.ridge) * (.4 + .76 * band(local, 48, 172, 35));
    const mountains = Math.max(0, shoulder - 13) *
      (.28 + .48 * spur + .22 * Math.sin(s * .018 + x * .063));
    return floor - .045 - depth + shoulder * .24 + wall + mountains +
      layer * (shelf * .20 + smooth(shoulder / 2) * 2.4) +
      Math.sin(shoulder * .43 + s * .13) * smooth(shoulder / 9) * 2.2;
  }

  obstacles(id) {
    let objects = this.rockFields.get(id);
    if (objects) return objects;
    const random = rng(hashSeed(this.seed + '|riverbed|' + id));
    objects = [];
    for (let i = 0; i < 9; i++) {
      const s = (id * CHUNK_LENGTH) + 1.3 + random() * (CHUNK_LENGTH - 2.6);
      const side = random() < .5 ? -1 : 1;
      const nearFall = Math.abs(s - this.fallAt(s)) < 6;
      const rough = this.rapid(s);
      const ratio = nearFall ? .87 + .14 * random() : i < 3 && rough > .32 ?
        .32 + .43 * random() : .49 + .48 * random();
      const x = this.center(s) + side * this.width(s) * ratio;
      const radius = .32 + random() * (rough > .32 ? 1.05 : .53);
      const crown = this.base(s) + (rough > .32 ? .55 : -.13) + random() * .36;
      objects.push({ x, s, z: -s, radius, crown, variant: Math.floor(random() * 6), angle: random() * 6.28 });
    }
    this.rockFields.set(id, objects);
    if (this.rockFields.size > 30) this.rockFields.delete(this.rockFields.keys().next().value);
    return objects;
  }

  field(x, s, result = {}) {
    const width = this.width(s);
    const centre = this.center(s);
    const cross = (x - centre) / width;
    const surface = this.surfaceBase(x,s);
    const depth = Math.max(0, surface - this.terrain(x, s));
    const rapid = this.rapid(s);
    const along = this.tangent(s);
    const normalize = 1 / Math.hypot(1, along);
    const bank = smooth((Math.abs(cross) - .52) / .48);
    const bedDrag = smooth(depth / .68);
    const downstream = (.48 + rapid * 3.35 + depth * .39) * (1 - .62 * bank) * (.22 + .78 * bedDrag);
    let longitudinal = downstream;
    let lateral = -.065 * cross + .17 * Math.sin(s * .073 + cross * 3) * (1 - bank) * rapid;
    let turbulence = rapid * .65;
    let foam = rapid * .4 + Math.max(0, .24 - depth) * rapid;
    const id = Math.floor(s / CHUNK_LENGTH);
    for (let k = id - 1; k <= id + 1; k++) {
      for (const ob of this.obstacles(k)) {
        const scale = ob.radius;
        const behind = (s - ob.s) / scale;
        if (behind < -2.9 || behind > 11 || ob.crown < surface - .66) continue;
        const blocking=smooth((ob.crown-surface+.66)/.52) * (1-smooth((behind-7)/4));
        const across = (x - ob.x - along * (s - ob.s)) / scale;
        if (Math.abs(across) > 4.5) continue;
        const front = bell(behind + .5, 1.33) * bell(across, 1.67) * blocking * smooth((behind+2.9)/.64);
        const wake = smooth((behind + .2) / 1.3) * Math.exp(-Math.max(0, behind) * .235) * bell(across, .97) * blocking;
        const shear = bell(Math.abs(across) - (.81 + .12 * Math.max(0, behind)), .48) *
          Math.exp(-Math.max(0, behind) * .15) * smooth((behind + 2.6) / 2) * blocking;
        lateral += downstream * (.85 * across * front - .50 * across * wake);
        longitudinal -= downstream * (.58 * front + 1.35 * wake);
        turbulence += .39 * shear + .43 * wake;
        foam += (.45 * shear + .22 * front + .42 * wake) * (.20 + rapid);
      }
    }
    const wet = smooth(depth / .11) * (1 - smooth((Math.abs(cross) - 1) / .065));
    result.vx = (along * longitudinal + lateral) * normalize * wet;
    result.vz = (-longitudinal + along * lateral) * normalize * wet;
    result.depth = depth;
    result.height = surface;
    result.rapid = rapid;
    result.turbulence = clamp(turbulence, 0, 1);
    result.foam = clamp(foam, 0, 1);
    return result;
  }

  wave(x, s, time) {
    const rapid = this.rapid(s);
    const amplitude = .012 + .10 * rapid;
    const modulus = s * 1.83 + x * .72;
    const seconds = time * (1.7 + rapid * 2.1);
    return amplitude * (Math.sin(modulus - seconds) + .37 * Math.sin(s * 4.14 - x * 2.02 - 1.56 * seconds));
  }

  surface(x, s, time = 0) {
    return this.surfaceBase(x,s) + this.wave(x,s,time);
  }

  current(x, s) {
    const f = this.field(x, s);
    return { x: f.vx, z: f.vz };
  }

  weatherTag(s) {
    return Math.abs(s - this.fallAt(s)) < 4 ? '瀑布' : this.rapid(s) > .3 ? '急流' : '林间河段';
  }
}
