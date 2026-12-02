import {
  BufferGeometry,
  Color,
  ConstantAlphaFactor,
  CustomBlending,
  DynamicDrawUsage,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneMinusConstantAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type BufferAttribute,
  type IUniform,
} from 'three';
import { dot, length, sub, type Vec } from '../../geometry/vec';
import type { Host } from '../stage/sheetStage';
import { direction } from './geo';

/**
 * The body. Copper is not a colour, it is a room seen in a curved mirror tinted by the F0 of copper, so
 * the shader does not sample a baked environment: it computes the room. The sheet in that room is the
 * real sheet: a reflection ray that goes down hits z = 0 and asks the same question the sheet asks,
 * whether that spot lies in the beam. So the rods carry a reflection of the lit page that moves with
 * the sun, and the light front runs along them. All of it is a function of the uniforms; nothing is
 * baked, which also means no PMREM and no cube map for a weak card to carry.
 *
 * What the shader adds on top of the physics are three cues a wire body needs to be read in a second:
 * the depth of a rod (far rods sink towards the colour of the air), the gap (a far rod stops a few
 * pixels short of a near rod that crosses it, the way a careful hand draws it), and the contact (a
 * brazed fillet where a rod enters a joint, and the darkness in that corner).
 */

const NSEG = 24; // rods that can cut a gap in each other

const common = /* glsl */ `
uniform vec3 uView, uSun;       // unit, to the eye and to the sun
uniform vec4 uFront;            // see the wall: lit where dot(p, uSun) >= uFront.w
uniform vec4 uPage;             // the sheet: x0, y0, x1, y1
uniform float uLit;             // the same switch of the sun as the wall has
uniform vec2 uDepth;            // dot(p, uView) at the far and the near end of the body
uniform float uCue, uAlpha;
uniform vec3 cAir;              // what far rods sink towards
varying vec3 vP, vN; varying float vX; varying float vSelf;

// Measured copper is (0.955, 0.638, 0.538). Pushed a little towards red: a projector and a tone curve both
// wash a metal out, and the first thing lost is the difference between copper and steel.
const vec3 F0 = vec3(0.96, 0.53, 0.33);
float arrivedAt(vec3 p, float w) { return uLit * smoothstep(-w, w, dot(p, uSun) - uFront.w); }

// Radiance of the room in direction R from point p.
float softbox(vec3 R, vec3 c, vec2 half_, vec3 ax, vec3 ay, float edge) {
  // A rectangle on the sky: the projection of R on its plane, with a soft rim.
  float k = dot(R, c);
  if (k <= 0.0) return 0.0;
  vec2 q = vec2(dot(R, ax), dot(R, ay)) / k;
  vec2 e = abs(q) - half_;
  return (1.0 - smoothstep(-edge, edge, e.x)) * (1.0 - smoothstep(-edge, edge, e.y));
}
vec3 sheetIn(vec3 p, vec3 R, float rough) {
  // The page: the spot this ray lands on, and whether the beam lights it.
  float t = p.z / max(-R.z, 1e-3);
  vec3 q = p + R * t;
  vec2 ctr = (uPage.xy + uPage.zw) * 0.5, dW = abs(q.xy - ctr) - (uPage.zw - uPage.xy) * 0.5;
  float soft = 0.25 + (rough + 0.08) * t * 0.9;
  float lit = (1.0 - smoothstep(-soft, soft, dW.x)) * (1.0 - smoothstep(-soft, soft, dW.y));
  lit *= arrivedAt(q, 0.2);
  return vec3(1.0, 0.975, 0.93) * lit;
}
vec3 room(vec3 p, vec3 R, float rough) {
  float up = R.y * 0.5 + 0.5;
  vec3 c;
  float e = 0.12 + rough * 0.8;
#ifdef DARK
  // Metal shows its colour only where it mirrors something bright, so the room needs a wide soft wall
  // behind the viewer. A black room with two strips gives chrome: black rods with white lines.
  float wall = smoothstep(-0.25, 0.95, dot(R, uView));
  c = mix(vec3(0.02, 0.02, 0.026), vec3(0.5, 0.46, 0.42), wall * wall * wall);
  // Black flags cut the wall: the darkness inside a highlight is what the eye reads as polish.
  c *= 1.0 - 0.9 * softbox(R, normalize(vec3(0.45, -0.55, 0.7)), vec2(1.2, 0.13), vec3(0.84, 0.3, -0.4), vec3(0.2, 0.8, 0.5), e);
  c *= 1.0 - 0.85 * softbox(R, normalize(vec3(-0.55, 0.3, 0.75)), vec2(0.14, 1.2), vec3(0.8, 0, 0.6), vec3(0, 1, 0), e);
  // Two strips of a studio: a long one overhead, a cool one on the far side of the sun.
  c += vec3(1.0, 0.97, 0.92) * 2.0 * softbox(R, normalize(vec3(-0.25, 0.92, 0.3)), vec2(1.5, 0.2), vec3(1, 0, 0), vec3(0, 0.3, -0.95), e);
  c += vec3(0.55, 0.72, 1.0) * 1.1 * softbox(R, normalize(vec3(-uSun.x - 0.5, -uSun.y * 0.3, 0.65)), vec2(0.14, 1.1), vec3(0.8, 0, 0.6), vec3(0, 1, 0), e);
#else
  // A bright room with black flags: dark field, so a rod keeps a dark edge on white paper.
  c = mix(vec3(0.24, 0.23, 0.22), vec3(0.82, 0.8, 0.76), smoothstep(0.3, 0.85, up));
  c *= 1.0 - 0.92 * softbox(R, normalize(vec3(0.62, -0.1, 0.75)), vec2(0.34, 1.4), vec3(0.77, 0, -0.63), vec3(0, 1, 0), e);
  c *= 1.0 - 0.9 * softbox(R, normalize(vec3(-0.75, 0.25, 0.6)), vec2(0.2, 1.2), vec3(0.62, 0, 0.78), vec3(0, 1, 0), e);
  c += vec3(1.0, 0.97, 0.9) * 2.2 * softbox(R, normalize(vec3(-0.25, 0.92, 0.3)), vec2(1.2, 0.2), vec3(1, 0, 0), vec3(0, 0.3, -0.95), e);
#endif
  if (R.z < 0.0) c = mix(c, sheetIn(p, R, rough) * SHEET_LEVEL, smoothstep(0.0, -0.08 - rough * 0.3, R.z));
#ifdef DARK
  // The dark room is not black in any direction: a dim warm glow all round, the light of the stage spilling on the
  // walls. Without it every part of a rod that does not face the wall or the page mirrors black, and a rod turned
  // away from the eye (the far ones, the whole body when the camera looks against the sun) was dark brown on black.
  c += ROOM_FLOOR;
#endif
  // The sun itself, as a wide warm lobe: the part of its glow that a rough surface can gather.
  c += vec3(1.0, 0.86, 0.66) * 0.9 * pow(max(dot(R, uSun), 0.0), 12.0) * arrivedAt(p, 0.05);
  return c;
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }

vec3 shade(vec3 N, float rough, float ao) {
  vec3 V = uView, R = reflect(-V, N);
  float nv = max(dot(N, V), 1e-3);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
  // Two bounces in the crease of the metal are where copper gets its depth of colour: dim light is
  // redder than bright light. The bright part stays one bounce, so the highlight keeps its warmth without going brown.
  vec3 rm = room(vP, R, rough);
  // BOUNCE_ONE keeps part of the dim light at one bounce: two bounces take copper's green and blue twice, and in the
  // dark room the shaded side went the dark red of the background.
  vec3 col = rm * F * mix(F, vec3(1.0), max(BOUNCE_ONE, smoothstep(0.1, 1.1, dot(rm, vec3(0.33)))));
  float hit = arrivedAt(vP, 0.05);
  // The sun's own highlight: a hard GGX peak, gated by the front, so the light is seen to arrive.
  vec3 H = normalize(uSun + V);
  float nl = max(dot(N, uSun), 0.0);
  col += F * min(ggx(max(dot(N, H), 0.0), rough * rough), 30.0) * nl * SUN_LEVEL * hit;
#ifdef DARK
  // Before the light arrives the room is dim, and copper is a shape, not a mirror.
  col *= mix(UNLIT_KEEP, 1.0, hit);
#endif
  return col * ao;
}
vec3 finish(vec3 col, float nv) {
  float k = clamp((dot(vP, uView) - uDepth.x) / max(uDepth.y - uDepth.x, 1e-3), 0.0, 1.0);
  float depthK = mix(1.0, mix(FAR_KEEP, 1.08, k), uCue);
#ifdef DARK
  col *= depthK;
#else
  col = mix(cAir, col, depthK);
  // The rim that keeps a shining rod apart from a white page.
  col *= mix(0.32, 1.0, smoothstep(0.0, 0.42, nv));
#endif
  return col;
}
`;

const rodVert = /* glsl */ `
attribute vec3 iA, iB; attribute vec4 iR; attribute float iId; attribute vec2 iJ;
uniform vec3 uView, uSun;
varying vec3 vP, vN; varying float vX; varying float vSelf; varying float vDepth; varying vec2 vJ;
void main() {
  float t = position.x, phi = position.y;
  vec3 ax = iB - iA; float L = length(ax); vec3 w = ax / L;
  vec3 h = abs(w.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
  vec3 n1 = normalize(cross(w, h)), n2 = cross(w, n1);
  vec3 rad = n1 * cos(phi) + n2 * sin(phi);
  // The fillet: the radius swells where the rod meets a joint, along an exponential from the surface of
  // the joint. iR: radius at the two ends, the joint radius and the length of the fillet.
  float xa = t * L, xb = (1.0 - t) * L, r0 = mix(iR.x, iR.y, t);
  float ea = exp(-max(xa - iR.z * 0.6, 0.0) / iR.w), eb = exp(-max(xb - iR.z * 0.6, 0.0) / iR.w);
#ifdef LOW
  ea = eb = 0.0;   // eight rings cannot carry a fillet: it would swell the whole rod
#endif
  float swell = 0.42 * (ea + eb);
  float r = r0 * (1.0 + swell);
  float slope = r0 * 0.42 * (-ea + eb) / iR.w;  // dr/dx along the axis
  vec3 p = iA + w * xa + rad * r;
  vP = p; vN = normalize(rad - w * slope);
  vX = min(xa, xb) - iR.z;
  vSelf = iId; vJ = iJ;
  vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.0);
  vDepth = dot(p, uView);
  gl_Position = c;
}`;
const rodFrag = /* glsl */ `
#define NSEG ${NSEG}
varying float vDepth; varying vec2 vJ;
uniform vec3 uSa[NSEG]; uniform vec3 uSb[NSEG]; uniform vec2 uSj[NSEG]; uniform float uSw[NSEG]; uniform int uNS; uniform float uGap;
float hash1(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float wob(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f) - 0.5; }
void main() {
  float cov = 1.0;
#ifndef LOW
  if (uGap > 0.0) {
    vec2 q = gl_FragCoord.xy;
    for (int i = 0; i < NSEG; i++) {
      if (i >= uNS) break;
      // Rods that meet at a joint do not cross: they touch, and a gap there would cut the contact.
      vec2 oj = uSj[i];
      if (abs(oj.x - vJ.x) < 0.5 || abs(oj.x - vJ.y) < 0.5 || abs(oj.y - vJ.x) < 0.5 || abs(oj.y - vJ.y) < 0.5) continue;
      vec2 a = uSa[i].xy, ab = uSb[i].xy - a;
      float h = clamp(dot(q - a, ab) / max(dot(ab, ab), 1.0), 0.0, 1.0);
      float dep = mix(uSa[i].z, uSb[i].z, h);
      float d = length(q - a - h * ab);
      float nearer = smoothstep(0.35, 0.6, dep - vDepth);
      cov = min(cov, mix(1.0, smoothstep(uSw[i] - 1.0, uSw[i] + 0.2, d), nearer * uGap));
    }
  }
#endif
  vec3 N = normalize(vN);
#ifndef LOW
  // A drawn rod is never a perfect cylinder: the reflection wanders a little along its length.
  float s = dot(vP, vec3(5.1, 4.3, 3.7)) + vSelf * 3.1;
  N = normalize(N + (wob(s) * 0.05 + wob(s * 3.3) * 0.022) * cross(N, normalize(uView + N * 0.2)));
#endif
  float ao = mix(0.34, 1.0, smoothstep(0.0, 0.2, vX));
#ifdef LOW
  float l = 0.5 + 0.5 * dot(N, normalize(uSun + uView));
  vec3 col = mix(LOW_DARK, LOW_LIT, l * l) * ao;
#else
  // Four looks across the pixel. The highlight of a rod is narrower than a pixel at 1x, and a rod that is nearly level
  // stairs it into a rope; it is aliasing and nothing of the metal: at 2x the same rod is clean. Rods are a few
  // hundred pixels long, so the extra looks cost next to nothing, and a wider highlight would have changed the copper.
  vec3 ex = dFdx(N), ey = dFdy(N);
  vec3 col = 0.25 * (shade(normalize(N + 0.125 * ex + 0.375 * ey), 0.24, ao) + shade(normalize(N - 0.125 * ex - 0.375 * ey), 0.24, ao) + shade(normalize(N + 0.375 * ex - 0.125 * ey), 0.24, ao) + shade(normalize(N - 0.375 * ex + 0.125 * ey), 0.24, ao));
#endif
  col = finish(col, max(dot(N, uView), 0.0));
#ifdef LOW
  gl_FragColor = vec4(col, uAlpha);
#else
  // The alpha here is only the coverage of the gap; how far the body is faded comes from the blend constant (see the material).
  gl_FragColor = vec4(col, cov);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ballVert = /* glsl */ `
attribute vec3 iC; attribute float iRad; attribute vec3 iD0, iD1, iD2;
uniform vec3 uView;
varying vec3 vP, vN; varying float vX; varying float vSelf; varying vec3 vD0, vD1, vD2;
void main() {
  vec3 p = iC + normalize(position) * iRad;
  vP = p; vN = normalize(position); vX = 1.0; vSelf = -1.0;
  vD0 = iD0; vD1 = iD1; vD2 = iD2;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const ballFrag = /* glsl */ `
varying vec3 vD0, vD1, vD2;
void main() {
  vec3 N = normalize(vN);
  // The corner between a rod and the joint: darkness that closes around the direction of each rod.
  float c = max(max(dot(N, vD0), dot(N, vD1)), dot(N, vD2));
  float ao = mix(1.0, 0.42, smoothstep(0.62, 0.92, c));
#ifdef LOW
  float l = 0.5 + 0.5 * dot(N, normalize(uSun + uView));
  vec3 col = mix(LOW_DARK, LOW_LIT, l * l) * ao;
#else
  vec3 col = shade(N, 0.17, ao);
#endif
  col = finish(col, max(dot(N, uView), 0.0));
  gl_FragColor = vec4(col, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function rodGeometry(rings: number, sides: number): InstancedBufferGeometry {
  // Rings crowd towards the ends, where the fillet needs them.
  const ts = Array.from({ length: rings }, (_, i) => {
    const c = i / (rings - 1);
    return c < 0.5 ? 0.5 * (2 * c) ** 2.6 : 1 - 0.5 * (2 - 2 * c) ** 2.6;
  });
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < rings; i++) for (let j = 0; j <= sides; j++) position.push(ts[i], (j / sides) * Math.PI * 2, 0);
  const row = sides + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * row + j;
      const b = a + row;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  return geometry;
}

export interface RodLine {
  readonly a: Vec;
  readonly b: Vec;
}

interface CopperState {
  readonly u: number;
  readonly v: number;
  readonly alpha: number;
  readonly front: number;
  readonly page: readonly [number, number, number, number];
  readonly lit: number;
}

const ROD_RADIUS = 0.052;
const JOINT_RADIUS = 0.108;
const FILLET = 0.04;

/** The copper body. It is laid once, and `move` sets it elsewhere while a step sets the stage. */
export class CopperBody {
  private readonly uniforms: {
    readonly uView: IUniform<Vector3>;
    readonly uSun: IUniform<Vector3>;
    readonly uLit: IUniform<number>;
    readonly uFront: IUniform<Vector4>;
    readonly uPage: IUniform<Vector4>;
    readonly uDepth: IUniform<Vector2>;
    readonly uCue: IUniform<number>;
    readonly uAlpha: IUniform<number>;
    readonly cAir: IUniform<Color>;
    readonly uSa: IUniform<Vector3[]>;
    readonly uSb: IUniform<Vector3[]>;
    readonly uSj: IUniform<Vector2[]>;
    readonly uSw: IUniform<Float32Array>;
    readonly uNS: IUniform<number>;
    readonly uGap: IUniform<number>;
  };
  private readonly rodMesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly ballMesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(
    private readonly host: Host,
    private rods: readonly RodLine[],
    private joints: readonly Vec[],
  ) {
    const dark = host.theme === 'dark';
    const { low } = host;
    const defines = {
      ...(dark ? { DARK: 1 } : {}),
      ...(low ? { LOW: 1 } : {}),
      SHEET_LEVEL: dark ? '0.95' : '0.62',
      SUN_LEVEL: dark ? '1.6' : '1.2',
      // In the dark the far rods sink towards black, which is the background itself: past this a far edge is gone,
      // most of all on a projector, whose black is a grey. Near rods still read half as bright again as far ones.
      FAR_KEEP: '0.72',
      // The glow of the dark room in every direction (see room()), and how much of the copper stays before the sun
      // reaches it or with no sun at all; with these the shaded side of a rod stays above the background.
      ROOM_FLOOR: 'vec3(0.28, 0.263, 0.246)',
      UNLIT_KEEP: '0.6',
      BOUNCE_ONE: dark ? '0.3' : '0.0',
      LOW_DARK: dark ? 'vec3(0.26, 0.08, 0.03)' : 'vec3(0.3, 0.09, 0.03)',
      LOW_LIT: dark ? 'vec3(1.0, 0.46, 0.2)' : 'vec3(0.8, 0.3, 0.1)',
    };
    this.uniforms = {
      uView: { value: new Vector3(0, 0, 1) },
      uSun: { value: new Vector3(0, 0, 1) },
      uLit: { value: 1 },
      uFront: { value: new Vector4(0, 0, 1, -1e6) },
      uPage: { value: new Vector4(-6, -6, 6, 6) },
      uDepth: { value: new Vector2(0, 1) },
      uCue: { value: 1 },
      uAlpha: { value: 1 },
      cAir: { value: new Color(dark ? 0x0f1115 : 0xe0a988) },
      uSa: { value: Array.from({ length: NSEG }, () => new Vector3()) },
      uSb: { value: Array.from({ length: NSEG }, () => new Vector3()) },
      uSj: { value: Array.from({ length: NSEG }, () => new Vector2(-9, -9)) },
      uSw: { value: new Float32Array(NSEG) },
      uNS: { value: 0 },
      uGap: { value: 1 },
    };
    const material = (vertexShader: string, fragmentShader: string, alphaToCoverage: boolean) =>
      new ShaderMaterial({
        uniforms: this.uniforms,
        defines,
        vertexShader,
        fragmentShader: common + fragmentShader,
        alphaToCoverage,
        transparent: true,
      });
    const ball = new InstancedBufferGeometry();
    ball.setAttribute('position', new IcosahedronGeometry(1, low ? 2 : 5).attributes.position);
    const rodMaterial = material(rodVert, rodFrag, !low);
    if (!low) {
      // With alpha to coverage the alpha of a fragment both drops samples and blends the ones left, so a faded body
      // came out at alpha squared: the dimmed cube at a third, its rods all but gone while its joints stayed. The
      // fragment's alpha therefore carries only the coverage of the gap, and the fade is a blend constant.
      rodMaterial.blending = CustomBlending;
      rodMaterial.blendSrc = ConstantAlphaFactor;
      rodMaterial.blendDst = OneMinusConstantAlphaFactor;
    }
    this.rodMesh = new Mesh(rodGeometry(low ? 8 : 26, low ? 10 : 20), rodMaterial);
    this.ballMesh = new Mesh(ball, material(ballVert, ballFrag, false));
    for (const mesh of [this.rodMesh, this.ballMesh]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      host.scene.add(mesh);
    }
    this.lay();
  }

  private lay(): void {
    const { rods, joints } = this;
    const jointOf = (p: Vec) => joints.findIndex((c) => length(sub(c, p)) < 1e-6);
    const floats = (n: number, k: number) => new Float32Array(n * k);
    const iA = floats(rods.length, 3);
    const iB = floats(rods.length, 3);
    const iR = floats(rods.length, 4);
    const iId = floats(rods.length, 1);
    const iJ = floats(rods.length, 2);
    rods.forEach((rod, i) => {
      iA.set(rod.a, i * 3);
      iB.set(rod.b, i * 3);
      iR.set([ROD_RADIUS, ROD_RADIUS, JOINT_RADIUS, FILLET], i * 4);
      iId[i] = i;
      iJ.set([jointOf(rod.a), jointOf(rod.b)], i * 2);
      this.uniforms.uSj.value[i].set(iJ[i * 2], iJ[i * 2 + 1]);
    });
    const put = (geometry: BufferGeometry, name: string, array: Float32Array, size: number) =>
      geometry.setAttribute(name, new InstancedBufferAttribute(array, size).setUsage(DynamicDrawUsage));
    const rod = this.rodMesh.geometry;
    put(rod, 'iA', iA, 3);
    put(rod, 'iB', iB, 3);
    put(rod, 'iR', iR, 4);
    put(rod, 'iId', iId, 1);
    put(rod, 'iJ', iJ, 2);
    rod.instanceCount = rods.length;
    const iC = floats(joints.length, 3);
    const iRad = floats(joints.length, 1);
    const arms = [floats(joints.length, 3), floats(joints.length, 3), floats(joints.length, 3)];
    joints.forEach((joint, i) => {
      iC.set(joint, i * 3);
      iRad[i] = JOINT_RADIUS;
      const near = rods.flatMap((r) =>
        length(sub(r.a, joint)) < 1e-6 ? [direction(sub(r.b, joint))] : length(sub(r.b, joint)) < 1e-6 ? [direction(sub(r.a, joint))] : [],
      );
      arms.forEach((arm, k) => arm.set(near[k] ?? [0, 0, 0], i * 3));
    });
    const ball = this.ballMesh.geometry;
    put(ball, 'iC', iC, 3);
    put(ball, 'iRad', iRad, 1);
    arms.forEach((arm, k) => put(ball, `iD${k}`, arm, 3));
    ball.instanceCount = joints.length;
  }

  /** The same body at another place. Nothing is reallocated. */
  move(rods: readonly RodLine[], joints: readonly Vec[]): void {
    this.rods = rods;
    this.joints = joints;
    const rod = this.rodMesh.geometry.attributes as Record<string, BufferAttribute>;
    const ball = this.ballMesh.geometry.attributes as Record<string, BufferAttribute>;
    rods.forEach((r, i) => {
      rod.iA.setXYZ(i, ...r.a);
      rod.iB.setXYZ(i, ...r.b);
    });
    joints.forEach((c, i) => ball.iC.setXYZ(i, ...c));
    rod.iA.needsUpdate = rod.iB.needsUpdate = ball.iC.needsUpdate = true;
  }

  set({ u, v, alpha, front, page, lit }: CopperState): void {
    const { uniforms: U, host: h } = this;
    const s = direction([u, v, 1]);
    U.uSun.value.set(...s);
    U.uLit.value = lit;
    U.uFront.value.set(s[0], s[1], s[2], front);
    U.uPage.value.set(...page);
    U.uAlpha.value = alpha;
    this.rodMesh.material.blendAlpha = alpha;
    const { c } = h.view;
    U.uView.value.set(...c);
    let lo = 1e9;
    let hi = -1e9;
    for (const joint of this.joints) {
      const d = dot(joint, c);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    U.uDepth.value.set(lo, hi);
    // The gaps: the rods in pixels of the buffer, y up, with their depth along the view.
    const H = h.css[1];
    const k = h.dpr;
    const n = Math.min(this.rods.length, NSEG);
    U.uNS.value = n;
    this.rods.slice(0, n).forEach((rod, i) => {
      const a = h.toPx(rod.a);
      const b = h.toPx(rod.b);
      U.uSa.value[i].set(a.x * k, (H - a.y) * k, dot(rod.a, c));
      U.uSb.value[i].set(b.x * k, (H - b.y) * k, dot(rod.b, c));
      // The rod's half width and a gap of 6 px at 1080.
      U.uSw.value[i] = (ROD_RADIUS * h.unitPx + 6 * h.k) * k;
    });
    this.rodMesh.visible = this.ballMesh.visible = alpha > 0.004;
  }
}
