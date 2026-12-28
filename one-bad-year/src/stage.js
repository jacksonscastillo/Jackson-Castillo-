// The picture. Draws whatever is in `S`; knows nothing about money rules.
// Invested money is pale paper with a blue band. Policy money is blue paper with a pale band.
const COLORS = { paper: 0xd2daea, blue: 0x3f68b3, red: 0xb23a2b, tile: 0x8b9ab8, empty: 0xc6cfe1, tie: 0x77849d, bandPaper: 0x5b78a8, bandBlue: 0xdbe4f6, bandRed: 0xf3d9d4 };
const SLAB = { w: 2.7, h: .26, d: 1.4 }, ROOM = 32;
const GRID = { x: 0, z: 46, cols: 12 };

// Every number that can glide. a is the seller, b is the policy owner.
const S = {
  aInv: 0, aCv: 0, aX: 0, bInv: 0, bCv: 0, bX: 9, zoom: 0,
  aGhostLo: 0, aGhostHi: 0, aGhost: 0, bGhostLo: 0, bGhostHi: 0, bGhost: 0,
  tilesA: 0, tilesB: 0, grid: 0, drop: 1,
  w: 9, h: 7, ty: 2.4, tx: 0, tz: 0, az: -.5, el: .2, ox: 0, oy: 0
};
let unit0 = 50000;          // dollars in one slab before any doubling
let paid = { a: [], b: [] }; // tile kinds, one per year
let flying = null;           // { p, from: {a, b} }
let gridKinds = [];

const smooth = p => p * p * (3 - 2 * p);
const outCubic = p => 1 - Math.pow(1 - p, 3);
const clamp01 = v => Math.max(0, Math.min(1, v));
const mix = (a, b, p) => a + (b - a) * p;
// Fixed, tiny offsets so the slabs look placed by hand.
const jitter = i => { const v = Math.sin(i * 127.1) * 43758.5453; return v - Math.floor(v) - .5; };

const stage = { ok: false, sway: 0 };
const heightOf = dollars => dollars / unit0 * SLAB.h / Math.pow(2, S.zoom);

function initStage(canvas) {
  stage.canvas = canvas;
  stage.camera = new T3.PerspectiveCamera(26, 1, .1, 300);
  try {
    const r = stage.renderer = new T3.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    r.setClearColor(0xffffff, 0);
    r.toneMapping = T3.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T3.VSMShadowMap;
    const scene = stage.scene = new T3.Scene();
    const pm = new T3.PMREMGenerator(r);
    scene.environment = pm.fromScene(new T3.RoomEnvironment(), .04).texture;
    scene.environmentIntensity = .5;

    const key = stage.key = new T3.DirectionalLight(0xfffaf2, 2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
    key.shadow.radius = 13;
    key.shadow.blurSamples = 25;
    key.shadow.bias = -.0004;
    scene.add(key, key.target, new T3.HemisphereLight(0xffffff, 0xd4dcee, .5));

    const inst = (geo, skin, n) => {
      const m = new T3.InstancedMesh(geo, skin, n);
      m.castShadow = true; m.frustumCulled = false; m.count = 0;
      for (let i = 0; i < n; i++) m.setColorAt(i, new T3.Color(COLORS.paper));
      const mirror = new T3.InstancedMesh(geo, m.material, n);
      mirror.instanceMatrix = m.instanceMatrix; mirror.instanceColor = m.instanceColor; mirror.frustumCulled = false; mirror.count = 0;
      m.userData.mirror = mirror;
      under.add(mirror);
      scene.add(m);
      return m;
    };
    const under = new T3.Group();
    under.scale.y = -1;
    scene.add(under);
    // A bundle of notes: paper edges on the sides, engraving on the faces, a paper band round the middle.
    const paper = map => new T3.MeshPhysicalMaterial({ map, roughness: .72, sheen: .25, sheenRoughness: .6 });
    const edge = paper(noteEdge()), face = paper(noteFace());
    stage.slabs = inst(new T3.RoundedBoxGeometry(SLAB.w, SLAB.h - .012, SLAB.d, 3, .026), [edge, edge, face, face, edge, edge], 200);
    stage.tiles = inst(new T3.RoundedBoxGeometry(.235, .085, .44, 3, .026), new T3.MeshPhysicalMaterial({ roughness: .4, clearcoat: .5, clearcoatRoughness: .3 }), 160);
    const wrap = new T3.RoundedBoxGeometry(.5, SLAB.h - .002, SLAB.d + .016, 2, .02);
    const strap = new T3.MeshPhysicalMaterial({ roughness: .7, sheen: .3, sheenRoughness: .5 });
    stage.bands = [scene, under].map(parent => {
      const m = new T3.InstancedMesh(wrap, strap, 200);
      m.instanceMatrix = stage.slabs.instanceMatrix; m.instanceColor = stage.strapColor ||= new T3.InstancedBufferAttribute(new Float32Array(600), 3); m.frustumCulled = false; m.count = 0; parent.add(m); return m;
    });

    // A white floor that lets a little of the reflection through, then the soft shadow.
    const flat = (mat, y, size = 400) => { const m = new T3.Mesh(new T3.PlaneGeometry(size, size), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m; };
    flat(new T3.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .87, depthWrite: false }), 0).renderOrder = 1;
    // Kept inside the light's reach, so the edge of the shadow map never shows.
    const sh = stage.floor = flat(new T3.ShadowMaterial({ color: 0x27324a, opacity: .17, depthWrite: false }), .002, 21);
    sh.receiveShadow = true; sh.renderOrder = 2;

    // Dark, tight contact shadow under each stack.
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"); g.filter = "blur(17px)"; g.fillStyle = "#1c2740"; g.fillRect(52, 52, 152, 152);
    const tex = new T3.CanvasTexture(c);
    stage.contact = ["a", "b"].map(() => {
      const m = new T3.Mesh(new T3.PlaneGeometry(SLAB.w * 1.7, SLAB.d * 1.85), new T3.MeshBasicMaterial({ map: tex, transparent: true, opacity: .5, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = .004; m.renderOrder = 3; scene.add(m); return m;
    });
    stage.dummy = new T3.Object3D();
    stage.color = new T3.Color();
    stage.ok = true;
  } catch (e) { stage.ok = false; }
  sizeStage();
}

function sizeStage() {
  const w = innerWidth, h = innerHeight;
  stage.w = w; stage.h = h;
  // Sharp enough for a big screen without asking a laptop to draw every pixel of a 4K one.
  if (stage.ok) { stage.renderer.setPixelRatio(Math.min(stage.sharp || 2, devicePixelRatio || 1, Math.max(1, Math.sqrt(4.4e6 / (w * h))))); stage.renderer.setSize(w, h, false); }
}

function noteCanvas(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const noteEdge = () => noteCanvas(256, 128, (g, w, h) => {
  // Many thin sheets, a touch darker where one bundle sits on the next.
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(38,54,92,${.08 + (jitter(y) + .5) * .26})`; g.fillRect(0, y + jitter(y + 9) * 1.5, w, 1.5); }
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(38,54,92,.3)"); fade.addColorStop(.14, "rgba(38,54,92,0)"); fade.addColorStop(.72, "rgba(38,54,92,0)"); fade.addColorStop(1, "rgba(38,54,92,.5)");
  g.fillStyle = fade; g.fillRect(0, 0, w, h);
});
const noteFace = () => noteCanvas(1024, 512, (g, w, h) => {
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(46,72,128,.75)"; g.lineWidth = 5; g.strokeRect(34, 34, w - 68, h - 68);
  g.lineWidth = 2; g.strokeRect(50, 50, w - 100, h - 100);
  g.strokeStyle = "rgba(46,72,128,.5)"; g.lineWidth = 1.6;
  for (const x of [210, w - 210]) for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(x, h / 2, 104, 44, i * Math.PI / 26, 0, 7); g.stroke(); }
  for (let y = 78; y < h - 70; y += 11) { g.beginPath(); for (let x = 64; x < w - 64; x += 8) g.lineTo(x, y + Math.sin(x / 26 + y) * 2.4); g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1; }
});

const isTall = () => stage.w / stage.h < 1;

function aim() {
  const az = S.az + stage.sway, cam = stage.camera, aspect = stage.w / stage.h, half = Math.tan(cam.fov * Math.PI / 360);
  const dist = Math.max(S.h / 2 / half, S.w / 2 / (half * aspect));
  cam.aspect = aspect;
  cam.position.set(S.tx + Math.sin(az) * Math.cos(S.el) * dist, S.ty + Math.sin(S.el) * dist, S.tz + Math.cos(az) * Math.cos(S.el) * dist);
  cam.lookAt(S.tx, S.ty, S.tz);
  cam.setViewOffset(stage.w, stage.h, -S.ox * stage.w, -S.oy * stage.h, stage.w, stage.h);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  if (stage.ok) {
    stage.key.position.set(S.tx - 7, 15, S.tz + 9);
    stage.key.target.position.set(S.tx, 0, S.tz);
    stage.floor.position.set(S.tx, .002, S.tz);
  }
}

function tileSlot(side, i) {
  return { x: S[side + "X"] - 1.24 + (i % 10) * .2755, y: .035, z: 1.36 + Math.floor(i / 10) * .56 };
}
function gridSlot(i) {
  return { x: GRID.x + ((i % GRID.cols) - (GRID.cols - 1) / 2) * .62, z: GRID.z + (Math.floor(i / GRID.cols) - 2.5) * 1.02 };
}

function render() {
  aim();
  if (!stage.ok) return;
  const { slabs, tiles, dummy: d, color } = stage;
  const put = (mesh, n, hex) => { d.updateMatrix(); mesh.setMatrixAt(n, d.matrix); mesh.setColorAt(n, color.setHex(hex)); };

  let n = 0;
  const unit = unit0 * Math.pow(2, Math.round(S.zoom)), full = heightOf(unit);
  const strap = (i, hex) => { color.setHex(hex); stage.strapColor.setXYZ(i, color.r, color.g, color.b); };
  // What the market took: the top of the stack turns red, then slides off the side and is gone.
  const lose = (side, seed) => {
    const lo = S[side + "GhostLo"], hi = S[side + "GhostHi"], left = S[side + "Ghost"];
    if (left <= .01 || heightOf(hi - lo) < .01) return;
    for (let i = Math.floor(lo / unit); i * unit < hi && n < 200; i++) {
      const from = Math.max(lo, i * unit), to = Math.min(hi, (i + 1) * unit), h = heightOf(to - from);
      if (h < .006) continue;
      const gone = clamp01((1 - left) * 1.7 - (hi - to) / (hi - lo || 1) * .7), k = 1 - smooth(clamp01(gone * 1.8 - .8));
      if (k <= .02) continue;
      d.position.set(S[side + "X"] + jitter(seed + i) * .05 + smooth(gone) * 2.5, heightOf(from) + h / 2 + .03 - gone * gone * 2.1, jitter(seed + i + 50) * .05 - gone * .9);
      d.rotation.set(gone * -.25, jitter(seed + i) * gone * 1.4, gone * -1.15);
      d.scale.set(k, h / SLAB.h * k, k);
      strap(n, COLORS.bandRed); put(slabs, n++, COLORS.red);
    }
  };
  const lay = (side, below, dollars, hex, seed) => {
    const count = Math.min(80, Math.ceil(dollars / unit - 1e-6));
    for (let i = 0; i < count && n < 200; i++) {
      const part = Math.min(1, dollars / unit - i);
      const h = full * part;
      if (h < .006) continue;
      // While a stack is being built, slabs arrive one after another from above.
      const order = below / unit + i, arrive = clamp01(S.drop * 1.6 - order * .03);
      const a = outCubic(arrive);
      if (a <= 0) continue;
      d.position.set(S[side + "X"] + jitter(seed + i) * .05, heightOf(below) + i * full + h / 2 + (1 - a) * 5, jitter(seed + i + 50) * .05);
      d.rotation.set(0, jitter(seed + i + 90) * .022, 0);
      d.scale.set(1, h / SLAB.h, 1);
      strap(n, hex === COLORS.blue ? COLORS.bandBlue : COLORS.bandPaper); put(slabs, n++, hex);
    }
  };
  ["a", "b"].forEach((side, k) => {
    const inv = S[side + "Inv"], cv = S[side + "Cv"];
    lay(side, 0, cv, COLORS.blue, k * 200 + 7);
    lay(side, cv, inv, COLORS.paper, k * 200 + 31);
    lose(side, k * 200 + 71);
    const c = stage.contact[k];
    c.position.x = S[side + "X"];
    c.material.opacity = .5 * clamp01((inv + cv) / unit0) * clamp01(S.drop * 2);
  });
  slabs.count = slabs.userData.mirror.count = stage.bands[0].count = stage.bands[1].count = n;

  let t = 0;
  const HEX = { sold: COLORS.tile, bad: COLORS.red, policy: COLORS.blue, missed: COLORS.empty };
  for (const side of ["a", "b"]) {
    const settled = Math.floor(side === "a" ? S.tilesA : S.tilesB);
    const fly = flying && flying[side] ? 1 : 0;
    for (let i = 0; i < settled + fly; i++) {
      const kind = paid[side][i]; if (!kind) continue;
      const s = tileSlot(side, i);
      d.rotation.set(0, 0, 0); d.scale.set(1, kind === "missed" ? .3 : 1, 1);
      if (i === settled) {
        const p = smooth(flying.p), from = flying[side];
        d.position.set(mix(from.x, s.x, p), mix(from.y, s.y, p) + Math.sin(p * Math.PI) * .55, mix(from.z, s.z, p));
        d.rotation.x = Math.sin(p * Math.PI) * -.5;
        const k = mix(from.s, 1, p); d.scale.set(k, kind === "missed" ? .3 : k, k);
      } else d.position.set(s.x, s.y, s.z);
      if (kind === "missed") d.position.y = .014; // an empty place, flat on the floor
      put(tiles, t++, HEX[kind]);
    }
  }
  if (S.grid > 0) gridKinds.forEach((kind, i) => {
    const a = outCubic(clamp01(S.grid * 2.2 - i * .017));
    if (a <= 0) return;
    const s = gridSlot(i);
    const flat = kind === "tie"; // both ended with nothing
    d.position.set(s.x, (flat ? .014 : .09) + (1 - a) * 3, s.z); d.rotation.set(0, 0, 0); d.scale.set(2.2 * a, flat ? .3 : 2.4, 2 * a);
    put(tiles, t++, flat ? COLORS.tie : kind === "owner" ? COLORS.blue : COLORS.tile);
  });
  tiles.count = tiles.userData.mirror.count = t;
  stage.strapColor.needsUpdate = true;
  for (const m of [slabs, tiles]) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  stage.renderer.render(stage.scene, stage.camera);
}

// Where a point in the scene lands on the page.
function toScreen(x, y, z) {
  const v = new T3.Vector3(x, y, z).project(stage.camera);
  return { x: (v.x + 1) / 2 * stage.w, y: (1 - v.y) / 2 * stage.h };
}
