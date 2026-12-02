import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  NormalBlending,
  ShaderMaterial,
} from 'three';
import type { Vec } from '../../geometry/vec';
import type { Host } from '../stage/sheetStage';

const vert = /* glsl */ `
attribute vec3 aA; attribute vec3 aB; attribute vec3 aSide; attribute vec4 aColA; attribute vec4 aColB; attribute vec3 aStyle;
uniform vec2 uRes; uniform float uPx;
varying vec4 vC; varying vec2 vQ; varying float vL; varying float vW; varying vec2 vDash;
void main() {
  vec4 ca = projectionMatrix * viewMatrix * vec4(aA, 1.0);
  vec4 cb = projectionMatrix * viewMatrix * vec4(aB, 1.0);
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
  vec2 dir = sb - sa; float l = length(dir); dir = l > 1e-4 ? dir / l : vec2(1.0, 0.0);
  vec2 n = vec2(-dir.y, dir.x);
  float w = aStyle.x * uPx * 0.5;       // the half width, in pixels of the buffer
  float pad = w + 1.0;
  float t = aSide.y;
  vec4 c = mix(ca, cb, t);
  // The quad grows past both ends by the half width: that is where the round cap lives.
  vec2 off = n * aSide.x * pad + dir * (t * 2.0 - 1.0) * pad;
  c.xy += off * 2.0 / uRes * c.w;
  gl_Position = c;
  vC = mix(aColA, aColB, t);
  vQ = vec2(t * l + (t * 2.0 - 1.0) * pad, aSide.x * pad);
  vL = l; vW = w; vDash = aStyle.yz * uPx;
}`;
const frag = /* glsl */ `
varying vec4 vC; varying vec2 vQ; varying float vL; varying float vW; varying vec2 vDash;
void main() {
  // The distance to the segment [0, L] along x: a capsule.
  float dx = vQ.x - clamp(vQ.x, 0.0, vL);
  float d = length(vec2(dx, vQ.y));
  float a = 1.0 - smoothstep(vW - 0.75, vW + 0.75, d);
  if (vDash.x > 0.0) {
    float ph = mod(vQ.x + vDash.y, vDash.x) - vDash.x * 0.5;
    a *= 1.0 - smoothstep(vDash.x * 0.28 - 0.75, vDash.x * 0.28 + 0.75, abs(ph));
  }
  gl_FragColor = vec4(vC.rgb, vC.a * a);
  #include <colorspace_fragment>
}`;

/** A colour in linear light with its alpha. */
export type Rgba = readonly [number, number, number, number];

export const rgba = (hex: number, alpha = 1): Rgba => {
  const c = new Color(hex);
  return [c.r, c.g, c.b, alpha];
};
export const withAlpha = (c: Rgba, alpha: number): Rgba => [c[0], c[1], c[2], alpha];

interface LineOptions {
  readonly max: number;
  /** Additive light instead of paint. */
  readonly add?: boolean;
  /** Tested against the body. */
  readonly depth?: boolean;
  readonly order?: number;
}

/**
 * Lines of constant width in pixels with round ends: every thin thing in space goes through this.
 * One draw call per layer; the list is refilled from scratch on each frame, so there is no state to rewind.
 */
export class Lines {
  private readonly geometry = new BufferGeometry();
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly max: number;
  private count = 0;

  constructor(host: Host, options: LineOptions) {
    const max = (this.max = options.max);
    const indices = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) indices.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    this.geometry.setIndex(new BufferAttribute(indices, 1));
    const attribute = (name: string, size: number) =>
      this.geometry.setAttribute(name, new BufferAttribute(new Float32Array(max * 4 * size), size).setUsage(DynamicDrawUsage));
    attribute('position', 3);
    attribute('aA', 3);
    attribute('aB', 3);
    attribute('aSide', 3);
    attribute('aColA', 4);
    attribute('aColB', 4);
    attribute('aStyle', 3);
    this.mesh = new Mesh(
      this.geometry,
      new ShaderMaterial({
        uniforms: { uRes: host.resUniform, uPx: host.pxUniform },
        vertexShader: vert,
        fragmentShader: frag,
        transparent: true,
        depthWrite: false,
        depthTest: options.depth ?? false,
        toneMapped: false,
        side: DoubleSide,
        blending: options.add ? AdditiveBlending : NormalBlending,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = options.order ?? 5;
    host.scene.add(this.mesh);
  }

  clear(): void {
    this.count = 0;
  }

  /** `w`: full width in pixels at 1080. `dash`: period in pixels at 1080. */
  add(a: Vec, b: Vec, ca: Rgba, cb: Rgba = ca, w = 2, dash = 0): void {
    if (this.count >= this.max) return;
    const attributes = this.geometry.attributes as Record<string, BufferAttribute>;
    const first = this.count++ * 4;
    for (let k = 0; k < 4; k++) {
      const vertex = first + k;
      attributes.position.setXYZ(vertex, ...a);
      attributes.aA.setXYZ(vertex, ...a);
      attributes.aB.setXYZ(vertex, ...b);
      attributes.aSide.setXYZ(vertex, k % 2 ? 1 : -1, k < 2 ? 0 : 1, 0);
      attributes.aColA.setXYZW(vertex, ...ca);
      attributes.aColB.setXYZW(vertex, ...cb);
      attributes.aStyle.setXYZ(vertex, w, dash, 0);
    }
  }

  /** A polyline through points, closed or not. */
  path(points: readonly Vec[], color: Rgba, w: number, closed = false): void {
    const n = points.length - (closed ? 0 : 1);
    for (let i = 0; i < n; i++) this.add(points[i], points[(i + 1) % points.length], color, color, w);
  }

  flush(): void {
    for (const attribute of Object.values(this.geometry.attributes as Record<string, BufferAttribute>)) attribute.needsUpdate = true;
    this.geometry.setDrawRange(0, this.count * 6);
    this.mesh.visible = this.count > 0;
  }
}
