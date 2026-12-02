import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HemisphereLight,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  type IUniform,
  type Texture,
} from 'three';
import { cross, type Vec } from '../../geometry/vec';
import type { Theme } from '../engine/topic';
import { direction } from '../fx/geo';
import { NB, NI, NR, ribbonFrag, ribbonVert, sheetFrag, sheetVert, wallFrag, wallVert } from './sheetShaders';
import { PALETTES, type Ball, type Palette, type Plate, type Rect, type Ribbon, type Rod, type SheetFrame, type View } from './sheetFrame';

/** Nothing is gained past this on a board, and a school machine pays for every pixel. */
const LARGEST_PIXEL_RATIO = 2;
const MAX_PLATES = 24;
const MAX_RIBBONS = 400;

export interface Pixel {
  readonly x: number;
  readonly y: number;
}

/** The axes of the camera: towards it, right and up. */
export interface ViewAxes {
  readonly c: Vec;
  readonly r: Vec;
  readonly up: Vec;
}

/** What the effects know of the frame. The camera moves inside the show, so all of it changes on every frame, not on resize. */
export interface Host {
  readonly scene: Scene;
  readonly theme: Theme;
  /** The cheap tier: flat shading, no air, no fillets. */
  readonly low: boolean;
  /** The world to clip matrix of the frame. */
  readonly M: Matrix4;
  readonly resUniform: IUniform<Vector2>;
  /** Pixels of the buffer per pixel at 1080. */
  readonly pxUniform: IUniform<number>;
  readonly css: readonly [number, number];
  readonly dpr: number;
  /** CSS pixels per pixel of the composition at 1080: `Rect.k`. */
  readonly k: number;
  /** Pixels of the canvas per world unit at the target of the camera. */
  readonly unitPx: number;
  readonly view: ViewAxes;
  readonly rect: Rect;
  toPx(point: Vec): Pixel;
}

const NO_ALPHA = 0.01;
const linear = (hex: number) => new Color(hex);

/**
 * What the metal sees. Metal has no colour of its own to show, only a room to reflect: a dark room with
 * one bright strip and the lit page below it reads as metal, a uniform grey dome reads as plastic.
 */
function makeEnvironment(renderer: WebGLRenderer, theme: Theme): Texture {
  const room = new Scene();
  const dark = theme === 'dark';
  room.add(
    new Mesh(
      new SphereGeometry(40, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        vertexShader:
          'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `varying vec3 d; void main(){ float h = d.z*.5+.5;
        vec3 c = ${dark ? 'mix(vec3(.5,.46,.4), vec3(.03,.035,.06), smoothstep(.0,.34,h))' : 'mix(vec3(.62,.6,.55), vec3(.1,.11,.14), smoothstep(.0,.5,h))'};
        gl_FragColor = vec4(c,1.); }`,
      }),
    ),
  );
  const box = (w: number, h: number, x: number, y: number, z: number, color: number, intensity: number) => {
    const mesh = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity), side: DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  box(14, 30, 22, 12, 22, 0xffe7c4, dark ? 9 : 3);
  box(40, 3, -6, 26, 16, 0xffffff, dark ? 7 : 2.5);
  box(5, 22, -26, 0, 14, 0xb9ccff, dark ? 2.2 : 0.8);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.01);
  generator.dispose();
  return target.texture;
}

interface MetalUniforms {
  readonly uD: IUniform<Vector2>;
  readonly uFar: IUniform<Color>;
  readonly uCue: IUniform<number>;
  readonly uAo: IUniform<number>;
}
interface Metal {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  readonly uniforms: MetalUniforms;
}

/**
 * Copper with two additions the standard material lacks: depth (near rods bright, far rods sinking
 * into the colour of the room, which is what makes a wire body unambiguous) and contact (a darkening
 * where a rod enters a joint, the shadow the eye expects at a node).
 */
function metal(geometry: BufferGeometry, roughness: number, far: Color, low: boolean): Metal {
  // Always in the transparent list: the rods fade while a focus is on, and flipping `transparent` at run time does not take effect without a recompile.
  // The low tier has no room to reflect, and a metal with nothing to reflect is black whatever its colour: a red mark must stay red there.
  const material = new MeshStandardMaterial({ color: 0xffffff, metalness: low ? 0.15 : 1, roughness, transparent: true });
  const uniforms: MetalUniforms = { uD: { value: new Vector2(1, 1) }, uFar: { value: far }, uCue: { value: 1 }, uAo: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vT;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = uv.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vT; uniform vec2 uD; uniform vec3 uFar; uniform float uCue, uAo;')
      .replace(
        '#include <opaque_fragment>',
        `float dpt = mix(uD.x, uD.y, vT);
        float ao = mix(1.0, 0.4 + 0.6 * smoothstep(0.0, 0.085, min(vT, 1.0 - vT)), uAo);
        outgoingLight = mix(uFar, outgoingLight, mix(1.0, 0.3 + 0.7 * dpt, uCue)) * ao;
        #include <opaque_fragment>`,
      );
  };
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/**
 * The stage of a body over a sheet: everything that turns a frame into pixels. A frame is a plain
 * object of numbers and lists; nothing here keeps animation state of its own. It holds nothing of a topic.
 */
export class SheetStage implements Host {
  readonly scene = new Scene();
  readonly M = new Matrix4();
  readonly resUniform: IUniform<Vector2> = { value: new Vector2(1920, 1080) };
  readonly pxUniform: IUniform<number> = { value: 1 };
  css: readonly [number, number] = [1920, 1080];
  dpr = 1;
  unitPx = 100;
  view: ViewAxes = { c: [0, 0, 1], r: [1, 0, 0], up: [0, 1, 0] };
  rect: Rect = { x: 0, y: 0, w: 1920, h: 1080, k: 1 };
  k = 1;
  readonly wall: Record<string, IUniform>;
  /** Flat meshes on the sheet, under the ink of the frame. */
  readonly pageFill = new Group();
  /** The faces of the bodies. */
  readonly faceGroup = new Group();
  readonly palette: Palette;

  private readonly renderer: WebGLRenderer;
  private readonly camera = new PerspectiveCamera(14, 16 / 9, 1, 400);
  private readonly lens = new PerspectiveCamera();
  private readonly sun = new DirectionalLight(0xffedd6, 3.2);
  private readonly environment: Texture | null;
  private readonly objects = new Group();
  private readonly rodGeometry = new CylinderGeometry(1, 1, 1, 24, 1, true);
  private readonly ballGeometry = new SphereGeometry(1, 32, 24);
  private readonly rodPool: Metal[] = [];
  private readonly ballPool: Metal[] = [];
  private readonly farColor: Color;
  private readonly plateGeometry = new BufferGeometry();
  private readonly ribbonGeometry = new BufferGeometry();
  private readonly ribbons: Mesh;

  constructor(
    canvas: HTMLCanvasElement,
    readonly theme: Theme,
    readonly low: boolean,
    page: readonly [number, number, number, number],
    marginX: number,
  ) {
    const C = (this.palette = PALETTES[theme]);
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.setClearColor(linear(C.back), 1);
    this.environment = low ? null : makeEnvironment(this.renderer, theme);
    this.scene.environment = this.environment;
    this.scene.environmentIntensity = 1;
    this.scene.add(this.sun, this.sun.target);
    this.scene.add(new HemisphereLight(0xc9d6ff, 0x5a4b42, low ? 1.8 : 0.2));

    this.wall = {
      uLight: { value: new Vector4(0, 0, 1, 0) },
      uNR: { value: 0 },
      uRa: { value: new Float32Array(NR * 4) },
      uRb: { value: new Float32Array(NR * 4) },
      uNB: { value: 0 },
      uB: { value: new Float32Array(NB * 4) },
      uBa: { value: new Float32Array(NB) },
      uNI: { value: 0 },
      uIa: { value: new Float32Array(NI * 4) },
      uIb: { value: new Float32Array(NI * 4) },
      uIc: { value: new Float32Array(NI * 4) },
      cPaper: { value: linear(C.paper) },
      cGrid: { value: linear(C.grid) },
      cMargin: { value: linear(C.margin) },
      cA: { value: linear(C.verm) },
      cB: { value: linear(C.teal) },
      cBack: { value: linear(C.back) },
      cAmb: { value: new Vector3(...C.ambTint) },
      cSun: { value: new Vector3(...C.sunTint) },
      uShadow: { value: 1 },
      uGridA: { value: 0.6 },
      uBox: { value: new Vector4() },
      uInkBox: { value: new Vector4() },
      uAmbient: { value: C.ambient },
      uLit: { value: 0 },
      uLampR2: { value: 1 },
      uGain: { value: C.gain },
      uDrop: { value: C.drop },
      uPool: { value: 0 },
      uPage: { value: new Vector4(...page) },
      uFront: { value: new Vector4(0, 0, 1, -1e6) },
      uPre: { value: 0 },
      cLead: { value: new Vector3() },
      uMarginX: { value: marginX },
    };
    const wall = new Mesh(
      new PlaneGeometry(400, 400),
      new ShaderMaterial({ uniforms: this.wall, vertexShader: wallVert, fragmentShader: wallFrag, toneMapped: false }),
    );
    wall.frustumCulled = false;
    this.scene.add(wall);

    this.scene.add(this.objects);
    this.farColor = linear(C.far);
    this.scene.add(this.faceGroup);

    this.plateGeometry.setAttribute('position', new BufferAttribute(new Float32Array(MAX_PLATES * 6 * 3), 3).setUsage(DynamicDrawUsage));
    this.plateGeometry.setAttribute('aCol', new BufferAttribute(new Float32Array(MAX_PLATES * 6 * 4), 4).setUsage(DynamicDrawUsage));
    const plates = new Mesh(
      this.plateGeometry,
      new ShaderMaterial({
        vertexShader: sheetVert,
        fragmentShader: sheetFrag,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
      }),
    );
    plates.frustumCulled = false;
    plates.renderOrder = 2;
    this.scene.add(plates);

    // Ribbons: every thin line in space, in constant pixels.
    const indices = new Uint16Array(MAX_RIBBONS * 6);
    for (let i = 0; i < MAX_RIBBONS; i++) indices.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    this.ribbonGeometry.setIndex(new BufferAttribute(indices, 1));
    const attribute = (name: string, size: number) =>
      this.ribbonGeometry.setAttribute(
        name,
        new BufferAttribute(new Float32Array(MAX_RIBBONS * 4 * size), size).setUsage(DynamicDrawUsage),
      );
    attribute('position', 3);
    attribute('aA', 3);
    attribute('aB', 3);
    attribute('aSide', 2);
    attribute('aColA', 4);
    attribute('aColB', 4);
    attribute('aStyle', 2);
    this.ribbons = new Mesh(
      this.ribbonGeometry,
      new ShaderMaterial({
        uniforms: { uRes: this.resUniform },
        vertexShader: ribbonVert,
        fragmentShader: ribbonFrag,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        side: DoubleSide,
      }),
    );
    this.ribbons.frustumCulled = false;
    this.ribbons.renderOrder = 3;
    this.scene.add(this.ribbons);
    this.scene.add(this.pageFill);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    const ratio = Math.min(pixelRatio, LARGEST_PIXEL_RATIO);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.resUniform.value.set(width * ratio, height * ratio);
    this.css = [width, height];
    this.dpr = ratio;
  }

  /** The one camera of the show. The frustum is fitted to the stage rectangle, not the canvas. */
  setView(view: View, rect: Rect): void {
    this.rect = rect;
    this.k = rect.k;
    this.pxUniform.value = rect.k * this.dpr;
    const [W, H] = this.css;
    const distance = view.H / Math.tan(MathUtils.degToRad(view.fov) / 2);
    const lens = this.lens;
    lens.fov = view.fov;
    lens.aspect = rect.w / rect.h;
    lens.near = Math.max(2, distance - 40);
    lens.far = distance + 40;
    const towards: Vec = [Math.sin(view.az) * Math.cos(view.el), Math.sin(view.el), Math.cos(view.az) * Math.cos(view.el)];
    const target = new Vector3(...view.t);
    lens.position.copy(target).addScaledVector(new Vector3(...towards), distance);
    lens.up.set(0, 1, 0);
    lens.lookAt(target);
    lens.updateProjectionMatrix();
    lens.updateMatrixWorld(true);
    const sx = rect.w / W;
    const sy = rect.h / H;
    const ox = ((rect.x + rect.w / 2) / W) * 2 - 1;
    const oy = 1 - ((rect.y + rect.h / 2) / H) * 2;
    const fit = new Matrix4().set(sx, 0, 0, ox, 0, sy, 0, oy, 0, 0, 1, 0, 0, 0, 0, 1);
    const camera = this.camera;
    camera.position.copy(lens.position);
    camera.quaternion.copy(lens.quaternion as Quaternion);
    camera.updateMatrixWorld(true);
    camera.projectionMatrix.copy(fit).multiply(lens.projectionMatrix);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.M.copy(camera.projectionMatrix).multiply(camera.matrixWorldInverse);

    const right = direction(cross([0, 1, 0], towards));
    this.view = { c: towards, r: right, up: cross(towards, right) };
    const a = this.toPx(view.t);
    const b = this.toPx([view.t[0] + right[0], view.t[1] + right[1], view.t[2] + right[2]]);
    this.unitPx = Math.hypot(b.x - a.x, b.y - a.y);
  }

  toPx(point: Vec): Pixel {
    const clip = new Vector3(...point).applyMatrix4(this.M);
    return { x: (clip.x * 0.5 + 0.5) * this.css[0], y: (-clip.y * 0.5 + 0.5) * this.css[1] };
  }

  /** The line of a pointer through the scene, for taking something by hand. */
  pointerRay(x: number, y: number): readonly [Vec, Vec] {
    const [W, H] = this.css;
    const nx = (x / W) * 2 - 1;
    const ny = 1 - (y / H) * 2;
    const inverse = this.M.clone().invert();
    const a = new Vector3(nx, ny, -0.5).applyMatrix4(inverse);
    const b = new Vector3(nx, ny, 0.5).applyMatrix4(inverse);
    return [
      [a.x, a.y, a.z],
      [b.x, b.y, b.z],
    ];
  }

  /** Lays what stands over the plain bodies: rods and joints in the pool of meshes. */
  layBody(rods: readonly Rod[], balls: readonly Ball[]): void {
    while (this.rodPool.length < rods.length) {
      const rod = metal(this.rodGeometry, 0.3, this.farColor, this.low);
      this.rodPool.push(rod);
      this.objects.add(rod.mesh);
    }
    while (this.ballPool.length < balls.length) {
      const ball = metal(this.ballGeometry, 0.24, this.farColor, this.low);
      this.ballPool.push(ball);
      this.objects.add(ball.mesh);
    }
    const up = new Vector3(0, 1, 0);
    const along = new Vector3();
    this.rodPool.forEach(({ mesh, uniforms }, i) => {
      const rod = rods[i];
      mesh.visible = rod !== undefined && rod.alpha > NO_ALPHA;
      if (!mesh.visible) return;
      along.set(rod.b[0] - rod.a[0], rod.b[1] - rod.a[1], rod.b[2] - rod.a[2]);
      const l = along.length();
      mesh.position.set((rod.a[0] + rod.b[0]) / 2, (rod.a[1] + rod.b[1]) / 2, (rod.a[2] + rod.b[2]) / 2);
      mesh.scale.set(rod.r, l, rod.r);
      mesh.quaternion.setFromUnitVectors(up, along.normalize());
      mesh.material.color.set(rod.color);
      uniforms.uD.value.set(rod.da ?? 1, rod.db ?? 1);
      uniforms.uCue.value = rod.cue;
      uniforms.uAo.value = rod.ao;
      mesh.material.opacity = rod.alpha;
      mesh.material.depthWrite = rod.alpha > 0.5;
    });
    this.ballPool.forEach(({ mesh, uniforms }, i) => {
      const ball = balls[i];
      mesh.visible = ball !== undefined && ball.alpha > NO_ALPHA;
      if (!mesh.visible) return;
      mesh.position.set(...ball.c);
      mesh.scale.setScalar(ball.r);
      mesh.material.color.set(ball.color);
      uniforms.uD.value.set(ball.d ?? 1, ball.d ?? 1);
      uniforms.uCue.value = ball.cue ?? 0;
      uniforms.uAo.value = 0;
      mesh.material.opacity = ball.alpha;
      mesh.material.depthWrite = ball.alpha > 0.5;
    });
  }

  /** The sheet of a frame: its light, what casts a shadow on it, its ink. */
  setWall(f: SheetFrame): void {
    const u = this.wall;
    (u.uLight.value as Vector4).set(...f.light);
    const rods = f.rods.filter((rod) => rod.shadow > NO_ALPHA).slice(0, NR);
    u.uNR.value = rods.length;
    rods.forEach((rod, i) => {
      (u.uRa.value as Float32Array).set([...rod.a, rod.sr], i * 4);
      (u.uRb.value as Float32Array).set([...rod.b, rod.group + Math.min(rod.shadow, 1) * 0.999], i * 4);
    });
    const balls = f.balls.filter((ball) => ball.shadow > NO_ALPHA).slice(0, NB);
    u.uNB.value = balls.length;
    balls.forEach((ball, i) => {
      (u.uB.value as Float32Array).set([...ball.c, ball.r], i * 4);
      (u.uBa.value as Float32Array)[i] = Math.min(ball.shadow, 1) * 0.999;
    });
    const ink = f.ink.slice(0, NI);
    u.uNI.value = ink.length;
    ink.forEach((stroke, i) => {
      const length = Math.hypot(stroke.b[0] - stroke.a[0], stroke.b[1] - stroke.a[1], stroke.b[2] - stroke.a[2]);
      (u.uIa.value as Float32Array).set([stroke.a[0], stroke.a[1], stroke.full ?? length, stroke.w], i * 4);
      (u.uIb.value as Float32Array).set([stroke.b[0], stroke.b[1], 0, stroke.dash ?? 0], i * 4);
      const color = linear(stroke.color);
      (u.uIc.value as Float32Array).set([color.r, color.g, color.b, stroke.alpha], i * 4);
    });
    // The box of the shadow on the sheet.
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    const grow = (q: Vec, margin: number) => {
      x0 = Math.min(x0, q[0] - margin);
      y0 = Math.min(y0, q[1] - margin);
      x1 = Math.max(x1, q[0] + margin);
      y1 = Math.max(y1, q[1] + margin);
    };
    for (const rod of rods) {
      const margin = 4 * rod.sr + 0.3;
      grow(f.shadowOf(rod.a), margin);
      grow(f.shadowOf(rod.b), margin);
    }
    for (const ball of balls) grow(f.shadowOf(ball.c), 4 * ball.r + 0.3);
    (u.uBox.value as Vector4).set(x0, y0, x1, y1);
    x0 = 1e9;
    y0 = 1e9;
    x1 = -1e9;
    y1 = -1e9;
    for (const stroke of ink) {
      grow(stroke.a, 0.4);
      grow(stroke.b, 0.4);
    }
    (u.uInkBox.value as Vector4).set(x0, y0, x1, y1);
    u.uLit.value = f.lit;
    u.uAmbient.value = f.ambient;
    u.uLampR2.value = f.lampR2;
  }

  setRibbons(list: readonly Ribbon[]): void {
    const attributes = this.ribbonGeometry.attributes as Record<string, BufferAttribute>;
    const n = Math.min(list.length, MAX_RIBBONS);
    const scale = this.k;
    for (let i = 0; i < n; i++) {
      const ribbon = list[i];
      const from = linear(ribbon.from[0]);
      const to = linear(ribbon.to[0]);
      for (let k = 0; k < 4; k++) {
        const vertex = i * 4 + k;
        attributes.position.setXYZ(vertex, ...ribbon.a);
        attributes.aA.setXYZ(vertex, ...ribbon.a);
        attributes.aB.setXYZ(vertex, ...ribbon.b);
        attributes.aSide.setXY(vertex, k % 2 ? 1 : -1, k < 2 ? 0 : 1);
        attributes.aColA.setXYZW(vertex, from.r, from.g, from.b, ribbon.from[1]);
        attributes.aColB.setXYZW(vertex, to.r, to.g, to.b, ribbon.to[1]);
        attributes.aStyle.setXY(vertex, ribbon.w * scale, 0);
      }
    }
    for (const attribute of Object.values(attributes)) attribute.needsUpdate = true;
    this.ribbonGeometry.setDrawRange(0, n * 6);
    this.ribbons.visible = n > 0;
  }

  setPlates(list: readonly Plate[]): void {
    const position = this.plateGeometry.attributes.position as BufferAttribute;
    const color = this.plateGeometry.attributes.aCol as BufferAttribute;
    let vertex = 0;
    for (const plate of list.slice(0, MAX_PLATES)) {
      const c = linear(plate.color);
      const faded = plate.alpha * plate.fade;
      const quad = [plate.a, plate.b, plate.bp, plate.a, plate.bp, plate.ap];
      const alphas = [plate.alpha, plate.alpha, faded, plate.alpha, faded, faded];
      quad.forEach((p, i) => {
        position.setXYZ(vertex, ...p);
        color.setXYZW(vertex, c.r, c.g, c.b, alphas[i]);
        vertex++;
      });
    }
    position.needsUpdate = color.needsUpdate = true;
    this.plateGeometry.setDrawRange(0, vertex);
  }

  /** The directional light of the metal: from the sun or the lamp, on the middle of the scene. */
  setSun(position: Vec, target: Vec, intensity: number): void {
    this.sun.position.set(...position);
    this.sun.target.position.set(...target);
    this.sun.intensity = intensity;
  }

  draw(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.scene.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      object.geometry.dispose();
      (object.material as ShaderMaterial).dispose();
    });
    this.environment?.dispose();
    this.renderer.dispose();
    // The next stage gets a canvas of its own, and a browser allows only a few live contexts.
    this.renderer.forceContextLoss();
  }
}
