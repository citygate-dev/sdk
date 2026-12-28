// Citygate default gate visual.
//
// A self-contained ES module with zero imports: pass your own THREE namespace in.
//
//   import { createRing } from './citygate-ring.js';
//   const gate = createRing(THREE, { size: 4, preset: 'ring' });
//   scene.add(gate.group);
//   // every frame:
//   gate.update(seconds, near, leaving);
//
// createRing(THREE, options) -> { group, update(time, near = 0, leaving = 0), setStyle(style), dispose() }
//
// options / style (unknown fields are ignored):
//   size     outer diameter in meters, clamped to 1.5..12 (default 4)
//   ring     ring body color            (default '#8A93A6')
//   horizon  event horizon color        (default '#4FB4FF')
//   glow     chevron light color        (default '#FF9A3C')
//   glyphs   draw the inner glyph band  (default true; needs `document`)
//   preset   'ring' | 'arch' | 'plain'  (default 'ring')
//   label    optional short text shown above the gate (needs `document`)
//   light    add a soft PointLight inside the gate (default false)
//   still    true: no rippling, turning, surge or flash. The lamps still show how near the traveler is.
//            false: always animated. Left out, the gate follows the visitor's prefers-reduced-motion setting,
//            also when it changes while the page is open.
//
// group: origin on the ground under the gate centre, gate in the local XY plane,
// travelers cross along Z. group.userData.citygate describes the aperture.
// update(): time in seconds, near 0..1 (traveler proximity), leaving 0..1 (traveler
// stepping through). Allocation free.
// setStyle(): partial style; colors update in place, size/preset/glyphs/label/light rebuild.
// dispose(): frees every geometry, material and texture this gate created and empties
// the group (it does not remove the group from its parent).

const DEFAULTS = Object.freeze({
  size: 4,
  ring: '#8A93A6',
  horizon: '#4FB4FF',
  glow: '#FF9A3C',
  glyphs: true,
  preset: 'ring',
  label: '',
  light: false,
  still: null,
});

// Live: .matches changes with the system setting.
const reducedMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const PRESETS = ['ring', 'arch', 'plain'];
const CHEVRONS = 9;
const DEG = Math.PI / 180;

function isColorValue(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && v <= 0xffffff;
  if (typeof v === 'string') return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
  return !!(v && v.isColor);
}

function normalizeStyle(input, base) {
  const s = Object.assign({}, base);
  if (!input || typeof input !== 'object') return s;
  if (typeof input.size === 'number' && Number.isFinite(input.size)) {
    s.size = Math.min(12, Math.max(1.5, input.size));
  }
  if (isColorValue(input.ring)) s.ring = typeof input.ring === 'string' ? input.ring.trim() : input.ring;
  if (isColorValue(input.horizon)) s.horizon = typeof input.horizon === 'string' ? input.horizon.trim() : input.horizon;
  if (isColorValue(input.glow)) s.glow = typeof input.glow === 'string' ? input.glow.trim() : input.glow;
  if (typeof input.glyphs === 'boolean') s.glyphs = input.glyphs;
  if (PRESETS.indexOf(input.preset) !== -1) s.preset = input.preset;
  if ('label' in input) s.label = input.label == null ? '' : String(input.label).slice(0, 40);
  if (typeof input.light === 'boolean') s.light = input.light;
  if (typeof input.still === 'boolean' || input.still === null) s.still = input.still;
  return s;
}

function hasDocument() {
  return typeof document !== 'undefined' && typeof document.createElement === 'function';
}

function clamp01(v) {
  return v > 0 ? (v < 1 ? v : 1) : 0; // also maps NaN to 0
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- glyph band art

const GLYPH_W = 2048;
const GLYPH_H = 128;
const GLYPH_CELLS = 12; // one canvas covers a third of the full ring (texture repeats 3x)

// Draws a strip of invented geometric glyphs. `ink` draws the marks; `paper` fills the background.
function drawGlyphStrip(ctx, paper, ink, engraved) {
  const W = GLYPH_W;
  const H = GLYPH_H;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  if (engraved) {
    // faint brushed texture so the band does not look flat
    const rnd = mulberry32(77);
    ctx.globalAlpha = 0.08;
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rnd() < 0.5 ? '#000' : '#fff';
      ctx.fillRect(rnd() * W, rnd() * H, 20 + rnd() * 120, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // rim lines
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 7); ctx.lineTo(W, 7);
  ctx.moveTo(0, H - 7); ctx.lineTo(W, H - 7);
  ctx.stroke();

  const cell = W / GLYPH_CELLS;
  const rnd = mulberry32(0x9a7e);
  const s = H * 0.3; // glyph half size
  ctx.lineWidth = H * 0.06;
  for (let i = 0; i < GLYPH_CELLS; i++) {
    const cx = (i + 0.5) * cell;
    const cy = H * 0.5;

    // separators: a small diamond at the cell boundary
    const bx = i * cell;
    ctx.beginPath();
    ctx.moveTo(bx, cy - 9); ctx.lineTo(bx + 6, cy); ctx.lineTo(bx, cy + 9); ctx.lineTo(bx - 6, cy);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx, 14); ctx.lineTo(bx, 30);
    ctx.moveTo(bx, H - 14); ctx.lineTo(bx, H - 30);
    ctx.stroke();

    // frame
    const frame = Math.floor(rnd() * 4);
    ctx.beginPath();
    if (frame === 1) {
      ctx.arc(cx, cy, s, 0, Math.PI * 2);
    } else if (frame === 2) {
      const up = rnd() < 0.5 ? 1 : -1;
      ctx.moveTo(cx, cy - up * s);
      ctx.lineTo(cx + s * 0.95, cy + up * s * 0.75);
      ctx.lineTo(cx - s * 0.95, cy + up * s * 0.75);
      ctx.closePath();
    } else if (frame === 3) {
      ctx.arc(cx, cy, s, Math.PI * (0.15 + rnd() * 0.3), Math.PI * (1.25 + rnd() * 0.5));
    }
    ctx.stroke();

    // inner marks
    const marks = 2 + Math.floor(rnd() * 2);
    for (let m = 0; m < marks; m++) {
      const kind = Math.floor(rnd() * 5);
      const ox = (rnd() - 0.5) * s * 0.9;
      const oy = (rnd() - 0.5) * s * 0.9;
      ctx.beginPath();
      if (kind === 0) {
        ctx.arc(cx + ox, cy + oy, s * (0.12 + rnd() * 0.1), 0, Math.PI * 2);
        ctx.fill();
        continue;
      } else if (kind === 1) {
        const a = Math.floor(rnd() * 4) * Math.PI * 0.25;
        const l = s * (0.5 + rnd() * 0.5);
        ctx.moveTo(cx + ox - Math.cos(a) * l, cy + oy - Math.sin(a) * l);
        ctx.lineTo(cx + ox + Math.cos(a) * l, cy + oy + Math.sin(a) * l);
      } else if (kind === 2) {
        const a0 = rnd() * Math.PI * 2;
        ctx.arc(cx, cy, s * (0.35 + rnd() * 0.3), a0, a0 + Math.PI * (0.5 + rnd() * 0.7));
      } else if (kind === 3) {
        const t = s * 0.3;
        ctx.moveTo(cx + ox, cy + oy - t);
        ctx.lineTo(cx + ox + t, cy + oy + t * 0.8);
        ctx.lineTo(cx + ox - t, cy + oy + t * 0.8);
        ctx.closePath();
      } else {
        const l = s * 0.45;
        ctx.moveTo(cx - l, cy + oy - 6); ctx.lineTo(cx + l, cy + oy - 6);
        ctx.moveTo(cx - l * 0.7, cy + oy + 8); ctx.lineTo(cx + l * 0.7, cy + oy + 8);
      }
      ctx.stroke();
    }
  }
}

function makeCanvasTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  else if (THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
  return tex;
}

// RingGeometry ships planar UVs; give it polar ones (u around, v outward).
function polarRingUVs(geo, thetaSegments, phiSegments) {
  const uv = geo.attributes.uv;
  for (let j = 0; j <= phiSegments; j++) {
    for (let i = 0; i <= thetaSegments; i++) {
      uv.setXY(j * (thetaSegments + 1) + i, i / thetaSegments, j / phiSegments);
    }
  }
  uv.needsUpdate = true;
}

// ---------------------------------------------------------------- event horizon shader

const EDGE_GLSL = /* glsl */ `
uniform float uShape;
uniform float uBottom;
// distance to the aperture edge in aperture radii: 0 on the rim, 1 at the centre of a disc
float edgeDist(vec2 q) {
  float c = 1.0 - length(q);
  if (uShape < 0.5 || q.y >= 0.0) return c;
  return min(1.0 - abs(q.x), q.y - uBottom);
}
`;

const HORIZON_VERT = /* glsl */ `
uniform float uTime;
uniform float uNear;
uniform float uLeaving;
uniform float uSurge;
uniform float uRadius;
varying vec2 vQ;
varying vec3 vViewDir;
varying vec3 vNormalV;
${EDGE_GLSL}
#include <fog_pars_vertex>

void main() {
  vec2 q = position.xy / uRadius;
  float e = clamp(edgeDist(q), 0.0, 1.0);
  float r = length(q);
  float body = smoothstep(0.0, 0.6, e);
  float agit = 0.3 + 0.8 * uNear + 1.2 * uLeaving;
  float wave = sin(r * 15.0 - uTime * (1.8 + 2.6 * uNear)) * 0.6
             + sin(q.x * 6.0 + uTime * 1.3) * sin(q.y * 5.0 - uTime * 1.7) * 0.4;
  vec3 p = position;
  p.z += (uSurge * 0.34 * body + wave * 0.02 * agit * body) * uRadius;
  vQ = q;
  vec3 n = normalize(vec3(q * uSurge * 0.7 * (1.0 - body * 0.5), 1.0));
  vNormalV = normalize(normalMatrix * n);
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vViewDir = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

function horizonFrag(THREE) {
  const colorChunk = THREE.ShaderChunk && THREE.ShaderChunk.colorspace_fragment
    ? '#include <colorspace_fragment>'
    : '#include <encodings_fragment>';
  return /* glsl */ `
uniform vec3 uColor;
uniform sampler2D uPreview;
uniform float uPicture;
uniform float uTime;
uniform float uNear;
uniform float uLeaving;
uniform float uSeed;
varying vec2 vQ;
varying vec3 vViewDir;
varying vec3 vNormalV;
${EDGE_GLSL}
#include <fog_pars_fragment>

float hash12(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 3; k++) {
    v += a * vnoise(p);
    p = p * 2.07 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v / 0.875;
}

void main() {
  float e = edgeDist(vQ);
  if (e < 0.0) discard;
  float r = length(vQ);
  float t = uTime;
  float agit = 0.35 + 0.9 * uNear + 1.2 * uLeaving;

  vec2 w = vQ * 2.8 + uSeed;
  vec2 warp = vec2(fbm(w + vec2(0.0, t * 0.23)), fbm(w + vec2(5.2, -t * 0.19)));
  float n = fbm(w + warp * (1.4 + 0.6 * agit) + vec2(t * 0.05, -t * 0.04));

  // concentric ripples, bent by the noise field
  float rip = 0.5 + 0.5 * sin(r * (20.0 + 6.0 * uNear) - t * (1.4 + 3.0 * uNear) + n * 5.5);
  float caustic = pow(rip, 6.0);
  // bright liquid veins where the warped noise crosses its midpoint
  float ridge = 1.0 - abs(2.0 * n - 1.0);
  float veins = pow(ridge, 7.0);

  vec3 deep = uColor * 0.1;
  vec3 col = mix(deep, uColor * 0.5, smoothstep(0.15, 0.95, n));
  col += uColor * caustic * (0.16 + 0.28 * agit) * (0.4 + 0.6 * ridge);
  col += mix(uColor, vec3(1.0), 0.45) * veins * (0.45 + 0.55 * uNear);

  // bright meniscus along the edge and a view-angle sheen
  float rim = 1.0 - smoothstep(0.0, 0.09, e);
  col += mix(uColor, vec3(1.0), 0.3) * rim * (0.45 + 0.45 * uNear);
  vec3 V = normalize(vViewDir);
  vec3 N = normalize(vNormalV);
  float fres = pow(1.0 - abs(dot(N, V)), 2.0);
  col += uColor * fres * 0.3;

  col *= 0.62 + 0.45 * uNear;

  if (uPicture > 0.5) {
    vec2 uv = vec2(0.5) + vQ * vec2(0.28125, 0.5);
    vec3 view = texture2D(uPreview, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
    col = mix(col, view, (0.70 + 0.23 * uNear) * smoothstep(0.02, 0.24, e));
  }

  // traveler crossing: wash toward white, strongest in the middle
  float flare = smoothstep(0.0, 1.0, uLeaving);
  vec3 white = vec3(0.9, 0.95, 1.0) + uColor * 0.12;
  col = mix(col, white, flare * (0.45 + 0.35 * (1.0 - clamp(r, 0.0, 1.0))));

  float alpha = 0.7 + 0.2 * n + 0.1 * uNear + rim * 0.3 + flare * 0.25;
  alpha = clamp(alpha, 0.0, 1.0) * smoothstep(0.0, 0.012, e);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  ${colorChunk}
  #include <fog_fragment>
}
`;
}

// ---------------------------------------------------------------- factory

export function createRing(THREE, options = {}) {
  if (!THREE || typeof THREE.Group !== 'function') {
    throw new Error('createRing: pass the THREE namespace as the first argument');
  }

  const group = new THREE.Group();
  group.name = 'citygate-ring';

  let style = normalizeStyle(options, DEFAULTS);
  let disposed = false;
  const seed = Math.random() * 40; // decorrelates the horizon pattern between gates

  // resources owned by the current build
  let content = null;
  let geometries = [];
  let materials = [];
  let textures = [];

  // animated parts of the current build
  let bodyMats = [];   // ring body
  let darkMats = [];   // housings, feet, plinth
  let lampMats = [];
  let lampMeshes = [];
  let lampBaseY = 0;
  let lampTravel = 0;
  let bandMats = [];
  let bandTextures = [];
  let hoopMat = null;
  let horizonMat = null;
  let light = null;
  let lightScale = 1;

  // last update() inputs, re-applied after a rebuild
  let lastTime = 0;
  let lastNear = 0;
  let lastLeaving = 0;
  let haveTime = false;

  // surge spring (horizon bulge toward +Z)
  let surgeX = 0;
  let surgeV = 0;

  // scratch colors (no per-frame allocation)
  const cRing = new THREE.Color();
  const cHorizon = new THREE.Color();
  const cGlow = new THREE.Color();
  const cTmp = new THREE.Color();

  function geo(g) { geometries.push(g); return g; }
  function mat(m) { materials.push(m); return m; }
  function tex(t) { textures.push(t); return t; }

  function mesh(geometry, material, solid) {
    const m = new THREE.Mesh(geometry, material);
    if (solid) { m.castShadow = true; m.receiveShadow = true; }
    return m;
  }

  function standard(params) {
    return mat(new THREE.MeshStandardMaterial(params));
  }

  function annulusShape(ro, ri, arch, legBottom) {
    const shape = new THREE.Shape();
    if (!arch) {
      shape.absarc(0, 0, ro, 0, Math.PI * 2, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, ri, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      return shape;
    }
    shape.moveTo(-ro, legBottom);
    shape.lineTo(-ro, 0);
    shape.absarc(0, 0, ro, Math.PI, 0, true);
    shape.lineTo(ro, legBottom);
    shape.lineTo(ri, legBottom);
    shape.lineTo(ri, 0);
    shape.absarc(0, 0, ri, 0, Math.PI, false);
    shape.lineTo(-ri, legBottom);
    shape.lineTo(-ro, legBottom);
    return shape;
  }

  function buildGlyphTextures(repeat) {
    const paper = document.createElement('canvas');
    paper.width = GLYPH_W; paper.height = GLYPH_H;
    const mask = document.createElement('canvas');
    mask.width = GLYPH_W; mask.height = GLYPH_H;
    const pc = paper.getContext('2d');
    const mc = mask.getContext('2d');
    if (!pc || !mc) return null;
    drawGlyphStrip(pc, '#d6d9de', '#2e3238', true);
    drawGlyphStrip(mc, '#000000', '#ffffff', false);
    const map = tex(makeCanvasTexture(THREE, paper));
    const emissiveMap = tex(makeCanvasTexture(THREE, mask));
    for (const t of [map, emissiveMap]) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.repeat.set(repeat, 1);
      t.anisotropy = 4;
    }
    bandTextures.push(map, emissiveMap);
    return { map, emissiveMap };
  }

  function buildLabel(R, topY) {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(8, 12, 20, 0.62)';
    const rr = 34;
    ctx.beginPath();
    ctx.moveTo(rr, 8); ctx.lineTo(1024 - rr, 8); ctx.arcTo(1016, 8, 1016, 80, rr);
    ctx.lineTo(1016, 152 - rr); ctx.arcTo(1016, 152, 1016 - rr, 152, rr);
    ctx.lineTo(rr, 152); ctx.arcTo(8, 152, 8, 152 - rr, rr);
    ctx.lineTo(8, rr); ctx.arcTo(8, 8, rr, 8, rr);
    ctx.fill();
    ctx.fillStyle = '#f2f6ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let px = 82;
    ctx.font = `600 ${px}px system-ui, "Segoe UI", sans-serif`;
    while (px > 30 && ctx.measureText(style.label).width > 940) {
      px -= 4;
      ctx.font = `600 ${px}px system-ui, "Segoe UI", sans-serif`;
    }
    ctx.fillText(style.label, 512, 84);
    const t = tex(makeCanvasTexture(THREE, canvas));
    t.anisotropy = 4;
    const m = mat(new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
    const g = geo(new THREE.PlaneGeometry(R * 1.3, R * 0.2));
    const front = new THREE.Mesh(g, m);
    front.position.set(0, topY + R * 0.2, 0.01 * R);
    const back = new THREE.Mesh(g, m);
    back.position.set(0, topY + R * 0.2, -0.01 * R);
    back.rotation.y = Math.PI;
    content.add(front, back);
  }

  function build() {
    const R = style.size / 2;
    const preset = style.preset;
    content = new THREE.Group();
    content.name = 'citygate-ring-' + preset;
    group.add(content);

    const docOK = hasDocument();
    const D = 0.17 * R;    // body thickness along Z
    const bt = 0.02 * R;   // bevel thickness
    const bs = 0.015 * R;  // bevel size
    const Ro = 0.86 * R;   // body outer radius
    const Ri = 0.66 * R;   // body inner radius
    const faceZ = D / 2 + bt;

    let cy;             // gate centre height
    let horizonGeo;
    let apertureR;
    let apertureBottom; // relative to centre
    let topY;

    const bodyMat = standard({ metalness: 0.55, roughness: 0.45 });
    bodyMats.push(bodyMat);
    const darkMat = standard({ metalness: 0.45, roughness: 0.55 });
    darkMats.push(darkMat);

    if (preset === 'plain') {
      const tube = 0.035 * R;
      const hoopR = R - tube;
      cy = R;
      hoopMat = standard({ metalness: 0.5, roughness: 0.35, emissiveIntensity: 0.5 });
      const hoop = mesh(geo(new THREE.TorusGeometry(hoopR, tube, 16, 160)), hoopMat, true);
      hoop.position.y = cy;
      content.add(hoop);
      const pad = mesh(geo(new THREE.CylinderGeometry(0.16 * R, 0.21 * R, 0.05 * R, 40)), darkMat, true);
      pad.position.y = 0.025 * R;
      content.add(pad);
      apertureR = hoopR - tube * 0.3;
      apertureBottom = -apertureR;
      horizonGeo = geo(new THREE.RingGeometry(0, apertureR, 96, 20));
      topY = cy + R;
    } else {
      const arch = preset === 'arch';
      cy = arch ? 0.52 * R : 0.94 * R;
      const legBottom = -cy;

      // body: extruded annulus (flat faces, bevelled edges)
      const shape = annulusShape(Ro - bs, Ri + bs, arch, legBottom);
      const bodyGeo = geo(new THREE.ExtrudeGeometry(shape, {
        depth: D,
        bevelEnabled: true,
        bevelThickness: bt,
        bevelSize: bs,
        bevelSegments: 2,
        curveSegments: arch ? 64 : 112,
      }));
      bodyGeo.translate(0, 0, -D / 2);
      const body = mesh(bodyGeo, bodyMat, true);
      body.position.y = cy;
      content.add(body);

      if (arch) {
        const footGeo = geo(new THREE.BoxGeometry((Ro - Ri) * 1.8, 0.08 * R, D * 2.6));
        for (const sx of [-1, 1]) {
          const foot = mesh(footGeo, darkMat, true);
          foot.position.set(sx * (Ro + Ri) / 2, 0.04 * R, 0);
          content.add(foot);
        }
        apertureR = Ri + 0.01 * R;
        apertureBottom = legBottom + 0.01 * R;
        const h = apertureR - apertureBottom;
        horizonGeo = geo(new THREE.PlaneGeometry(apertureR * 2, h, 48, 48));
        horizonGeo.translate(0, apertureBottom + h / 2, 0);
      } else {
        const plinth = mesh(geo(new THREE.BoxGeometry(0.48 * R, 0.1 * R, D * 3.2)), darkMat, true);
        plinth.position.y = 0.05 * R;
        const step = mesh(geo(new THREE.BoxGeometry(0.66 * R, 0.04 * R, D * 4.6)), darkMat, true);
        step.position.y = 0.02 * R;
        content.add(plinth, step);
        apertureR = Ri + 0.01 * R;
        apertureBottom = -apertureR;
        horizonGeo = geo(new THREE.RingGeometry(0, apertureR, 96, 24));
      }
      topY = cy + R;

      // glyph band on both faces
      if (style.glyphs && docOK) {
        const thetaSeg = arch ? 64 : 128;
        const textures2 = buildGlyphTextures(arch ? 1.5 : 3);
        if (textures2) {
          const bandGeo = geo(new THREE.RingGeometry(Ri + bs, Ri + bs + 0.1 * R, thetaSeg, 1, 0, arch ? Math.PI : Math.PI * 2));
          polarRingUVs(bandGeo, thetaSeg, 1);
          const bandMat = standard({
            metalness: 0.55,
            roughness: 0.5,
            map: textures2.map,
            emissiveMap: textures2.emissiveMap,
            emissiveIntensity: 0.12,
          });
          bandMats.push(bandMat);
          const front = mesh(bandGeo, bandMat, false);
          front.position.set(0, cy, faceZ + 0.003 * R);
          const back = mesh(bandGeo, bandMat, false);
          back.position.set(0, cy, -faceZ - 0.003 * R);
          back.rotation.y = Math.PI;
          front.receiveShadow = back.receiveShadow = true;
          content.add(front, back);
        }
      }

      // chevrons: housing + V lamp, index order fills bottom-up in pairs, top last
      let angles;
      if (arch) {
        angles = [-10, 190, 15, 165, 40, 140, 65, 115, 90];
      } else {
        angles = [250, 290, 210, 330, 170, 10, 130, 50, 90];
      }
      const hs = new THREE.Shape();
      hs.moveTo(-0.07 * R, -0.03 * R);
      hs.lineTo(0.07 * R, -0.03 * R);
      hs.lineTo(0.115 * R, 0.115 * R);
      hs.lineTo(-0.115 * R, 0.115 * R);
      hs.lineTo(-0.07 * R, -0.03 * R);
      const hDepth = D + 2 * bt + 0.02 * R;
      const housingGeo = geo(new THREE.ExtrudeGeometry(hs, {
        depth: hDepth, bevelEnabled: true, bevelThickness: 0.008 * R, bevelSize: 0.006 * R, bevelSegments: 1,
      }));
      housingGeo.translate(0, 0, -hDepth / 2);

      const w = 0.1 * R;
      const h = 0.13 * R;
      const th = 0.034 * R;
      const vs = new THREE.Shape();
      vs.moveTo(0, 0);
      vs.lineTo(w, h);
      vs.lineTo(w - th * 1.25, h);
      vs.lineTo(0, th * 1.5);
      vs.lineTo(-(w - th * 1.25), h);
      vs.lineTo(-w, h);
      vs.lineTo(0, 0);
      const lDepth = hDepth + 0.025 * R;
      const lampGeo = geo(new THREE.ExtrudeGeometry(vs, {
        depth: lDepth, bevelEnabled: true, bevelThickness: 0.005 * R, bevelSize: 0.004 * R, bevelSegments: 1,
      }));
      lampGeo.translate(0, 0, -lDepth / 2);

      const rc = Ro;
      lampBaseY = -0.005 * R;
      lampTravel = 0.02 * R;
      for (let i = 0; i < CHEVRONS; i++) {
        const a = angles[i] * DEG;
        const holder = new THREE.Group();
        holder.position.set(Math.cos(a) * rc, cy + Math.sin(a) * rc, 0);
        holder.rotation.z = a - Math.PI / 2;
        const housing = mesh(housingGeo, darkMat, true);
        const lm = standard({ metalness: 0.15, roughness: 0.3, emissiveIntensity: 0.05 });
        const lamp = mesh(lampGeo, lm, true);
        lamp.position.y = lampBaseY;
        holder.add(housing, lamp);
        content.add(holder);
        lampMats.push(lm);
        lampMeshes.push(lamp);
      }
    }

    // event horizon
    horizonMat = mat(new THREE.ShaderMaterial({
      uniforms: Object.assign(
        THREE.UniformsUtils && THREE.UniformsLib ? THREE.UniformsUtils.clone(THREE.UniformsLib.fog) : {},
        {
          uTime: { value: 0 },
          uNear: { value: 0 },
          uLeaving: { value: 0 },
          uSurge: { value: 0 },
          uColor: { value: new THREE.Color() },
          uPreview: { value: null },
          uPicture: { value: 0 },
          uSeed: { value: seed },
          uRadius: { value: apertureR },
          uShape: { value: preset === 'arch' ? 1 : 0 },
          uBottom: { value: apertureBottom / apertureR },
        },
      ),
      vertexShader: HORIZON_VERT,
      fragmentShader: horizonFrag(THREE),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    }));
    const horizon = new THREE.Mesh(horizonGeo, horizonMat);
    horizon.name = 'citygate-horizon';
    horizon.position.y = cy;
    horizon.renderOrder = 1;
    content.add(horizon);

    if (style.light) {
      light = new THREE.PointLight(0xffffff, 0, R * 5, 2);
      light.position.set(0, cy, 0);
      lightScale = R * R;
      content.add(light);
    }

    if (style.label && docOK) buildLabel(R, topY);

    group.userData.citygate = {
      preset,
      size: style.size,
      center: { x: 0, y: cy, z: 0 },
      apertureRadius: apertureR,
      apertureBottomY: cy + apertureBottom,
      height: topY,
    };
  }

  function teardown() {
    if (content) {
      group.remove(content);
      content.traverse((o) => { if (o.isLight && typeof o.dispose === 'function') o.dispose(); });
    }
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
    content = null;
    geometries = []; materials = []; textures = [];
    bodyMats = []; darkMats = []; lampMats = []; lampMeshes = [];
    bandMats = []; bandTextures = [];
    hoopMat = null; horizonMat = null; light = null;
  }

  function applyColors() {
    cRing.set(style.ring);
    cHorizon.set(style.horizon);
    cGlow.set(style.glow);
    for (const m of bodyMats) m.color.copy(cRing);
    for (const m of darkMats) m.color.copy(cRing).multiplyScalar(0.62);
    for (const m of bandMats) {
      m.color.copy(cRing).multiplyScalar(0.85);
      m.emissive.copy(cHorizon);
    }
    cTmp.copy(cGlow).multiplyScalar(0.25).lerp(cRing, 0.3);
    for (const m of lampMats) {
      m.color.copy(cTmp);
      m.emissive.copy(cGlow);
    }
    if (hoopMat) {
      hoopMat.color.copy(cRing);
      hoopMat.emissive.copy(cGlow);
    }
    if (horizonMat) horizonMat.uniforms.uColor.value.copy(cHorizon);
    if (light) light.color.copy(cHorizon);
  }

  function update(time, near = 0, leaving = 0) {
    if (disposed) return;
    const t = typeof time === 'number' && Number.isFinite(time) ? time : 0;
    const n = clamp01(near);
    const still = style.still ?? Boolean(reducedMotion?.matches);
    const l = still ? 0 : clamp01(leaving);
    if (still) { surgeX = 0; surgeV = 0; }

    // surge spring: an increasing `leaving` kicks the horizon toward +Z, then it wobbles back
    if (haveTime && !still) {
      let dt = t - lastTime;
      if (dt > 0 && dt < 0.5) {
        const rate = (l - lastLeaving) / dt;
        const drive = rate > 0 ? rate * 30 : 0;
        const steps = Math.min(8, Math.ceil(dt / (1 / 120)));
        const h = dt / steps;
        for (let s = 0; s < steps; s++) {
          const acc = drive - 80 * surgeX - 5.5 * surgeV; // omega ~9 rad/s, lightly damped
          surgeV += acc * h;
          surgeX += surgeV * h;
        }
        if (surgeX > 1.4) { surgeX = 1.4; if (surgeV > 0) surgeV = 0; }
        if (surgeX < -0.6) { surgeX = -0.6; if (surgeV < 0) surgeV = 0; }
      } else if (dt >= 0.5) {
        surgeX = 0; surgeV = 0;
      }
    }
    haveTime = true;
    lastTime = t;
    lastNear = n;
    lastLeaving = l;

    const pulseOn = l > 0.001;
    for (let i = 0; i < lampMats.length; i++) {
      let lit = clamp01(n * CHEVRONS - i);
      lit = lit * lit * (3 - 2 * lit);
      let k = 0.05 + lit * 1.1;
      if (pulseOn) k *= 1 + 0.9 * l * (0.5 + 0.5 * Math.sin(t * 16 - i * 0.8));
      lampMats[i].emissiveIntensity = k;
      lampMeshes[i].position.y = lampBaseY - lit * lampTravel;
    }

    if (bandMats.length) {
      const glow = 0.1 + n * 0.75 + l * 0.6;
      for (let i = 0; i < bandMats.length; i++) bandMats[i].emissiveIntensity = glow;
      const turn = still ? 0 : n * 0.25 + l * 0.08;
      for (let i = 0; i < bandTextures.length; i++) bandTextures[i].offset.x = turn;
    }

    if (hoopMat) {
      hoopMat.emissiveIntensity = (0.35 + n * 1.0 + l * 0.8) * (pulseOn ? 1 + 0.4 * l * Math.sin(t * 16) : 1);
    }

    if (horizonMat) {
      const u = horizonMat.uniforms;
      // The ripples also move with uNear, so a still horizon ignores it.
      if (!still) u.uTime.value = t;
      u.uNear.value = still ? 0 : n;
      u.uLeaving.value = l;
      u.uSurge.value = surgeX;
    }

    if (light) {
      light.intensity = lightScale * (1.2 + 2.5 * n + 5 * l);
    }
  }

  function setStyle(next) {
    if (disposed) return;
    const prev = style;
    style = normalizeStyle(next, style);
    const rebuild = prev.size !== style.size
      || prev.preset !== style.preset
      || prev.glyphs !== style.glyphs
      || prev.label !== style.label
      || prev.light !== style.light;
    if (rebuild) {
      teardown();
      build();
    }
    applyColors();
    const keepTime = haveTime;
    haveTime = false; // re-apply state without stepping the spring
    update(lastTime, lastNear, lastLeaving);
    haveTime = keepTime;
  }

  function dispose() {
    if (disposed) return;
    teardown();
    disposed = true;
  }

  build();
  applyColors();
  update(0, 0, 0);
  haveTime = false;

  return { group, update, setStyle, dispose };
}
