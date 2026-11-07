/** The shaders of the sheet and of what lies in the air over it. */

export const NR = 72; // rods the wall can trace
export const NB = 48; // beads and joints
export const NI = 56; // ink strokes on the sheet

export const wallVert = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// The shadow is not a shadow map. Every fragment of the sheet asks, in closed form, whether the ray
// from it towards the light passes through a rod or a bead: the same equation the frame claims, so
// the outline is the projection itself at any resolution and from any camera. Coverage is taken from
// the screen derivative of the signed distance, which gives one pixel of antialiasing and no more.
//
// The sheet is a bounded object: uPage is its rectangle and everything past it is what the sheet lies on.
// The whole sheet is lit, there is no patch of light to slide about: when the sun moves, the only thing
// that changes on the sheet is the shadow.
export const wallFrag = /* glsl */ `
#define NR ${NR}
#define NB ${NB}
#define NI ${NI}
varying vec3 vW;
uniform vec4 uLight;      // xyz: direction to the sun (w = 0) or the lamp position (w = 1)
uniform int uNR; uniform vec4 uRa[NR]; uniform vec4 uRb[NR];  // ends; w: radius, group + alpha
uniform int uNB; uniform vec4 uB[NB]; uniform float uBa[NB];  // centre and radius, group + alpha
uniform int uNI; uniform vec4 uIa[NI]; uniform vec4 uIb[NI]; uniform vec4 uIc[NI];
uniform vec3 cPaper, cGrid, cMargin, cA, cB, cAmb, cSun, cBack;
uniform float uShadow, uGridA, uAmbient, uLit, uLampR2, uGain, uDrop, uMarginX, uPool;
uniform vec4 uBox, uInkBox, uPage;
uniform vec4 uFront;      // the light front: xyz the unit direction to the sun, w the plane. Lit where dot(p, xyz) >= w
uniform float uPre;       // the level of the sheet before the light has come to it
uniform vec3 cLead;       // the glow along the line where the front meets the sheet

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float covOf(float sd) {
  // Capped: at the edge of a box test a pixel quad straddles the branch and its derivative is junk.
  float w = min(max(fwidth(sd), 1e-5) * 0.7, 0.05);
  return 1.0 - smoothstep(-w, w, sd);
}
float gridLine(float x, float cell, float halfW) {
  float d = abs(fract(x / cell + 0.5) - 0.5) * cell;
  float fw = max(fwidth(x), 1e-5);
  return (1.0 - smoothstep(halfW - fw * 0.7, halfW + fw * 0.7, d)) * min(1.0, 2.0 * halfW / fw + 0.25);
}
void main() {
  vec3 p = vW;
  bool lamp = uLight.w > 0.5;
  vec3 L = lamp ? normalize(uLight.xyz - p) : uLight.xyz;
  float lampDist = lamp ? length(uLight.xyz - p) : 1e6;
  vec3 toL = uLight.xyz - p;
  // A lamp falls off with distance, the sun does not.
  float direct = uLit * (lamp ? min(1.0, uLampR2 / dot(toL, toL)) : 1.0);
  // One factor in the one formula of the light, so the shadow needs no staging of its own: it is a hole
  // in the direct light, and where the direct light has not come yet there is nothing for it to be a hole in.
  float fsd = dot(p, uFront.xyz) - uFront.w;
  float arrived = clamp(fsd / max(fwidth(fsd), 1e-5) + 0.5, 0.0, 1.0);
  direct *= arrived;

  // Albedo of the page: paper, squares, the red margin of a school notebook.
  vec3 alb = cPaper * uGain * (0.985 + 0.03 * vnoise(p.xy * 90.0));
  float g = max(gridLine(p.x, 0.4, 0.0062), gridLine(p.y, 0.4, 0.0062));
  alb = mix(alb, cGrid, g * uGridA);
  float mg = 1.0 - smoothstep(0.012 - fwidth(p.x) * 0.7, 0.012 + fwidth(p.x) * 0.7, abs(p.x - uMarginX));
  alb = mix(alb, cMargin, mg * uGridA);

  // Rods: the distance from the ray to the segment, by groups (plain, accent A, accent B).
  // Only inside the box of the shadow, computed on the processor with a margin: most of the frame
  // has no shadow to look for, and this one test is what makes the trace affordable on weak cards.
  float s0 = 0.0, sA = 0.0, sB = 0.0;
  bool inBox = p.x > uBox.x && p.y > uBox.y && p.x < uBox.z && p.y < uBox.w;
  if (inBox) {
  for (int i = 0; i < NR; i++) {
    if (i >= uNR) break;
    vec3 a = uRa[i].xyz, u = uRb[i].xyz - a, w0 = a - p;
    float r = uRa[i].w;
    float AA = dot(u, u), Bv = dot(u, L), D = dot(u, w0), Ev = dot(L, w0);
    float den = AA - Bv * Bv;
    float s = den > 1e-7 ? clamp((Bv * Ev - D) / den, 0.0, 1.0) : 0.0;
    vec3 q = w0 + s * u;
    float t = clamp(dot(L, q), 0.0, lampDist);
    float c = covOf(length(q - t * L) - r);
    float tag = uRb[i].w; float grp = floor(tag); float al = tag - grp;
    al = al > 0.0 ? al : 1.0;
    float v = c * al;
    if (grp < 0.5) s0 = max(s0, v); else if (grp < 1.5) sA = max(sA, v); else sB = max(sB, v);
  }
  for (int i = 0; i < NB; i++) {
    if (i >= uNB) break;
    vec3 q = uB[i].xyz - p;
    float t = clamp(dot(L, q), 0.0, lampDist);
    float c = covOf(length(q - t * L) - uB[i].w);
    float tag = uBa[i]; float grp = floor(tag); float al = tag - grp;
    al = al > 0.0 ? al : 1.0;
    float v = c * al;
    if (grp < 0.5) s0 = max(s0, v); else if (grp < 1.5) sA = max(sA, v); else sB = max(sB, v);
  }
  }
  float sh = s0 * uShadow;
  float amb = mix(max(uPre, uAmbient), uAmbient, arrived);
  sA *= arrived; sB *= arrived;
  vec3 room = cAmb * amb;
  vec3 lit = room + cSun * (1.0 - amb) * direct;
  vec3 col = alb * (room + cSun * (1.0 - amb) * direct * (1.0 - sh));
  // Coloured shadows are the frame's own marks: they read as the colour of the object that casts them.
  col = mix(col, cA * max(lit, vec3(0.5)), sA * uShadow);
  col = mix(col, cB * max(lit, vec3(0.5)), sB * uShadow);

  // Ink: strokes on the sheet, in sheet coordinates.
  if (p.x > uInkBox.x && p.y > uInkBox.y && p.x < uInkBox.z && p.y < uInkBox.w)
  for (int i = 0; i < NI; i++) {
    if (i >= uNI) break;
    vec2 a = uIa[i].xy, b = uIb[i].xy, ab = b - a;
    float len2 = dot(ab, ab);
    float h = len2 > 1e-9 ? clamp(dot(p.xy - a, ab) / len2, 0.0, 1.0) : 0.0;
    float d = length(p.xy - a - h * ab);
    float c = covOf(d - uIa[i].w);
    float dash = uIb[i].w;
    if (dash > 0.0) {
      // A whole number of periods over the full stroke, so a dashed edge starts and ends on a dash. The
      // period is set by the full length (uIa.z), so a dashed stroke that is still growing does not crawl.
      float full = uIa[i].z, len = sqrt(len2);
      float n = max(1.0, floor((full - dash * 0.55) / dash + 0.5));
      float period = full / (n + 0.55);
      float ph = fract(h * len / period);
      c *= covOf((abs(ph - 0.275) - 0.275) * period);
    }
    col = mix(col, uIc[i].rgb * max(lit, vec3(0.42)), c * uIc[i].a);
  }

  // The line of arrival on the sheet. It only ever sits on the moving edge of the light, so it claims nothing.
  // Multiplied by what is not shadow: the glow must not soften the edge of the shadow it runs along.
  col += cLead * exp(-max(fsd, 0.0) * 5.0) * arrived * (1.0 - sh) * (1.0 - max(sA, sB));

  // Past the edge of the sheet: what it lies on, with a soft contact shadow where the theme has one.
  float sd = max(max(uPage.x - p.x, p.x - uPage.z), max(uPage.y - p.y, p.y - uPage.w));
  float drop = uDrop * exp(-max(sd, 0.0) / 0.42);
  vec3 back = cBack * (1.0 - drop);
  // The plain light of a room on a sheet in the dark: even and white, from no side. It belongs to the frames without a sun and must
  // not promise one. A little falloff on the paper, and a round pool around it: measured from the sheet's edge it had creases, seen as seams.
  vec2 e = (p.xy - 0.5 * (uPage.xy + uPage.zw)) / (0.5 * (uPage.zw - uPage.xy));
  float r2 = dot(e, e);
  col *= 1.0 - uPool * 0.1 * smoothstep(0.25, 1.6, r2);
  back += cPaper * uPool * 0.016 * exp(-r2 * 0.42);
  col = mix(back, col, covOf(sd));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  // A dark gradient on a projector bands first: a level of triangular noise removes the steps, half a level of flat noise left seams.
  gl_FragColor.rgb += (hash(gl_FragCoord.xy + 7.0) + hash(gl_FragCoord.yx + 19.0) - 1.0) / 255.0;
}`;

export const ribbonVert = /* glsl */ `
attribute vec3 aA; attribute vec3 aB; attribute vec2 aSide; attribute vec4 aColA; attribute vec4 aColB; attribute vec2 aStyle;
uniform vec2 uRes;
varying vec4 vC; varying float vV; varying float vW;
void main() {
  vec4 ca = projectionMatrix * viewMatrix * vec4(aA, 1.0);
  vec4 cb = projectionMatrix * viewMatrix * vec4(aB, 1.0);
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
  vec2 dir = sb - sa; float l = max(length(dir), 1e-4); dir /= l;
  vec2 n = vec2(-dir.y, dir.x);
  float t = aSide.y;
  vec4 c = mix(ca, cb, t);
  float w = aStyle.x + 1.2;
  c.xy += n * aSide.x * w * 2.0 / uRes * c.w;
  gl_Position = c;
  vC = mix(aColA, aColB, t); vV = aSide.x * w; vW = aStyle.x;
}`;
export const ribbonFrag = /* glsl */ `
varying vec4 vC; varying float vV; varying float vW;
void main() {
  float a = 1.0 - smoothstep(vW - 0.7, vW + 0.7, abs(vV));
  gl_FragColor = vec4(vC.rgb, vC.a * a);
  #include <colorspace_fragment>
}`;

export const sheetVert = /* glsl */ `
attribute vec4 aCol; varying vec4 vC;
void main() { vC = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const sheetFrag = /* glsl */ `
varying vec4 vC;
void main() { gl_FragColor = vC;
  #include <colorspace_fragment>
}`;

