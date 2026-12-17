/**
 * The winter carol's set: a snowy hill the rows stand on, falling snow, a Christmas tree with
 * twinkling lights and a star, Santa hats, and the sung words drifting out of the singers' mouths.
 * Everything moving is a function of the song's clock, so a captured frame is the same whichever
 * frame came before it.
 */
import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";

// ---------------------------------------------------------------- lines and helpers
const lineMats: LineMaterial[] = [];
/** fat lines are as wide as `width` pixels of the drawing buffer */
export function setLineResolution(w: number, h: number) {
  for (const m of lineMats) m.resolution.set(w, h);
}

/** fat line segments through flat xyz pairs */
export function lines(pairs: number[], color: THREE.ColorRepresentation, width = 2, opacity = 1): LineSegments2 {
  const g = new LineSegmentsGeometry().setPositions(pairs);
  const m = new LineMaterial({ color: new THREE.Color(color).getHex(), linewidth: width, transparent: true, opacity, worldUnits: false });
  lineMats.push(m);
  const l = new LineSegments2(g, m);
  l.computeLineDistances();
  return l;
}
/** a polyline as segment pairs (appended to `out`) */
export function strip(pts: THREE.Vector3[], out: number[] = [], closed = false): number[] {
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    out.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }
  return out;
}
/** a dark fill that hides what is behind it and lets the lines on it show */
export const fill = (color: THREE.ColorRepresentation = 0x000000) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

/** a colour as it will show on screen (the renderer writes linear values out as they are) */
export const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

const smooth = (e0: number, e1: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** a soft round dot, for snow and lights */
function dotTexture(hard = 0.25): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(hard, "rgba(255,255,255,0.85)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- the ground
export interface Terraces { rows: number; depth: number; rise: number; halfWidth: number }

/** the snow's height at (x, z): a step up for each row behind the first, easing off past the
 *  rows' ends and behind the last, and soft drifts everywhere */
export function groundHeight(T: Terraces) {
  return (x: number, z: number): number => {
    const side = 1 - smooth(T.halfWidth, T.halfWidth + 170, Math.abs(z));
    const back = smooth(-T.rows * T.depth - 230, -T.rows * T.depth - 40, x);
    let y = 0;
    for (let r = 1; r < T.rows; r++) y += T.rise * smooth(-(r - 0.5) * T.depth + 16, -(r - 0.5) * T.depth - 16, x);
    y *= side * back;
    y += 5 * Math.sin(x * 0.011 + z * 0.004) * Math.sin(z * 0.009 - 1.3) + 2.5 * Math.sin(x * 0.031 + z * 0.027) + 4;
    return y;
  };
}

export function snowGround(h: (x: number, z: number) => number, ext = { x0: -1700, x1: 1700, z0: -1500, z1: 1500 }): THREE.Group {
  const g = new THREE.Group();
  // the fill
  const nx = 170, nz = 150;
  const geo = new THREE.PlaneGeometry(ext.x1 - ext.x0, ext.z1 - ext.z0, nx, nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((ext.x0 + ext.x1) / 2, 0, (ext.z0 + ext.z1) / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i)) - 0.8);
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, fill(lin(0.022, 0.04, 0.075))));
  // the lines: across and along, sampled every 15 cm so they follow the drifts
  const pairs: number[] = [];
  const step = 15, gap = 55;
  for (let z = ext.z0; z <= ext.z1; z += gap) {
    const pts: THREE.Vector3[] = [];
    for (let x = ext.x0; x <= ext.x1; x += step) pts.push(new THREE.Vector3(x, h(x, z), z));
    strip(pts, pairs);
  }
  for (let x = ext.x0; x <= ext.x1; x += gap) {
    const pts: THREE.Vector3[] = [];
    for (let z = ext.z0; z <= ext.z1; z += step) pts.push(new THREE.Vector3(x, h(x, z), z));
    strip(pts, pairs);
  }
  g.add(lines(pairs, "#dcebff", 1.4, 0.5));
  return g;
}

// ---------------------------------------------------------------- the sky
export function starrySky(rnd: () => number): THREE.Points {
  const n = 900, pos = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    // the upper half of a far sphere
    const a = rnd() * Math.PI * 2, e = Math.asin(0.05 + 0.95 * rnd());
    const R = 7000;
    pos.set([Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], 3 * i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x9fb7d9, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.7, fog: false, depthWrite: false }));
}

/** a full moon with a halo, always facing the camera */
export function moon(at: THREE.Vector3, size = 260): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  const halo = g.createRadialGradient(256, 256, 60, 256, 256, 256);
  halo.addColorStop(0, "rgba(255,244,214,0.45)");
  halo.addColorStop(1, "rgba(255,244,214,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, 512, 512);
  const disc = g.createRadialGradient(236, 236, 10, 256, 256, 92);
  disc.addColorStop(0, "#fffaf0");
  disc.addColorStop(1, "#efe4c4");
  g.fillStyle = disc;
  g.beginPath();
  g.arc(256, 256, 92, 0, Math.PI * 2);
  g.fill();
  // seas
  g.fillStyle = "rgba(190, 178, 150, 0.45)";
  for (const [x, y, r] of [[226, 226, 26], [282, 244, 18], [250, 292, 22], [296, 290, 11], [214, 274, 10]]) {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.position.copy(at);
  s.scale.setScalar(size * (512 / 184));
  s.renderOrder = -10;
  return s;
}

// ---------------------------------------------------------------- falling snow
export function snowfall(rnd: () => number, box = { x0: -900, x1: 1300, y0: -10, y1: 760, z0: -1200, z1: 1100 }) {
  const tex = dotTexture(0.3);
  const layers = [
    { n: 5200, size: 8, op: 0.7 },
    { n: 2400, size: 12, op: 0.85 },
    { n: 700, size: 18, op: 0.95 },
  ];
  const group = new THREE.Group();
  const flakes = layers.map((L) => {
    const base = new Float32Array(3 * L.n), motion = new Float32Array(4 * L.n);
    for (let i = 0; i < L.n; i++) {
      base.set([THREE.MathUtils.lerp(box.x0, box.x1, rnd()), THREE.MathUtils.lerp(box.y0, box.y1, rnd()), THREE.MathUtils.lerp(box.z0, box.z1, rnd())], 3 * i);
      // fall speed (cm/s), sway (cm), sway rate (rad/s), phase
      motion.set([28 + 34 * rnd(), 4 + 14 * rnd(), 0.6 + 1.4 * rnd(), rnd() * Math.PI * 2], 4 * i);
    }
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(3 * L.n), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", pos);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: L.size, map: tex, transparent: true, opacity: L.op, depthWrite: false, sizeAttenuation: true }));
    pts.frustumCulled = false;
    pts.renderOrder = 9e6;
    group.add(pts);
    return { L, base, motion, pos };
  });
  const H = box.y1 - box.y0;
  return {
    group,
    /** the flakes at time t; any within `clear` cm of the camera are put out of sight (one that
     *  close fills the lens with a blur) */
    update(t: number, eye: THREE.Vector3, clear = 160) {
      const c2 = clear * clear;
      for (const { L, base, motion, pos } of flakes) {
        const a = pos.array as Float32Array;
        for (let i = 0; i < L.n; i++) {
          const [v, sway, w, ph] = [motion[4 * i], motion[4 * i + 1], motion[4 * i + 2], motion[4 * i + 3]];
          const y = box.y0 + ((((base[3 * i + 1] - box.y0 - v * t) % H) + H) % H);
          a[3 * i] = base[3 * i] + sway * Math.sin(w * t + ph);
          a[3 * i + 1] = y;
          a[3 * i + 2] = base[3 * i + 2] + sway * 0.7 * Math.cos(0.8 * w * t + ph);
          const dx = a[3 * i] - eye.x, dy = y - eye.y, dz = a[3 * i + 2] - eye.z;
          if (dx * dx + dy * dy + dz * dz < c2) a[3 * i + 1] = -5000;
        }
        pos.needsUpdate = true;
      }
    },
  };
}

// ---------------------------------------------------------------- the tree
const LIGHT_COLOURS = ["#ff4646", "#ffd15a", "#58b6ff", "#fff4e0", "#ff7ad9"];

export function christmasTree(at: THREE.Vector3, rnd: () => number, H = 520, R = 190) {
  const group = new THREE.Group();
  group.position.copy(at);
  const green: number[] = [], greenDim: number[] = [];
  const trunkH = 38;
  /** the tree's radius at height y (the lowest tier's skirt at trunkH) */
  const tiers = 6;
  const tierAt = (k: number) => {
    // tier k from the bottom: its skirt's height and radius, its top's height
    const u = k / tiers;
    const y0 = trunkH + u * (H - trunkH) * 0.86;
    const y1 = y0 + (H - trunkH) * 0.3 * (1 - 0.35 * u);
    const r = R * (1 - u) * 0.92 + 16;
    return { y0, y1: Math.min(y1, H), r };
  };
  // trunk
  {
    const b = new THREE.BoxGeometry(28, trunkH, 28);
    b.translate(0, trunkH / 2, 0);
    group.add(new THREE.Mesh(b, fill(0x060302)));
    const e = new THREE.EdgesGeometry(b).attributes.position.array as ArrayLike<number>;
    group.add(lines(Array.from(e), "#a2683e", 1.6, 0.9));
  }
  // the tiers: a dark cone each, branches running down from its top to a scalloped skirt
  for (let k = 0; k < tiers; k++) {
    const { y0, y1, r } = tierAt(k);
    const cone = new THREE.ConeGeometry(r, y1 - y0, 36, 1, true);
    cone.translate(0, (y0 + y1) / 2, 0);
    group.add(new THREE.Mesh(cone, fill(lin(0.006, 0.05, 0.022))));
    const N = Math.round(22 + r / 4);
    const skirt: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + k * 0.37;
      const tip = new THREE.Vector3(Math.cos(a) * r * 1.04, y0 - 4, Math.sin(a) * r * 1.04);
      // the branch: from near the top, sagging a little on its way out
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 8; s++) {
        const u = s / 8;
        const rr = u * r * 1.05 + 1.5, yy = y1 - (y1 - y0) * u + Math.sin(u * Math.PI) * 2.5 - 3 * u * u * u;
        pts.push(new THREE.Vector3(Math.cos(a) * rr, yy, Math.sin(a) * rr));
      }
      strip(pts, i % 2 ? greenDim : green);
      // needles: short strokes off the branch's outer half
      for (let s = 2; s <= 8; s++) {
        const p = pts[s], d = 5 + 0.04 * r, side = s % 2 ? 1 : -1;
        const out = 1.2 + 0.1 * s;
        greenDim.push(p.x, p.y, p.z, p.x + Math.cos(a) * d * 0.5 * out + Math.cos(a + side * Math.PI / 2) * d * 0.6, p.y - d * 0.35, p.z + Math.sin(a) * d * 0.5 * out + Math.sin(a + side * Math.PI / 2) * d * 0.6);
      }
      skirt.push(tip);
      const a2 = ((i + 0.5) / N) * Math.PI * 2 + k * 0.37;
      skirt.push(new THREE.Vector3(Math.cos(a2) * r * 0.9, y0 + 7, Math.sin(a2) * r * 0.9));
    }
    strip(skirt, green, true);
  }
  group.add(lines(green, "#4be38a", 2.2, 1));
  group.add(lines(greenDim, "#33b86a", 1.5, 0.85));
  /** the tree's outer radius at height y */
  const radiusAt = (y: number) => {
    let r = 0;
    for (let k = 0; k < tiers; k++) {
      const t = tierAt(k);
      if (y >= t.y0 - 4 && y <= t.y1) r = Math.max(r, t.r * 1.04 * (1 - (y - t.y0) / (t.y1 - t.y0)));
    }
    return r;
  };
  // the garland: a gold spiral
  {
    const pts: THREE.Vector3[] = [];
    const turns = 5.5, M = 700;
    for (let i = 0; i <= M; i++) {
      const u = i / M, y = trunkH + 20 + u * (H - trunkH - 60);
      const a = u * turns * Math.PI * 2;
      const r = radiusAt(y) * 0.93 + 3;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y - 6 * Math.abs(Math.sin(a * 3)), Math.sin(a) * r));
    }
    group.add(lines(strip(pts), "#ffcc55", 1.8, 0.85));
  }
  // baubles: small wire balls
  {
    const cols = ["#ff4b4b", "#ffd15a", "#6fc2ff", "#e9e9ff"];
    for (let i = 0; i < 34; i++) {
      const y = trunkH + 30 + rnd() * (H - trunkH - 120);
      const a = rnd() * Math.PI * 2, r = radiusAt(y) * 0.98;
      const ball = new THREE.IcosahedronGeometry(5.5, 1);
      ball.translate(Math.cos(a) * r, y - 8, Math.sin(a) * r);
      group.add(new THREE.Mesh(ball, fill(0x050505)));
      group.add(lines(Array.from(new THREE.EdgesGeometry(ball).attributes.position.array as ArrayLike<number>), cols[i % cols.length], 1.5, 1));
    }
  }
  // the lights: points that twinkle, each at its own rate
  const nL = 260;
  const lpos = new Float32Array(3 * nL), lcol = new Float32Array(3 * nL), base: THREE.Color[] = [], tw: [number, number][] = [];
  for (let i = 0; i < nL; i++) {
    const u = (i + rnd() * 0.6) / nL;
    const y = trunkH + 14 + u * (H - trunkH - 50);
    const a = u * 13 * Math.PI * 2 + rnd() * 0.5;
    const r = radiusAt(y) * 0.97 + 2;
    lpos.set([Math.cos(a) * r, y - 4, Math.sin(a) * r], 3 * i);
    base.push(new THREE.Color(LIGHT_COLOURS[i % LIGHT_COLOURS.length]));
    tw.push([1.2 + 2.6 * rnd(), rnd() * Math.PI * 2]);
  }
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute("position", new THREE.BufferAttribute(lpos, 3));
  const lcolAttr = new THREE.BufferAttribute(lcol, 3).setUsage(THREE.DynamicDrawUsage);
  lgeo.setAttribute("color", lcolAttr);
  const lights = new THREE.Points(lgeo, new THREE.PointsMaterial({ size: 34, map: dotTexture(0.18), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  group.add(lights);
  // the star
  const star = new THREE.Group();
  {
    const pts: THREE.Vector3[] = [], shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 11 : 27;
      pts.push(new THREE.Vector3(0, Math.sin(a) * r, Math.cos(a) * r));
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const sg = new THREE.ShapeGeometry(shape);
    sg.rotateY(Math.PI / 2);
    star.add(new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffc23a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })));
    star.add(lines(strip(pts, [], true), "#fff1b8", 2.4, 1));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTexture(0.05), color: 0xffcf6a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(120);
    star.add(glow);
    star.position.set(0, H + 18, 0);
  }
  group.add(star);
  // presents underneath
  {
    const boxes: [number, number, number, number, number, string, string][] = [
      // w, h, d, angle, dist, box colour, ribbon
      [46, 34, 40, 0.3, R * 0.95, "#ff5a5a", "#ffe08a"],
      [34, 26, 34, -0.4, R * 0.9, "#62b8ff", "#ffffff"],
      [40, 22, 30, 0.9, R * 0.85, "#ffd15a", "#ff5a5a"],
      [28, 40, 28, -1.0, R * 0.85, "#e8e8ff", "#ff5a5a"],
    ];
    for (const [w, h, d, a, dist, col, rib] of boxes) {
      const b = new THREE.BoxGeometry(d, h, w);
      const m = new THREE.Matrix4().makeRotationY(a * 1.7).setPosition(Math.cos(a) * dist, h / 2, Math.sin(a) * dist);
      b.applyMatrix4(m);
      group.add(new THREE.Mesh(b, fill(0x040404)));
      group.add(lines(Array.from(new THREE.EdgesGeometry(b).attributes.position.array as ArrayLike<number>), col, 1.8, 1));
      // the ribbon: a cross over the top and down the sides
      const R2: number[] = [];
      const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m);
      strip([P(d / 2, -h / 2, 0), P(d / 2, h / 2, 0), P(-d / 2, h / 2, 0), P(-d / 2, -h / 2, 0)], R2);
      strip([P(0, -h / 2, w / 2), P(0, h / 2, w / 2), P(0, h / 2, -w / 2), P(0, -h / 2, -w / 2)], R2);
      // a bow
      for (const s of [-1, 1]) strip([P(0, h / 2, 0), P(s * 7, h / 2 + 7, s * 4), P(s * 9, h / 2 + 2, -s * 3), P(0, h / 2, 0)], R2);
      group.add(lines(R2, rib, 2.0, 1));
    }
  }
  return {
    group,
    top: new THREE.Vector3(at.x, at.y + H + 18, at.z),
    update(t: number) {
      for (let i = 0; i < nL; i++) {
        const [w, ph] = tw[i];
        const k = 0.55 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(w * t + ph), 2);
        lcol[3 * i] = base[i].r * k;
        lcol[3 * i + 1] = base[i].g * k;
        lcol[3 * i + 2] = base[i].b * k;
      }
      lcolAttr.needsUpdate = true;
      star.rotation.y = 0.35 * Math.sin(t * 0.4);
      star.scale.setScalar(1 + 0.04 * Math.sin(t * 2.3));
    },
  };
}

// ---------------------------------------------------------------- Santa hats
/**
 * A Santa hat, its brim's centre at the origin, rising along +y and flopping back (−x) to one side.
 * `r` is the brim's radius (cm).
 */
export function santaHat(r: number, flop = 1): THREE.Group {
  const g = new THREE.Group();
  // the spine: up, then over backwards
  const spine = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-2, 21, 0), new THREE.Vector3(-9, 10, 14 * flop));
  const RINGS = 14, SEG = 18;
  const pos: number[] = [], idx: number[] = [], red: number[] = [];
  const ring: THREE.Vector3[][] = [];
  const tan = new THREE.Vector3(), nrm = new THREE.Vector3(), bin = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= RINGS; i++) {
    const s = i / RINGS;
    const c = spine.getPoint(s);
    spine.getTangent(s, tan);
    nrm.crossVectors(up, tan).normalize();
    bin.crossVectors(tan, nrm).normalize();
    const rr = r * Math.pow(1 - s, 0.85) * (i === 0 ? 1 : 0.98) + 0.5;
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const p = c.clone().addScaledVector(nrm, Math.cos(a) * rr).addScaledVector(bin, Math.sin(a) * rr);
      pts.push(p);
      pos.push(p.x, p.y, p.z);
    }
    ring.push(pts);
    if (i % 2 === 0 && i < RINGS) strip(pts, red, true);
  }
  for (let j = 0; j < SEG; j += 2) strip(ring.map((rg) => rg[j]), red);
  for (let i = 0; i < RINGS; i++)
    for (let j = 0; j < SEG; j++) {
      const a = i * SEG + j, b = i * SEG + ((j + 1) % SEG), c = a + SEG, d = b + SEG;
      idx.push(a, b, d, a, d, c);
    }
  const cone = new THREE.BufferGeometry();
  cone.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  cone.setIndex(idx);
  g.add(new THREE.Mesh(cone, fill(lin(0.42, 0.02, 0.04))));
  g.add(lines(red, "#ff5a5a", 1.6, 0.9));
  // the brim: a fur roll
  {
    const TUBE = 2.1;
    const tor = new THREE.TorusGeometry(r - 0.2, TUBE, 8, 30);
    tor.rotateX(Math.PI / 2);
    tor.translate(0, 1, 0);
    g.add(new THREE.Mesh(tor, fill(lin(0.62, 0.66, 0.72))));
    const W: number[] = [];
    for (let v = 0; v < 4; v++) {
      const b = (v / 4) * Math.PI * 2, pts: THREE.Vector3[] = [];
      for (let u = 0; u < 40; u++) {
        const a = (u / 40) * Math.PI * 2, R = r - 0.2 + TUBE * Math.cos(b);
        pts.push(new THREE.Vector3(Math.cos(a) * R, 1 + TUBE * Math.sin(b), Math.sin(a) * R));
      }
      strip(pts, W, true);
    }
    for (let u = 0; u < 22; u++) {
      const a = (u / 22) * Math.PI * 2, pts: THREE.Vector3[] = [];
      for (let v = 0; v <= 10; v++) {
        const b = (v / 10) * Math.PI * 2, R = r - 0.2 + TUBE * Math.cos(b);
        pts.push(new THREE.Vector3(Math.cos(a) * R, 1 + TUBE * Math.sin(b), Math.sin(a) * R));
      }
      strip(pts, W);
    }
    g.add(lines(W, "#ffffff", 1.3, 0.9));
  }
  // the pompom
  {
    const ball = new THREE.IcosahedronGeometry(3, 1);
    ball.translate(spine.v2.x, spine.v2.y, spine.v2.z);
    g.add(new THREE.Mesh(ball, fill(lin(0.62, 0.66, 0.72))));
    g.add(lines(Array.from(new THREE.EdgesGeometry(ball).attributes.position.array as ArrayLike<number>), "#ffffff", 1.4, 1));
  }
  g.traverse((o) => (o.renderOrder = 900));
  return g;
}

// ---------------------------------------------------------------- words out of the mouth
export interface Melody { bpm: number; t0: number; notes: [number, number][]; lyrics: string }
export interface SungWord { t: number; text: string }

/** each word's start (s, on the render's clock) and its text as written (no hyphens or trailing
 *  punctuation): one syllable per sounding note, hyphens splitting a word's syllables */
export function wordsOf(m: Melody): SungWord[] {
  const beat = 60 / m.bpm;
  const onsets: number[] = [];
  let t = m.t0;
  for (const [midi, beats] of m.notes) {
    if (midi > 0) onsets.push(t);
    t += beats * beat;
  }
  const out: SungWord[] = [];
  let k = 0;
  for (const w of m.lyrics.split(/\s+/).filter(Boolean)) {
    if (w === "~") { k++; continue; }
    out.push({ t: onsets[k], text: w.replace(/-/g, "").replace(/[,;.!?:]+$/, "") });
    k += w.split("-").length;
  }
  if (k !== onsets.length) throw new Error(`${k} syllables for ${onsets.length} notes`);
  return out;
}

const textCache = new Map<string, { tex: THREE.Texture; aspect: number }>();
function wordTexture(text: string) {
  let e = textCache.get(text);
  if (!e) {
    const px = 120, pad = 40;
    const c = document.createElement("canvas");
    const g = c.getContext("2d")!;
    const font = `600 ${px}px Archivo, system-ui, sans-serif`;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 2 * pad;
    c.width = w;
    c.height = px + 2 * pad;
    g.font = font;
    g.textAlign = "center";
    g.textBaseline = "middle";
    // a warm glow, a dark edge (so a word reads over hats and wire), then the letters
    g.shadowColor = "rgba(255, 196, 92, 0.9)";
    g.shadowBlur = 30;
    g.fillStyle = "#fff6e2";
    g.fillText(text, w / 2, c.height / 2);
    g.shadowBlur = 0;
    g.lineJoin = "round";
    g.lineWidth = 16;
    g.strokeStyle = "rgba(6, 10, 24, 0.85)";
    g.strokeText(text, w / 2, c.height / 2);
    g.fillText(text, w / 2, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    e = { tex, aspect: w / c.height };
    textCache.set(text, e);
  }
  return e;
}

/** how long a word stays in the air (s), unless a stream says otherwise */
const LIFE = 3.4;

/**
 * The words one singer sings, each leaving the mouth as it starts and drifting up and forward,
 * growing and fading, like breath in the cold. `mouth()` and `fwd()` give the lips' place and the
 * face's direction in the world now. Stateless: what shows at t depends on t alone.
 */
export class WordStream {
  readonly group = new THREE.Group();
  private sprites: THREE.Sprite[] = [];
  constructor(readonly words: SungWord[], readonly height: number, readonly seed: number, readonly life = LIFE) {
    this.group.renderOrder = 8e6;
  }
  update(t: number, mouth: THREE.Vector3, fwd: THREE.Vector3) {
    const LIFE = this.life;
    const live = this.words.map((w, i) => ({ w, i, age: t - w.t })).filter((x) => x.age >= 0 && x.age < LIFE);
    while (this.sprites.length < live.length) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: true }));
      s.renderOrder = 8e6;
      this.sprites.push(s);
      this.group.add(s);
    }
    this.sprites.forEach((s, k) => (s.visible = k < live.length));
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();
    live.forEach(({ w, i, age }, k) => {
      const s = this.sprites[k];
      const { tex, aspect } = wordTexture(w.text);
      const m = s.material as THREE.SpriteMaterial;
      if (m.map !== tex) {
        m.map = tex;
        m.needsUpdate = true;
      }
      const ph = this.seed * 1.7 + i * 2.3;
      const dir = this.seed > 5 ? 1 : -1;
      const out = 22 * (1 - Math.exp(-age / 0.5));
      const away = dir * (16 * (1 - Math.exp(-age / 0.35)) + 4 * age) + 5 * Math.sin(1.4 * age + ph) * Math.min(1, age);
      const rise = 2 + 13 * age + 3.5 * age * age;
      s.position.copy(mouth).addScaledVector(fwd, 6 + out).add(new THREE.Vector3(0, rise, 0)).addScaledVector(side, away);
      const grow = THREE.MathUtils.lerp(0.35, 1, smooth(0, 0.4, age)) * (1 + 0.08 * age);
      s.scale.set(this.height * aspect * grow, this.height * grow, 1);
      m.opacity = smooth(0, 0.18, age) * (1 - smooth(LIFE - 1.4, LIFE, age));
    });
  }
}
