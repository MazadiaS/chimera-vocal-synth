/**
 * A choir of CHIMERA heads on the rig's bodies, standing on risers behind a soloist at a lectern,
 * each head moving exactly as its voice did when it was rendered (choir/render.ts), under a camera
 * that flies a path per song.
 *
 *   /choir/?song=amazing-grace            play it live with sound (click to start)
 *   /choir/?song=amazing-grace&still=12   one frame at 12 s
 *   window.choir.frame(i)                  capture: draw frame i (at FPS) and return it as a JPEG
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { initChimera } from "../src/wasm/chimera.ts";
import { PRESETS as BODIES } from "../src/ui/body.ts";
import rigUrl from "../src/rig/body.rig.bin?url";
import { Rig } from "../src/rig/rig.ts";
import { pose } from "../src/rig/pose.ts";
import { RigView } from "../src/rig/view.ts";
import { TeleTrack } from "../src/show/tele.ts";
import type { BodyName } from "../src/worklet/protocol.ts";
import * as W from "./winter.ts";

const FPS = 30;
const params = new URLSearchParams(location.search);
const songId = params.get("song") ?? "amazing-grace";
const base = `/shows/choir-${songId}/`;
const startEl = document.getElementById("start")!;

interface ShowVoice { name: string; part: "solo" | "S" | "A" | "T" | "B"; body: BodyName; tele: string }
interface Show {
  title: string; bpm: number; pickup?: number; meter?: number; t0: number; choirIn: number; songEnd: number; duration: number; audio: string; voices: ShowVoice[];
  /** "winter": the snowy hill, the tree, the hats */
  set?: string;
  /** a lip-synced recording's floating notes: when one leaves a mouth (s); they take the words' place */
  glyphs?: number[];
  /** a lip-synced recording's sung stretches [start, end] (s) */
  phrases?: [number, number][];
}

const fetchOk = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
};

const rigBytes = fetchOk(rigUrl).then((r) => r.arrayBuffer());
const show: Show = await fetchOk(base + "choir.json").then((r) => r.json());
/** the winter carol stands on a snowy hill by a Christmas tree, in hats, its words in the air */
const WINTER = songId === "winter-carol" || show.set === "winter";
await initChimera();
// these read the engine's tables when imported
const [{ wearHead, HEAD_LOOKS }, { VoiceModel }, { REST_ARTIC }, bytes] = await Promise.all([
  import("../src/rig/head.ts"),
  import("../src/ui/analysis.ts"),
  import("../src/ui/render/anatomy3d.ts"),
  rigBytes,
]);
const tracks = new Map<string, TeleTrack>();
await Promise.all(show.voices.map(async (v) => tracks.set(v.name, new TeleTrack(await fetchOk(base + v.tele).then((r) => r.arrayBuffer())))));
// the words each voice sings, from the melody it was rendered from
const melodies = new Map<string, W.Melody>();
if (WINTER && !show.glyphs) {
  await Promise.all(show.voices.map(async (v) => melodies.set(v.name, await fetchOk(base + v.tele.replace(/\.tele$/, ".json")).then((r) => r.json()))));
  const font = new FontFace("Archivo", "url(/fonts/archivo-latin.woff2)", { weight: "100 900" });
  document.fonts.add(await font.load());
}

// ---- renderer
const canvas = document.querySelector("canvas")!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
const scene = new THREE.Scene();
scene.background = new THREE.Color(WINTER ? 0x040a16 : 0x000000);
if (WINTER) scene.fog = new THREE.Fog(0x040a16, 1500, 3400);
const camera = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 5, 8000);
const composer = new EffectComposer(renderer);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.25, 0.3, 0.7);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---- deterministic randomness per song
let seed = [...songId].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 11);
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const between = (a: number, b: number) => a + (b - a) * rnd();

// ---- the stage (cm; figures face +x, the camera looks back along −x; +z is the audience's left)
const BLUE_DIM = new THREE.Color("#1f5f8c");
const BLUE_MID = new THREE.Color("#3487c4");
const ROW_DEPTH = 80, ROW_RISE = 34, ROWS = 4, PER_ROW = 12, SPACING = 60;
const SOLO_X = 260;

function block(w: number, h: number, d: number, at: THREE.Vector3, edge = BLUE_DIM, opacity = 0.9): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(d, h, w);
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity }));
  g.add(fill, lines);
  g.position.copy(at).add(new THREE.Vector3(0, h / 2, 0));
  scene.add(g);
  return g;
}

// risers: row r stands r steps up
if (!WINTER) for (let r = 1; r < ROWS; r++) block(2 * (PER_ROW / 2 + 1) * SPACING, r * ROW_RISE, ROW_DEPTH, new THREE.Vector3(-r * ROW_DEPTH, 0, 0));
// the lectern in front of the soloist
if (!WINTER) {
  const lectern = block(58, 112, 34, new THREE.Vector3(SOLO_X + 52, 0, 0), BLUE_MID, 0.85);
  lectern.rotation.z = 0; // upright box; its top is the reading desk
}
// the hall behind: tall arched windows, faint
if (!WINTER) {
  const mat = new THREE.LineBasicMaterial({ color: BLUE_DIM, transparent: true, opacity: 0.45 });
  const wallX = -ROWS * ROW_DEPTH - 160;
  const pts: THREE.Vector3[] = [];
  const seg = (a: THREE.Vector3, b: THREE.Vector3) => pts.push(a, b);
  for (const zc of [-520, -260, 0, 260, 520]) {
    const w = 150, h = 520, y0 = 120;
    const l = zc - w / 2, rr = zc + w / 2;
    seg(new THREE.Vector3(wallX, y0, l), new THREE.Vector3(wallX, y0 + h, l));
    seg(new THREE.Vector3(wallX, y0, rr), new THREE.Vector3(wallX, y0 + h, rr));
    seg(new THREE.Vector3(wallX, y0, l), new THREE.Vector3(wallX, y0, rr));
    // the arch
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a0 = Math.PI * (i / N), a1 = Math.PI * ((i + 1) / N);
      seg(new THREE.Vector3(wallX, y0 + h + Math.sin(a0) * w / 2, zc + Math.cos(a0) * w / 2), new THREE.Vector3(wallX, y0 + h + Math.sin(a1) * w / 2, zc + Math.cos(a1) * w / 2));
    }
    // panes
    for (let y = y0 + 65; y < y0 + h; y += 65) seg(new THREE.Vector3(wallX, y, l), new THREE.Vector3(wallX, y, rr));
    seg(new THREE.Vector3(wallX, y0, zc), new THREE.Vector3(wallX, y0 + h + w / 2, zc));
  }
  // the floor: lines running towards the audience
  for (let z = -900; z <= 900; z += 100) seg(new THREE.Vector3(wallX, 0, z), new THREE.Vector3(1400, 0, z));
  for (let x = wallX; x <= 1400; x += 100) seg(new THREE.Vector3(x, 0, -900), new THREE.Vector3(x, 0, 900));
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  scene.add(new THREE.LineSegments(g, mat));
}

// ---- the winter set: rows on a snowy hill, the tree to the audience's right, snow falling
const ground = W.groundHeight({ rows: ROWS, depth: ROW_DEPTH, rise: ROW_RISE, halfWidth: (PER_ROW / 2) * SPACING + 30 });
const floorAt = (x: number, z: number, r: number) => (WINTER ? ground(x, z) : r * ROW_RISE);
const snow = WINTER ? W.snowfall(rnd) : null;
const tree = WINTER ? W.christmasTree(new THREE.Vector3(-50, ground(-50, -560) - 4, -560), rnd, 450, 170) : null;
if (WINTER) {
  scene.add(W.snowGround(ground), W.starrySky(rnd), W.moon(new THREE.Vector3(-2800, 1500, 1500)), snow!.group, tree!.group);
}

/** draw a figure or prop as the rank-th from the back: a head's lines ignore depth (to show its
 * insides through its skin), so in a crowd everything must be painted far to near, or a back
 * row's faces glow through what stands in front of them */
function paintOrder(group: THREE.Object3D, rank: number) {
  group.traverse((o) => {
    if (o.userData.ro === undefined) o.userData.ro = o.renderOrder;
    o.renderOrder = rank * 1000 + o.userData.ro;
  });
}
const props = tree ? [{ order: (rank: number) => paintOrder(tree.group, rank), distance: () => tree.group.position.distanceToSquared(camera.position) }] : [];

// ---- the singers
const models = new Map<BodyName, InstanceType<typeof VoiceModel>>();
const model = (b: BodyName) => {
  if (!models.has(b)) models.set(b, new VoiceModel(BODIES[b], 48000));
  return models.get(b)!;
};

class Singer {
  readonly group = new THREE.Group();
  readonly rig = new Rig(bytes);
  readonly head: ReturnType<typeof wearHead>;
  readonly view: RigView;
  readonly skinned: Float32Array;
  /** the words this singer's mouth lets out (the winter carol's front singers) */
  words: W.WordStream | null = null;
  private hatFlop = 0;
  private mouthLocal = new THREE.Vector3();
  constructor(readonly track: TeleTrack, body: BodyName, at: THREE.Vector3, opts: { yaw: number; scale: number; look: keyof typeof HEAD_LOOKS; gaze?: boolean; p: ReturnType<typeof pose>; hat?: number; words?: W.SungWord[] }) {
    this.head = wearHead(this.rig, model(body));
    this.head.setLook(HEAD_LOOKS[opts.look]);
    this.head.head.gazeAtCamera = !!opts.gaze;
    this.view = new RigView(this.rig);
    this.skinned = new Float32Array(3 * this.rig.n);
    this.rig.pose(opts.p);
    this.rig.skin(this.skinned);
    this.group.add(this.view.group, this.head.mount);
    const floor = Math.min(...this.rig.rest.filter((_, i) => i % 3 === 1));
    this.group.scale.setScalar(opts.scale);
    this.group.position.set(at.x, at.y - floor * opts.scale, at.z);
    this.group.rotation.y = opts.yaw;
    scene.add(this.group);
    this.view.toneChanged();
    this.hatFlop = opts.hat ?? 0;
    // the lips' middle at rest, in the head's own frame (its lines' group)
    const lip = this.head.head.lipEdges(this.head.model, REST_ARTIC, 8).upper;
    this.mouthLocal.set(lip[12], lip[13], lip[14]);
    if (opts.words) {
      // a fast song's words leave sooner, or each singer's pile up into a column; the soloist's
      // are smaller, as the camera comes close to him
      const size = show.glyphs ? 15 : opts.look === "skinned" ? 14 : 22;
      this.words = new W.WordStream(opts.words, size * opts.scale, rnd() * 10, show.bpm > 110 ? 2.2 : 3.4);
      scene.add(this.words.group);
    }
  }
  /** fit a Santa hat to this head: its brim sits round the skull a little below the crown */
  private fitHat() {
    const hg = this.head.head.headGroup;
    this.group.updateWorldMatrix(true, true);
    const sw = new THREE.Vector3().setFromMatrixScale(hg.matrixWorld).x;
    const toLocal = hg.matrixWorld.clone().invert().multiply(this.group.matrixWorld);
    const i = this.rig.bone("head");
    const hc = this.rig.P[i].clone().add(new THREE.Vector3(2, 11, 0));
    const pts: THREE.Vector3[] = [];
    const v = new THREE.Vector3();
    for (let k = 0; k < this.rig.n; k++) {
      v.fromArray(this.skinned, 3 * k);
      if (v.distanceTo(hc) < 17) pts.push(v.clone().applyMatrix4(toLocal));
    }
    const top = Math.max(...pts.map((p) => p.y));
    const crown = new THREE.Vector3();
    const near = pts.filter((p) => p.y > top - 1.2);
    near.forEach((p) => crown.add(p));
    crown.divideScalar(near.length);
    const g = this.group.scale.x, cm = g / sw; // one body cm, in the head's frame
    const yb = top - 4.5 * cm;
    const rLocal = Math.max(...pts.filter((p) => Math.abs(p.y - yb) < 1.5 * cm).map((p) => Math.hypot(p.x - crown.x, p.z - crown.z)));
    const hat = W.santaHat(rLocal / cm + 0.8, this.hatFlop);
    hat.scale.setScalar(cm);
    hat.position.set(crown.x, yb, crown.z);
    hat.rotation.z = THREE.MathUtils.degToRad(6);
    hg.add(hat);
    this.hatFlop = 0;
  }
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** move this singer's words on to time t */
  sayAt(t: number) {
    if (!this.words) return;
    const hg = this.head.head.headGroup;
    const mouth = this.v1.copy(this.mouthLocal).applyMatrix4(hg.matrixWorld);
    const fwd = this.v2.set(1, 0, 0).transformDirection(hg.matrixWorld);
    this.words.update(t, mouth, fwd);
  }
  /** the head's centre in the world (for aiming the camera) */
  headAt(): THREE.Vector3 {
    const i = this.rig.bone("head");
    const p = this.rig.P[i].clone().add(new THREE.Vector3(2, 11, 0));
    this.group.updateWorldMatrix(true, false);
    return p.applyMatrix4(this.group.matrixWorld);
  }
  /** 1 while the voice is silent (no breath): the mouth rests shut instead of the engine's
   * half-open neutral, so a choir waiting to come in doesn't stand there gaping */
  private hush = 1;
  draw(t: number, dt: number) {
    const msg = this.track.message(this.track.indexAt(t));
    const artic = VoiceModel.articFromArray(msg.t.artic);
    const silent = msg.t.pLung < 0.5;
    this.hush = THREE.MathUtils.clamp(this.hush + (silent ? dt / 0.25 : -dt / 0.12), 0, 1);
    if (this.hush > 0) {
      const u = this.hush * this.hush * (3 - 2 * this.hush);
      for (const k of Object.keys(artic) as (keyof typeof artic)[]) artic[k] = THREE.MathUtils.lerp(artic[k], REST_ARTIC[k], u);
    }
    this.head.update(camera, artic, this.hush > 0.99 ? null : msg, dt);
    if (this.hatFlop) this.fitHat();
    this.head.face(this.skinned, this.view.posed);
    this.view.update();
  }
  resize(w: number, h: number) {
    this.head.resize(w, h);
  }
  /** draw this figure as the rank-th from the back: a head's lines ignore depth (to show its
   * insides through its skin), so in a crowd the figures must be painted far to near, or a back
   * row's faces glow through the bodies in front of them */
  order(rank: number) {
    paintOrder(this.group, rank);
  }
  distance(): number {
    return this.group.position.distanceToSquared(camera.position);
  }
}

const singers: Singer[] = [];
const soloVoice = show.voices.find((v) => v.part === "solo")!;
// a lip-synced recording's words aren't shown (the song's lyrics aren't ours to print): its singers
// let out notes instead, each singer every other one, so the air doesn't fill up
const NOTE_GLYPHS = ["♪", "♫", "♪", "♬"];
let glyphTurn = 0;
const sung = (name: string): W.SungWord[] | undefined => {
  if (!WINTER) return undefined;
  if (!show.glyphs) return W.wordsOf(melodies.get(name)!);
  const turn = glyphTurn++ % 2;
  return show.glyphs.filter((_, i) => i % 2 === turn).map((t, i) => ({ t, text: NOTE_GLYPHS[(i + turn) % NOTE_GLYPHS.length] }));
};
// in the snow the soloist stands out front between the choir and the tree, turned to the audience
const SOLO = WINTER ? new THREE.Vector3(170, 0, -300) : new THREE.Vector3(SOLO_X, 0, 0);
SOLO.y = floorAt(SOLO.x, SOLO.z, 0);
const solo = new Singer(tracks.get(soloVoice.name)!, soloVoice.body, SOLO, {
  yaw: WINTER ? THREE.MathUtils.degToRad(15) : 0, scale: soloVoice.body === "female" ? 0.95 : 1, look: "skinned", gaze: !WINTER, p: pose({ neck: { flex: -4 } }),
  hat: WINTER ? 1 : 0, words: sung(soloVoice.name),
});
singers.push(solo);

const section = (part: string) => show.voices.filter((v) => v.part === part);
// each figure takes the next voice of its section, so with a voice per figure every one sings its own
const nextVoice: Record<string, number> = {};
for (let r = 0; r < ROWS; r++) {
  const men = r >= 2;
  for (let c = 0; c < PER_ROW; c++) {
    const z = (c - (PER_ROW - 1) / 2) * SPACING + (r % 2 ? SPACING / 2 : 0) - SPACING / 4;
    const part = z > 0 ? (men ? "T" : "S") : (men ? "B" : "A");
    const voices = section(part);
    const v = voices[(nextVoice[part] = (nextVoice[part] ?? -1) + 1) % voices.length];
    const x = -r * ROW_DEPTH + between(-6, 6);
    // a gentle arc: the ends turn in towards the middle
    const yaw = Math.atan2(-z, 1400) + THREE.MathUtils.degToRad(between(-4, 4));
    const xx = x - Math.abs(z) * 0.12;
    singers.push(new Singer(tracks.get(v.name)!, v.body, new THREE.Vector3(xx, floorAt(xx, z, r), z), {
      yaw, scale: (men ? 1.0 : 0.94) * between(0.97, 1.03), look: "vocal",
      p: pose({ neck: { flex: between(-8, 2), twist: between(-5, 5) }, bothArms: { raise: between(4, 10) } }),
      hat: WINTER ? (rnd() < 0.5 ? -1 : 1) : 0,
      // words from every third singer of the front row
      words: WINTER && r === 0 && c % 3 === 1 ? sung(v.name) : undefined,
    }));
  }
}

// ---- the camera: shots, each a smooth curve of positions and of aim points over its time
const soloHead = solo.headAt();
const choirMid = new THREE.Vector3(-1.5 * ROW_DEPTH, 150, 0);
const off = (p: THREE.Vector3, x: number, y: number, z: number) => p.clone().add(new THREE.Vector3(x, y, z));
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
interface Shot { t: [number, number]; pos: THREE.Vector3[]; aim: THREE.Vector3[]; fov?: [number, number] }
const ci = show.choirIn, end = show.duration;
const SHOTS: Record<string, Shot[]> = {
  "amazing-grace": [
    { t: [0, ci], pos: [off(soloHead, 86, 6, 34), off(soloHead, 64, 3, 24)], aim: [soloHead, soloHead], fov: [30, 30] },
    { t: [ci, ci + 17], pos: [off(soloHead, 64, 3, 24), V3(520, 210, 160), V3(720, 238, 45)], aim: [soloHead, off(soloHead, -150, -5, 0), choirMid], fov: [30, 34] },
    { t: [ci + 17, end - 1], pos: [V3(720, 238, 45), V3(600, 225, 10), V3(360, 205, -25)], aim: [choirMid, off(choirMid, 0, 8, 0), off(choirMid, 0, 18, 0)], fov: [34, 32] },
  ],
  "ode-to-joy": [
    { t: [0, ci], pos: [off(soloHead, 6, 1, 78), off(soloHead, 12, 3, 56)], aim: [soloHead, soloHead], fov: [30, 30] },
    { t: [ci, ci + 9], pos: [off(soloHead, 12, 3, 56), V3(520, 260, 470), V3(210, 185, 430)], aim: [soloHead, V3(0, 150, 250), V3(0, 150, 300)], fov: [30, 32] },
    { t: [ci + 9, ci + 21], pos: [V3(210, 185, 430), V3(210, 185, -430)], aim: [V3(0, 150, 250), V3(0, 150, -350)], fov: [32, 32] },
    { t: [ci + 21, end], pos: [V3(210, 185, -430), V3(560, 330, -260), V3(740, 245, -30)], aim: [V3(0, 150, -350), V3(-60, 150, -120), choirMid], fov: [32, 34] },
  ],
};
if (WINTER) {
  const yaw = THREE.MathUtils.degToRad(15);
  // in front of the soloist's face, d cm out, up/sideways by u and s (s > 0: towards the choir)
  const face = (d: number, u: number, s: number) => soloHead.clone().add(new THREE.Vector3(Math.cos(yaw) * d + Math.sin(yaw) * s, u, -Math.sin(yaw) * d + Math.cos(yaw) * s));
  const treeAt = tree!.group.position;
  const star = treeAt.clone().add(V3(0, 470, 0));
  const hero = { pos: V3(590, 165, -500), aim: V3(-40, 252, -255) };
  // "Jingle Bells" (choir.json t0 0.5 s, 132 bpm): verse to 29.6 s, chorus to 58.7 s, chorus to 88.7 s
  const b = (beat: number) => show.t0 + (beat * 60) / show.bpm;
  SHOTS["jingle-bells"] = [
    // the whole hill from above, singing already, down to the choir
    { t: [0, b(16)], pos: [V3(760, 560, -760), V3(700, 330, -640), hero.pos], aim: [star, off(star, 0, -150, 120), hero.aim], fov: [46, 46] },
    // the soloist's face, then back to everyone behind him
    { t: [b(16), b(40)], pos: [face(115, 10, -14), face(88, 8, -9)], aim: [off(soloHead, 0, 7, 0), off(soloHead, 0, 6, 0)], fov: [30, 30] },
    { t: [b(40), b(64)], pos: [face(88, 8, -9), face(170, 20, -30), V3(560, 190, -430)], aim: [off(soloHead, 0, 6, 0), off(soloHead, -60, 0, 60), V3(-60, 230, -200)], fov: [30, 34] },
    // first chorus: along the front row's faces, words in the air, then up over the hats
    { t: [b(64), b(96)], pos: [V3(250, 195, 420), V3(240, 190, 120), V3(250, 195, -160)], aim: [V3(0, 175, 320), V3(0, 172, 40), V3(0, 175, -240)], fov: [32, 32] },
    { t: [b(96), b(128)], pos: [V3(430, 140, 120), V3(380, 300, 60), V3(260, 470, -40)], aim: [V3(-120, 190, 0), V3(-140, 170, 0), V3(-150, 120, -40)], fov: [40, 44] },
    // second chorus: into the middle of the choir, round the soloist, and the last line wide
    { t: [b(128), b(152)], pos: [V3(330, 205, 70), V3(175, 185, 30)], aim: [V3(0, 180, 10), V3(-20, 178, 0)], fov: [34, 34] },
    { t: [b(152), b(176)], pos: [face(200, 25, 120), face(185, 25, 0), face(165, 30, -125)], aim: [soloHead, off(soloHead, -40, 0, 0), off(soloHead, -90, 10, 40)], fov: [34, 36] },
    { t: [b(176), end], pos: [V3(640, 180, -470), hero.pos, V3(560, 360, -660)], aim: [hero.aim, hero.aim, off(star, 0, -120, 60)], fov: [44, 46] },
  ];
  // the same song as a 9:16 Reel: a tall frame holds the tree, one face, or words rising, not a
  // wide choir; faces and words kept out of the top 15% and bottom 30% (Instagram's buttons and caption)
  SHOTS["jingle-bells:9x16"] = [
    // down the tree from its star to the choir beside it
    { t: [0, b(16)], pos: [V3(760, 420, -700), V3(640, 260, -560), V3(560, 175, -470)], aim: [off(star, 0, -40, 0), off(star, 0, -200, 40), V3(-40, 175, -300)], fov: [62, 62] },
    // the lead's head and shoulders, closing in
    { t: [b(16), b(40)], pos: [face(150, 12, -14), face(115, 10, -10)], aim: [off(soloHead, 0, 10, 0), off(soloHead, 0, 9, 0)], fov: [44, 44] },
    // back from him to the choir behind, the tree beside
    { t: [b(40), b(64)], pos: [face(115, 10, -10), face(230, 30, -30), V3(520, 200, -430)], aim: [off(soloHead, 0, 9, 0), off(soloHead, -60, -10, 60), V3(-60, 200, -250)], fov: [44, 62] },
    // first chorus: along the front row, two or three faces at a time, words rising
    { t: [b(64), b(96)], pos: [V3(205, 190, 380), V3(195, 188, 120), V3(205, 190, -170)], aim: [V3(0, 188, 300), V3(0, 186, 50), V3(0, 188, -240)], fov: [52, 52] },
    // up over the hats, the rows running away up the frame
    { t: [b(96), b(128)], pos: [V3(330, 190, 60), V3(300, 340, 30), V3(230, 520, -20)], aim: [V3(-120, 190, 0), V3(-140, 150, 0), V3(-150, 80, -20)], fov: [58, 62] },
    // second chorus: into the middle of the choir
    { t: [b(128), b(152)], pos: [V3(290, 200, 40), V3(165, 188, 20)], aim: [V3(0, 195, 10), V3(-20, 192, 0)], fov: [52, 50] },
    // round the lead
    { t: [b(152), b(176)], pos: [face(230, 25, 120), face(210, 25, 0), face(190, 30, -125)], aim: [off(soloHead, 0, -15, 0), off(soloHead, -40, -15, 0), off(soloHead, -90, -5, 40)], fov: [50, 52] },
    // the last line: everyone and the tree, then up to the star
    { t: [b(176), end], pos: [V3(600, 175, -500), V3(580, 230, -560), V3(560, 340, -650)], aim: [V3(-40, 200, -300), V3(-40, 240, -340), off(star, 0, -60, 30)], fov: [62, 62] },
  ];
}
// a tall window (a Reel) takes the song's 9:16 shots, if it has them
const shots = (innerHeight > innerWidth && SHOTS[`${songId}:9x16`]) || SHOTS[songId] || SHOTS["amazing-grace"];
const curves = shots.map((s) => ({
  pos: s.pos.length > 1 ? new THREE.CatmullRomCurve3(s.pos, false, "centripetal") : null,
  aim: s.aim.length > 1 ? new THREE.CatmullRomCurve3(s.aim, false, "centripetal") : null,
}));
const smoother = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10); };
const tmpAim = new THREE.Vector3();
// ?cam=x,y,z,aimX,aimY,aimZ: hold the camera there (for looking at one spot)
const camOverride = params.get("cam")?.split(",").map(Number);
function frameCamera(t: number) {
  if (camOverride?.length === 6) {
    camera.position.set(camOverride[0], camOverride[1], camOverride[2]);
    camera.fov = params.has("fov") ? Number(params.get("fov")) : 30;
    camera.updateProjectionMatrix();
    camera.lookAt(camOverride[3], camOverride[4], camOverride[5]);
    camera.updateMatrixWorld();
    return;
  }
  let k = shots.findIndex((s) => t < s.t[1]);
  if (k < 0) k = shots.length - 1;
  const s = shots[k], c = curves[k];
  const u = smoother((t - s.t[0]) / (s.t[1] - s.t[0]));
  if (c.pos) c.pos.getPoint(u, camera.position); else camera.position.copy(s.pos[0]);
  if (c.aim) c.aim.getPoint(u, tmpAim); else tmpAim.copy(s.aim[0]);
  camera.fov = s.fov ? THREE.MathUtils.lerp(s.fov[0], s.fov[1], u) : 32;
  camera.updateProjectionMatrix();
  camera.lookAt(tmpAim);
  camera.updateMatrixWorld();
}

// ---- drawing
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  for (const s of singers) s.resize(w, h);
  W.setLineResolution(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
}
resize();
addEventListener("resize", resize);

function renderAt(t: number, dt: number) {
  frameCamera(t);
  for (const s of singers) s.draw(t, dt);
  for (const s of singers) s.sayAt(t);
  snow?.update(t, camera.position);
  tree?.update(t);
  [...singers, ...props].sort((a, b) => b.distance() - a.distance()).forEach((s, rank) => s.order(rank + 1));
  composer.render();
}

const still = params.get("still");
(window as unknown as { choir: object }).choir = {
  fps: FPS,
  duration: show.duration,
  // the song, its last chord's ring, and no more: the mix's padded silence is cut
  frames: Math.ceil(Math.min(show.duration, show.songEnd + 2) * FPS),
  singers: singers.length,
  gl: (() => {
    const gl = renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  })(),
  frame(i: number, quality = 0.92): string {
    renderAt(i / FPS, 1 / FPS);
    return canvas.toDataURL("image/jpeg", quality);
  },
  /** milliseconds to draw one frame, averaged over n */
  bench(n = 10): number {
    const t = performance.now();
    for (let i = 0; i < n; i++) renderAt(15 + i / FPS, 1 / FPS);
    return (performance.now() - t) / n;
  },
};

if (still !== null) {
  // let the particles and the face settle: run up to the moment
  const t = Number(still);
  for (let k = 20; k >= 0; k--) renderAt(Math.max(0, t - k / FPS), 1 / FPS);
} else if (!params.has("capture")) {
  const audio = new Audio(base + show.audio);
  startEl.textContent = `${show.title}: click to play`;
  startEl.hidden = false;
  renderAt(0, 1 / FPS);
  startEl.onclick = () => {
    startEl.hidden = true;
    void audio.play();
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      renderAt(audio.currentTime, dt);
      if (audio.ended) renderer.setAnimationLoop(null);
    });
  };
}
