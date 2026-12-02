import {
  AdditiveBlending,
  BufferGeometry,
  CustomBlending,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MultiplyBlending,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
} from 'three';
import { add, cross, dot, scale, sub, type Vec } from '../../geometry/vec';
import type { Theme } from '../engine/topic';
import type { Host, Pixel } from '../stage/sheetStage';
import { direction, shadow } from './geo';
import { Lines, rgba, withAlpha } from './lines';
import { CORNERS, cornersOf, type Window } from './plane';

/**
 * The sun as a thing in the frame: a disc the teacher takes in the hand, and the flood of parallel
 * light it stands for. Three layers, all functions of (u, v) and the front:
 *
 *   Beam   the prism of air that the window lets through. Closed-form chord per pixel, one pass.
 *   Rays   a fixed scatter of rays through the window: straight lines in constant pixels.
 *   Orb    the disc itself, drawn in pixels and last.
 *
 * What tells this sun from a lamp is that nothing here radiates. Every line in the frame has the
 * direction of the rays, and the flood does not start at the disc: rays and air run past it to the
 * rim of the stage, on both sides, so the disc stands in the light instead of giving it off. A beam
 * that began at the disc was tried and read as a spotlight. The disc is gold, not white, for the same
 * reason: a bulb is white. It has a halo but no spikes: a spike would be a ray not parallel to the others.
 */

interface SunColors {
  readonly ray: number;
  readonly core: Vec;
  readonly rim: Vec;
  readonly glow: Vec;
  readonly air: Vec;
  readonly ring: Vec;
  readonly bulb: Vec;
  readonly metal: Vec;
  readonly axis: number;
}
const COLORS: Readonly<Record<Theme, SunColors>> = {
  dark: {
    ray: 0xffcf8a,
    core: [1.0, 0.7, 0.2],
    rim: [1.0, 0.3, 0.02],
    glow: [1.0, 0.5, 0.12],
    air: [1.0, 0.72, 0.42],
    ring: [1, 0.84, 0.6],
    bulb: [1, 0.98, 0.93],
    metal: [0.46, 0.47, 0.5],
    axis: 0xfff0d0,
  },
  light: {
    ray: 0xb84400,
    core: [1.0, 0.6, 0.06],
    rim: [0.8, 0.2, 0.0],
    glow: [1.0, 0.56, 0.06],
    air: [1.0, 0.82, 0.52],
    ring: [0.5, 0.16, 0.0],
    bulb: [1, 0.99, 0.9],
    metal: [0.27, 0.27, 0.3],
    axis: 0x7a3000,
  },
};

const beamFrag = /* glsl */ `
#define PLANES 4
uniform mat4 uInv; uniform vec4 uPl[4]; uniform vec3 uD; uniform float uTop, uFrontW, uAmp, uCap;
uniform vec3 cAir; uniform vec2 uStreakO, uStreakN; uniform float uStreak; uniform vec4 uEdge, uWin;
#define NC 16
uniform int uNC; uniform vec3 uCa[NC]; uniform vec3 uCb[NC]; uniform float uCurtain;
varying vec2 vNdc;
float h1(float x) { return fract(sin(x * 91.17) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
void clipTo(vec3 n, float w, vec3 o, vec3 dv, inout float t0, inout float t1) {
  float A = dot(n, o) + w, B = dot(n, dv);
  if (abs(B) < 1e-7) { if (A > 0.0) t1 = -1.0; }
  else { float t = -A / B; if (B > 0.0) t1 = min(t1, t); else t0 = max(t0, t); }
}
void main() {
  vec4 a = uInv * vec4(vNdc, -1.0, 1.0), b = uInv * vec4(vNdc, 1.0, 1.0);
  vec3 o = a.xyz / a.w, dv = b.xyz / b.w - o;
  float t0 = 0.0, t1 = 1.0;
  for (int i = 0; i < PLANES; i++) clipTo(uPl[i].xyz, uPl[i].w, o, dv, t0, t1);
  clipTo(-uD, uFrontW, o, dv, t0, t1);             // behind the front of the light
  float tEnd = t1;
  clipTo(vec3(0.0, 0.0, -1.0), 0.0, o, dv, t0, t1); // above the sheet
  if (t1 <= t0) discard;
  bool onSheet = t1 < tEnd - 1e-6;
  float chord = (t1 - t0) * length(dv);
  vec3 pm = o + dv * (t0 + t1) * 0.5;
  // The air thins towards the sheet. uTop is only the reference for that; the flood itself has no top in the frame.
  float h = uTop - dot(pm, uD);
  float dens = mix(0.5, 1.0, exp(-h * 0.1));
  // The soft streaks that make the flood visible as a flow. They run along the image of the rays, so
  // they are parallel by construction and turn as one piece about the body. They carry no claim.
  float s = dot(gl_FragCoord.xy - uStreakO, uStreakN);
  float st = 0.62 * n1(s / 46.0) + 0.38 * n1(s / 13.0 + 7.0);
  st = mix(1.0, 0.45 + 1.1 * st * st, uStreak);
  // Optical depth, not a plain sum: looking along the rays the chord is the whole length of the flood, and
  // the air must saturate at a glow, not burn out to white.
  float I = uCap * (1.0 - exp(-uAmp * chord * dens / uCap)) * st;
  // The shadow in the air. Behind each rod the light is missing along a thin slab, from the rod down to the
  // shadow on the sheet: the same parallelogram as the plate of rays, and exact. Seen from the side
  // the slab takes a fixed share of the glow away, which is what makes the shadow a thing in space and
  // not a picture on the sheet. Its edge is one pixel wide, like the shadow it ends in.
  float keep = 1.0;
  for (int i = 0; i < NC; i++) {
    if (i >= uNC) break;
    vec3 a = uCa[i], e = uCb[i] - a;
    vec3 n = normalize(cross(e, uD));
    float den = dot(n, dv);
    if (abs(den) < 1e-6) continue;
    float t = dot(n, a - o) / den;
    if (t < t0 || t > t1) continue;
    vec3 x = o + t * dv - a;
    // x = al e - be D: solve in the plane with the two dot products.
    float ee = dot(e, e), eD = dot(e, uD), xe = dot(x, e), xD = dot(x, uD);
    float dd = ee - eD * eD;
    float al = (xe - eD * xD) / dd, be = (eD * xe - ee * xD) / dd;
    float w = max(fwidth(al), 1e-4);
    float cov = smoothstep(-w, w, al) * (1.0 - smoothstep(1.0 - w, 1.0 + w, al)) * step(0.0, be);
    keep *= 1.0 - uCurtain * cov;
  }
  I *= keep;
  // The head of the flood has no hard end: cut square, the first moments of the light are a block of air coming out of nowhere.
  I *= smoothstep(0.0, 3.0, dot(pm, uD) - uFrontW);
  // The flow dies out before the rail and the title: they are solid bands, and light cut off by a band reads as a mistake.
  I *= (1.0 - smoothstep(uEdge.x, uEdge.y, gl_FragCoord.x)) * (1.0 - smoothstep(uEdge.z, uEdge.w, gl_FragCoord.y));
#ifdef DARK
  // Over the page the air gives way: it must not lift the black of the shadow, and a sheet the light has not yet
  // reached stays as it is. Asked of the point of the page behind the pixel: a ray that leaves the air by the front
  // never reaches the page inside the air, and that part of the sheet would burn white.
  vec2 pg = (o + dv * (-o.z / dv.z)).xy;
  if (onSheet || (pg.x > uWin.x && pg.x < uWin.z && pg.y > uWin.y && pg.y < uWin.w)) discard;
  gl_FragColor = vec4(cAir * I, 1.0);
  #include <colorspace_fragment>
#else
  // On paper light cannot add. A warm stain that multiplies, so black stays black.
  gl_FragColor = vec4(mix(vec3(1.0), cAir, min(I, 0.5)), 1.0);
#endif
}`;

/** The radius of the disc in pixels at 1080, and of its grip ring in radii of the disc: the stage keeps both clear of its edges. */
export const SUN_RADIUS = 52;
export const SUN_RING = 1.34;

const orbVert = /* glsl */ `
uniform vec3 uC; uniform vec2 uRes; varying vec2 vQ;
void main() { vQ = position.xy; gl_Position = vec4((uC.xy + position.xy * uC.z) / uRes * 2.0 - 1.0, 0.0, 1.0); }`;
const orbFrag = /* glsl */ `
uniform vec3 uC; uniform float uR, uOn, uGrip, uPulse, uHot, uPxK, uLamp; uniform vec4 uBand; uniform vec3 cCore, cRim, cGlow, cRing, cBulb, cMetal;
varying vec2 vQ;
float box(vec2 p, vec2 half_, float aa) {
  vec2 e = abs(p) - half_;
  return (1.0 - smoothstep(-aa, aa, e.x)) * (1.0 - smoothstep(-aa, aa, e.y));
}
void main() {
  float d = length(vQ) * uC.z;                       // pixels from the centre
  // The lamp is a thing of another kind than the sun, and is seen to be before a word is read: small, white and near.
  // Its glass stands exactly where the rays meet, and it hangs from a cord: the sun hangs from nothing.
  float R = uR * mix(1.0, 0.4, uLamp);
  float r = d / R;
  float aa = 1.0;
  vec2 q = vQ * uC.z / R;                            // in radii, y up
  float aq = aa / R;
  // Only once the disc has become small: on the way there a socket would float over a sun.
  float fit = smoothstep(0.8, 1.0, uLamp);
  float neck = box(q - vec2(0.0, 1.05), vec2(0.62 - 0.22 * clamp(q.y - 0.6, 0.0, 1.0), 0.5), aq) * fit;
  float cap = box(q - vec2(0.0, 1.8), vec2(0.42, 0.3), aq) * fit;
  float cord = box(q - vec2(0.0, 7.0), vec2(1.1 / R * uPxK, 5.0), aq) * fit;
  float disc = max(1.0 - smoothstep(R - aa, R + aa, d), neck);
  // Limb darkening is what makes a disc a body and not a dot.
  float mu = sqrt(max(1.0 - r * r, 0.0));
  vec3 surf = mix(mix(cRim, cCore, pow(mu, 0.55)), cBulb, uLamp);
  float halo = exp(-max(r - 1.0, 0.0) * 2.4) * 0.5 + exp(-max(r - 1.0, 0.0) * 0.8) * 0.16;
  halo *= 1.0 + 0.7 * uLamp;
  // The window takes the whole quad: a shoulder near its end drew the rim of the glow as a disc in the air.
  halo *= pow(max(1.0 - dot(vQ, vQ), 0.0), 2.0);
  // The title and the table are solid bands: the glow fades out before them instead of being cut in a straight line.
  halo *= (1.0 - smoothstep(uBand.x, uBand.y, gl_FragCoord.y)) * (1.0 - smoothstep(uBand.z, uBand.w, gl_FragCoord.x));
  // The grip: a ring with four notches, so the disc says it can be taken.
  float ringR = uR * ${SUN_RING.toFixed(2)}, ringW = 1.5 * uPxK;
  float ring = 1.0 - smoothstep(ringW - 0.8, ringW + 0.8, abs(d - ringR));
  float ang = atan(vQ.y, vQ.x);
  float notch = abs(fract(ang / 1.5707963 + 0.5) - 0.5) * 1.5707963 * d;  // pixels from the nearest axis
  ring *= smoothstep(9.0 * uPxK, 11.0 * uPxK, notch);
  // The one soft wave that goes out from the ring the first time the sun can be taken: the only word the show says about it.
  float wave = (1.0 - smoothstep(ringW * 2.0 - 0.8, ringW * 2.0 + 0.8, abs(d - ringR * (1.0 + 0.8 * uPulse)))) * sin(3.14159 * uPulse) * (1.0 - uPulse);
  wave *= uGrip * 1.6;
#ifdef DARK
  vec3 col = mix(cGlow, cBulb, 0.55 * uLamp) * halo * (0.75 + 0.5 * uHot);
  col = mix(col, surf * (1.0 + 0.12 * uHot), disc);
  col += cRing * (ring * 0.5 * uGrip + wave) * (1.0 - disc);
  float metal = max(cap, cord) * (1.0 - disc);
  col = mix(col, cMetal, metal);
  // Premultiplied: the halo adds, the disc replaces, so the air behind cannot burn the gold into white.
  gl_FragColor = vec4(col * uOn, max(disc, metal) * uOn);
#else
  // Daylight leaves a sun no air to shine in, so the glow is carried by its own colour, strong enough not to be a sticker.
  float a = min(halo * 1.05, 0.8);
  vec3 col = cGlow;
  float line = max(ring * 0.85 * uGrip, wave);
  col = mix(col, cRing, line);
  a = max(a, line);
  col = mix(col, surf, disc); a = max(a, disc);
  // White glass on a pale room would vanish: it gets the thin outline a drawn bulb has.
  float glass = (1.0 - smoothstep(0.9 * uPxK, 1.9 * uPxK, abs(d - R))) * (1.0 - neck) * uLamp;
  col = mix(col, cMetal, glass); a = max(a, glass);
  float metal = max(cap, cord) * (1.0 - disc);
  col = mix(col, cMetal, metal); a = max(a, metal);
  gl_FragColor = vec4(col, a * uOn);
#endif
  #include <colorspace_fragment>
}`;

// A fixed scatter in the window: the plastic sequence, so no two rays line up for any sun, which a
// lattice would do along each of its rows.
const G = 1.32471795724;
const A1 = 1 / G;
const A2 = 1 / (G * G);
const scatter = (n: number): readonly (readonly [number, number])[] =>
  Array.from({ length: n }, (_, i) => [((0.5 + A1 * (i + 1)) % 1) * 2 - 1, ((0.5 + A2 * (i + 1)) % 1) * 2 - 1]);

/** The four walls of the flood: planes along the rays through the sides of the sheet. n.p + w <= 0 inside. */
function beamPlanes(win: Window, u: number, v: number): readonly (readonly [number, number, number, number])[] {
  const d: Vec = [u, v, 1];
  const corners = cornersOf(win);
  return corners.map((a, i) => {
    let n = direction(cross(sub(corners[(i + 1) % 4], a), d));
    if (dot(n, sub(win.c, a)) > 0) n = scale(n, -1);
    return [n[0], n[1], n[2], -dot(n, a)];
  });
}

/** The parameter along a ray at which its image enters the convex polygon, searching from the lit end. */
function enterPatch(h: Host, c: Vec, d: Vec, lo: number, hi: number, polygon: readonly Pixel[]): number {
  const inside = (t: number) => {
    const q = h.toPx(add(c, scale(d, t)));
    let sign = 0;
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i];
      const b = polygon[(i + 1) % polygon.length];
      const k = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
      if (k !== 0) {
        if (sign && Math.sign(k) !== sign) return false;
        sign = Math.sign(k);
      }
    }
    return true;
  };
  if (!inside(lo)) return lo;
  let a = lo;
  let b = Math.min(hi, lo + 14);
  if (inside(b)) return b;
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (inside(m)) a = m;
    else b = m;
  }
  return a;
}

/** How the sun sits on the screen: its pixel, the image of a ray there, and how far along the ray it stands. */
export interface SunScreen extends Pixel {
  /** The unit direction of the image of the rays. */
  readonly n: readonly [number, number];
  /** Pixels per unit of the ray parameter of the image. */
  readonly s: number;
  readonly t: number;
}

interface SunState {
  readonly u: number;
  readonly v: number;
  readonly screen: SunScreen;
  readonly on: number;
  /** The ring that says the disc can be taken. */
  readonly grip: number;
  /** The wave that goes out from it, 0 to 1. */
  readonly gripPulse: number;
  readonly hot: number;
  /** How far the disc has turned into the lamp, 0 to 1. */
  readonly lamp: number;
  readonly front: number;
  /** The line of the sun through the body: only while the hand is on the sun. */
  readonly axis: number;
  readonly curtain: number;
  /** How much of the flood is on. It is bright only while the light arrives; at rest the drawing is the subject. */
  readonly flow: number;
  /** The middle of the body the flood is about. */
  readonly anchor: Vec;
  /** What casts a shadow in the air. */
  readonly rods: readonly { readonly a: Vec; readonly b: Vec }[];
  /** 1 while nothing stands to the right of the stage: the light does not stop at its edge then, it leaves the window. */
  readonly open: number;
}

const SPREAD = 3;
const REACH = 30;
const CURTAIN_RODS = 16;

export class SunFx {
  private readonly colors: SunColors;
  private readonly points: readonly (readonly [number, number])[];
  private readonly rays: Lines;
  private readonly axis: Lines;
  private readonly orb: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly orbU: {
    readonly uC: IUniform<Vector3>;
    readonly uRes: IUniform<Vector2>;
    readonly uR: IUniform<number>;
    readonly uOn: IUniform<number>;
    readonly uGrip: IUniform<number>;
    readonly uPulse: IUniform<number>;
    readonly uHot: IUniform<number>;
    readonly uPxK: IUniform<number>;
    readonly uLamp: IUniform<number>;
    readonly uBand: IUniform<Vector4>;
    readonly cCore: IUniform<Vector3>;
    readonly cRim: IUniform<Vector3>;
    readonly cGlow: IUniform<Vector3>;
    readonly cRing: IUniform<Vector3>;
    readonly cBulb: IUniform<Vector3>;
    readonly cMetal: IUniform<Vector3>;
  };
  private readonly beam: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private readonly beamU: {
    readonly uInv: IUniform<Matrix4>;
    readonly uPl: IUniform<Vector4[]>;
    readonly uD: IUniform<Vector3>;
    readonly uTop: IUniform<number>;
    readonly uFrontW: IUniform<number>;
    readonly uAmp: IUniform<number>;
    readonly uCap: IUniform<number>;
    readonly uNC: IUniform<number>;
    readonly uCa: IUniform<Vector3[]>;
    readonly uCb: IUniform<Vector3[]>;
    readonly uCurtain: IUniform<number>;
    readonly cAir: IUniform<Vector3>;
    readonly uStreakO: IUniform<Vector2>;
    readonly uStreakN: IUniform<Vector2>;
    readonly uStreak: IUniform<number>;
    readonly uEdge: IUniform<Vector4>;
    readonly uWin: IUniform<Vector4>;
  };
  private readonly amp: number;

  constructor(
    private readonly host: Host,
    private readonly win: Window,
  ) {
    const dark = host.theme === 'dark';
    const C = (this.colors = COLORS[host.theme]);
    this.points = scatter(host.low ? 9 : 12);
    this.rays = new Lines(host, { max: 64, add: dark, depth: true, order: 4 });
    this.axis = new Lines(host, { max: 8, depth: true, order: 4 });
    this.amp = dark ? 0.022 : 0.05;
    this.beamU = {
      uInv: { value: new Matrix4() },
      uPl: { value: [0, 1, 2, 3].map(() => new Vector4()) },
      uD: { value: new Vector3() },
      uTop: { value: 30 },
      uFrontW: { value: -1e6 },
      uAmp: { value: this.amp },
      uCap: { value: dark ? 0.3 : 0.4 },
      uNC: { value: 0 },
      uCa: { value: Array.from({ length: CURTAIN_RODS }, () => new Vector3()) },
      uCb: { value: Array.from({ length: CURTAIN_RODS }, () => new Vector3()) },
      uCurtain: { value: 0 },
      cAir: { value: new Vector3(...C.air) },
      uStreakO: { value: new Vector2() },
      uStreakN: { value: new Vector2(0, 1) },
      uStreak: { value: 1 },
      uEdge: { value: new Vector4(1e5, 1e5 + 1, 1e5, 1e5 + 1) },
      uWin: { value: new Vector4(win.c[0] - win.w, win.c[1] - win.h, win.c[0] + win.w, win.c[1] + win.h) },
    };
    if (!host.low) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      this.beam = new Mesh(
        geometry,
        new ShaderMaterial({
          uniforms: this.beamU,
          defines: dark ? { DARK: 1 } : {},
          transparent: true,
          depthTest: false,
          depthWrite: false,
          toneMapped: false,
          blending: dark ? AdditiveBlending : MultiplyBlending,
          premultipliedAlpha: !dark,
          vertexShader: 'varying vec2 vNdc; void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: beamFrag,
        }),
      );
      this.beam.frustumCulled = false;
      this.beam.renderOrder = 3;
      host.scene.add(this.beam);
    }
    const quad = new BufferGeometry();
    quad.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 2, 1, 3]);
    this.orbU = {
      uC: { value: new Vector3() },
      uRes: host.resUniform,
      uR: { value: 60 },
      uOn: { value: 1 },
      uGrip: { value: 1 },
      uPulse: { value: 0 },
      uHot: { value: 0 },
      uPxK: host.pxUniform,
      uLamp: { value: 0 },
      uBand: { value: new Vector4(1e5, 1e5 + 1, 1e5, 1e5 + 1) },
      cCore: { value: new Vector3(...C.core) },
      cRim: { value: new Vector3(...C.rim) },
      cGlow: { value: new Vector3(...C.glow) },
      cRing: { value: new Vector3(...C.ring) },
      cBulb: { value: new Vector3(...C.bulb) },
      cMetal: { value: new Vector3(...C.metal) },
    };
    this.orb = new Mesh(
      quad,
      new ShaderMaterial({
        uniforms: this.orbU,
        defines: dark ? { DARK: 1 } : {},
        vertexShader: orbVert,
        fragmentShader: orbFrag,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        blending: dark ? CustomBlending : NormalBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
      }),
    );
    this.orb.frustumCulled = false;
    this.orb.renderOrder = 9;
    host.scene.add(this.orb);
  }

  /** The height of the plane of the sun: the plane through the disc's point on the axis. */
  topOf(u: number, v: number, t: number, anchor: Vec): number {
    return dot(anchor, direction([u, v, 1])) + t * Math.hypot(u, v, 1);
  }

  /** Everything is a function of these numbers. */
  set({ u, v, screen, on, grip, gripPulse, hot, lamp, front, axis, curtain, flow, anchor, rods, open }: SunState): void {
    const { host: h, win, colors } = this;
    const dark = h.theme === 'dark';
    const d: Vec = [u, v, 1];
    const s = direction(d);
    const px = h.dpr;
    const H = h.css[1];
    const scaleK = h.k;
    const radius = SUN_RADIUS * scaleK;
    const top = (H - h.rect.y) * px;
    // Where the light has to be gone by: the table, or past the end of the window with room for the whole fade.
    const stageEnd = h.rect.x + h.rect.w;
    const rimX = stageEnd + (h.css[0] + 240 * scaleK - stageEnd) * open;
    const right = rimX * px;
    // The orb. A plane of the buffer: y up.
    const O = this.orbU;
    O.uC.value.set(screen.x * px, (H - screen.y) * px, radius * 4.2 * px);
    O.uR.value = radius * px;
    O.uOn.value = on;
    O.uGrip.value = grip;
    O.uPulse.value = gripPulse;
    O.uHot.value = hot;
    O.uLamp.value = lamp;
    O.uBand.value.set(top - 120 * scaleK * px, top, right - 80 * scaleK * px, right);
    this.orb.visible = on > 0.004;

    // The rays: from the plane of the sun down to the sheet, behind the front.
    this.rays.clear();
    const color = rgba(colors.ray);
    const peak = (dark ? 0.42 : 0.5) * on * flow;
    // A ray ends where it enters the image of the lit page, in both themes: across the sheet it would only
    // cross the drawing, and the drawing is what the frame is for. Rays to the sheet itself are the front's.
    const patch = CORNERS.map(([i, j]) => h.toPx([win.c[0] + i * win.w, win.c[1] + j * win.h, 0]));
    if (on > 0.004) {
      for (const [i, j] of this.points) {
        // The scatter stands at the height of the body, around it: the rays worth seeing are the ones near it.
        const c: Vec = [anchor[0] + i * SPREAD, anchor[1] + j * SPREAD, anchor[2]];
        const foot = shadow(c, u, v);
        if (Math.abs(foot[0] - win.c[0]) > win.w || Math.abs(foot[1] - win.c[1]) > win.h) continue;
        const tTop = REACH / Math.hypot(u, v, 1);
        const tEnd = -c[2];
        const tFront = front > -1e5 ? (front - dot(c, s)) / dot(d, s) : tEnd;
        let lo = Math.max(tEnd, tFront);
        if (lo >= tTop) continue;
        lo = Math.max(lo, enterPatch(h, c, d, lo, tTop, patch));
        // The far end: where the image of the ray leaves the stage, faded over the last stretch.
        const q0 = h.toPx(add(c, scale(d, lo)));
        const q1 = h.toPx(add(c, scale(d, tTop)));
        const crossAt = (x0: number, x1: number, limit: number) => (x1 > x0 + 1e-6 && limit < x1 ? (limit - x0) / (x1 - x0) : 1);
        const leaves = Math.min(crossAt(q0.x, q1.x, rimX), crossAt(-q0.y, -q1.y, -h.rect.y));
        const tOut = lo + (tTop - lo) * Math.max(0, leaves);
        const pxPerT = Math.hypot(q1.x - q0.x, q1.y - q0.y) / Math.max(tTop - lo, 1e-6);
        const tFade = tOut - Math.min((tOut - lo) * 0.6, (240 * scaleK) / Math.max(pxPerT, 1e-3));
        if (tOut <= lo + 1e-3) continue;
        const a = add(c, scale(d, tOut));
        const m = add(c, scale(d, tFade));
        const b = add(c, scale(d, lo));
        const near = add(c, scale(d, lo + Math.min(1.1, (tFade - lo) * 0.2)));
        this.rays.add(a, m, withAlpha(color, 0), withAlpha(color, peak));
        this.rays.add(m, near, withAlpha(color, peak), withAlpha(color, peak));
        this.rays.add(near, b, withAlpha(color, peak), withAlpha(color, 0));
      }
    }
    this.rays.flush();

    this.axis.clear();
    if (axis > 0.004) {
      const c = rgba(colors.axis, 0.75 * axis);
      this.axis.add(add(anchor, scale(d, screen.t)), add(anchor, scale(d, -anchor[2])), c, c, 3, 22);
    }
    this.axis.flush();

    // The air.
    if (this.beam) {
      const U = this.beamU;
      this.beam.visible = on > 0.004 && flow > 0.004;
      U.uInv.value.copy(h.M).invert();
      beamPlanes(win, u, v).forEach((plane, i) => U.uPl.value[i].set(...plane));
      U.uD.value.set(...s);
      U.uTop.value = this.topOf(u, v, screen.t, anchor);
      U.uFrontW.value = front;
      U.uAmp.value = this.amp * flow;
      U.uEdge.value.set(right - 240 * scaleK * px, right, top - 110 * scaleK * px, top);
      const at = h.toPx(anchor);
      U.uStreakO.value.set(at.x * px, (H - at.y) * px);
      // The normal of the image of the rays, in a y-up buffer.
      U.uStreakN.value.set(screen.n[1], screen.n[0]);
      U.uStreak.value = Math.min(1, screen.s / 60);
      U.uNC.value = Math.min(rods.length, CURTAIN_RODS);
      U.uCurtain.value = curtain;
      rods.slice(0, CURTAIN_RODS).forEach((rod, i) => {
        U.uCa.value[i].set(...rod.a);
        U.uCb.value[i].set(...rod.b);
      });
    }
  }
}
