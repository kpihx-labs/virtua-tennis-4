import * as T from 'three';

const box = new T.BoxGeometry(1, 1, 1);
const sphere = new T.SphereGeometry(1, 20, 12);
const limb = new T.CylinderGeometry(0.82, 1, 1, 10);
const upright = new T.Vector3(0, 1, 0);
const vector = values => new T.Vector3(...values);
const material = (color, options = {}) => new T.MeshStandardMaterial({ color, roughness: 0.88, ...options });

function mesh(parent, geometry, paint, x, y, z, sx, sy, sz) {
  const item = new T.Mesh(geometry, paint);
  item.position.set(x, y, z);
  item.scale.set(sx, sy, sz);
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function block(parent, paint, x, y, z, sx, sy, sz) {
  return mesh(parent, box, paint, x, y, z, sx, sy, sz);
}

function noise(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function texture(surface, grain, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const context = canvas.getContext('2d');
  const data = context.createImageData(256, 256);
  const random = noise(seed);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const index = (x + y * 256) * 4;
      const stripe = surface === 'grass' && y < 128 ? 18 : 0;
      const value = 252 - stripe - (10 + random() * 130) * grain;
      data.data.set([value, value, value, 255], index);
    }
  }
  context.putImageData(data, 0, 0);
  const result = new T.CanvasTexture(canvas);
  result.colorSpace = T.SRGBColorSpace;
  result.wrapS = result.wrapT = T.RepeatWrapping;
  result.anisotropy = 8;
  return result;
}

function setLimb(item, from, to, radius) {
  const a = vector(from);
  const b = vector(to);
  const delta = b.clone().sub(a);
  item.position.copy(a).lerp(b, 0.5);
  item.scale.set(radius, delta.length(), radius);
  item.quaternion.setFromUnitVectors(upright, delta.normalize());
}

function avatar(scene, kit, far) {
  const root = new T.Group();
  scene.add(root);
  const skin = material(far ? '#9a6240' : '#c98759');
  const shirt = material(kit);
  const shorts = material(far ? '#223c49' : '#302a28');
  const shoe = material('#fff2d6');
  const dark = material('#24231e');
  const make = paint => {
    const part = new T.Mesh(limb, paint);
    part.castShadow = true;
    root.add(part);
    return part;
  };
  const torso = make(shirt);
  const head = mesh(root, sphere, skin, 0, 1.65, 0, 0.133, 0.17, 0.126);
  head.castShadow = true;
  const cap = mesh(root, sphere, far ? dark : shoe, 0, 1.75, 0, 0.146, 0.09, 0.15);
  const visor = block(root, far ? dark : shoe, 0, 1.733, -0.105, 0.22, 0.027, 0.19);
  const legs = Array.from({ length: 2 }, () => [make(shorts), make(skin), make(shoe)]);
  const arms = Array.from({ length: 2 }, () => [make(shirt), make(skin)]);
  const racket = new T.Group();
  root.add(racket);
  const frame = new T.Mesh(new T.TorusGeometry(0.155, 0.017, 8, 28), material('#e0cb9e'));
  frame.position.y = 0.36;
  frame.scale.y = 1.26;
  racket.add(frame);
  block(racket, dark, 0, 0.117, 0, 0.036, 0.29, 0.035);
  for (let i = -3; i <= 3; i++) {
    const extent = Math.sqrt(1 - (i / 4.3) ** 2);
    block(racket, shoe, i * 0.033, 0.36, 0, 0.005, extent * 0.37, 0.004);
    block(racket, shoe, 0, 0.36 + i * 0.042, 0, extent * 0.29, 0.005, 0.004);
  }
  const marker = new T.Mesh(new T.RingGeometry(0.46, 0.49, 48), new T.MeshBasicMaterial({
    color: kit, transparent: true, opacity: far ? 0.24 : 0.9, side: T.DoubleSide, depthWrite: false,
  }));
  marker.rotation.x = -Math.PI / 2;
  marker.position.y = 0.018;
  root.add(marker);
  return { root, torso, head, cap, visor, legs, arms, racket };
}

function pose(model, { x, z, vx, vz, swing, gesture }, state, index, tickTime) {
  model.root.position.set(x, 0, z);
  model.root.rotation.y = (index === 0 ? 0 : Math.PI) + Math.max(-0.3, Math.min(0.3, -vx * 0.08));
  const moving = Math.min(1, Math.hypot(vx, vz) / 4);
  const stride = Math.sin(tickTime * 15) * 0.36 * moving;
  const toss = state.score.server === index && state.phase === 'toss' ? Math.min(1, state.phaseTime / 0.52) : 0;
  const hit = Math.sin(Math.min(1, swing / 0.38) * Math.PI);
  const lean = moving * 0.084;
  setLimb(model.torso, [0, 0.79, 0.03], [0, 1.49, -lean], 0.23);
  model.head.position.z = -lean;
  model.cap.position.z = -lean;
  model.visor.position.z = -lean - 0.105;
  for (const [i, parts] of model.legs.entries()) {
    const side = i ? 1 : -1;
    const foot = [side * (0.25 + 0.065 * moving), 0.072, side * stride + 0.055];
    const knee = [side * 0.18, 0.43 + Math.max(0, side * stride * 0.34), side * stride * 0.5 - 0.13];
    setLimb(parts[0], [side * 0.125, 0.88, 0.045], knee, 0.095);
    setLimb(parts[1], knee, foot, 0.066);
    setLimb(parts[2], foot, [foot[0], foot[1], foot[2] - 0.23], 0.088);
  }
  for (const [i, parts] of model.arms.entries()) {
    const side = i ? 1 : -1;
    const overhead = i === 1 && gesture === 'serve' ? hit : 0;
    const elbow = [side * (0.34 + hit * 0.11), 1.19 + overhead * 0.38 + (i === 0 ? toss * 0.34 : 0), i ? 0.02 : -0.144];
    const hand = [
      side * (0.27 + hit * (i ? 0.42 : 0.16)),
      1.16 + overhead * 0.77 + (i === 0 ? toss * 0.79 : 0) + (gesture === 'lob' ? hit * 0.27 : 0),
      -0.33 + (i ? 0.51 * toss - 0.34 * hit : 0),
    ];
    setLimb(parts[0], [side * 0.19, 1.44, -lean], elbow, 0.07);
    setLimb(parts[1], elbow, hand, 0.046);
    if (i === 1) {
      model.racket.position.set(...hand);
      model.racket.rotation.set(toss * 1.55 - hit * 0.75, hit * 1.3, -0.78 + overhead * 0.58 - hit * 0.9);
    }
  }
}

function signage(parent, label, colors, z) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 170;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, 1024, 170);
  context.strokeStyle = colors.accent;
  context.lineWidth = 3;
  context.strokeRect(96, 123, 832, 1);
  context.fillStyle = '#fff3de';
  context.font = '600 67px Georgia, serif';
  context.textAlign = 'center';
  context.fillText(label.toUpperCase().split('').join(' '), 512, 97, 850);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sign = new T.Mesh(new T.PlaneGeometry(10.3, 1.65), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
  sign.position.set(0, 0.95, z);
  parent.add(sign);
  return map;
}

function architecture(scene, court, settings, seed) {
  const group = new T.Group();
  scene.add(group);
  const { colors, length, widthDoubles: width } = court;
  const end = length / 2 + 5.2;
  const outer = width / 2 + 3.8;
  const stand = material(colors.stands);
  const wall = material(colors.wall);
  const trim = material('#cda887', { metalness: 0.23 });
  const shade = material('#131918');
  const edge = material(colors.accent);
  const floor = material('#5b5246');
  block(group, floor, 0, -0.18, 0, 115, 0.29, 105);
  block(group, wall, 0, 0.72, -end, outer * 2 + 0.4, 1.46, 0.26);
  block(group, trim, 0, 1.48, -end, outer * 2 + 0.4, 0.046, 0.38);
  for (const side of [-1, 1]) {
    block(group, wall, side * outer, 0.42, 0, 0.24, 0.84, end * 2);
    block(group, trim, side * outer, 0.86, 0, 0.3, 0.035, end * 2);
    for (let i = -4; i <= 4; i++) {
      block(group, trim, side * outer, 0.48, i * end / 4.2, 0.32, 0.96, 0.09);
    }
    const bench = side * (outer - 1.15);
    block(group, trim, bench, 0.45, 1.95, 0.54, 0.09, 2.45);
    block(group, wall, bench + side * 0.23, 0.69, 1.95, 0.08, 0.49, 2.45);
    for (const dz of [1.01, 2.9]) block(group, shade, bench, 0.23, dz, 0.38, 0.45, 0.12);
    const pole = side * (outer + 0.39);
    block(group, shade, pole, 3.4, -end + 4.3, 0.15, 6.8, 0.15);
    block(group, trim, pole, 6.83, -end + 4.3, 1.16, 0.29, 0.34);
    for (const n of [-0.38, 0, 0.38]) block(group, edge, pole + n, 6.82, -end + 4.48, 0.28, 0.14, 0.035);
  }

  const people = [];
  const random = noise(seed);
  for (let row = 0; row < 7; row++) {
    const y = 1.23 + row * 0.54;
    const z = -end - 0.65 - row * 0.81;
    block(group, stand, 0, y - 0.26, z, outer * 2.6, 0.54, 0.87);
    block(group, trim, 0, y - 0.04, z + 0.41, outer * 2.6, 0.032, 0.03);
    for (const side of [-1, 1]) {
      block(group, stand, side * (outer + 0.54 + row * 0.77), y - 0.55, -4.6, 0.82, 0.54, end * 1.42);
    }
    for (let seat = -25; seat <= 25; seat++) {
      if (Math.abs(seat) % 12 <= 1 || random() < 0.24) continue;
      people.push([seat * 0.45, y + 0.3, z, random(), random()]);
    }
    for (let seat = -20; seat <= 12; seat++) {
      for (const side of [-1, 1]) {
        if (seat % 9 === 0 || random() < 0.29) continue;
        people.push([side * (outer + 0.6 + row * 0.77), y + 0.04, seat * 0.62 - 3.2, random(), random()]);
      }
    }
  }
  if (settings.crowd) {
    const crowdPaint = material('#ffffff');
    const body = new T.IcosahedronGeometry(1, 0);
    const tops = new T.InstancedMesh(body, crowdPaint, people.length);
    const heads = new T.InstancedMesh(body, crowdPaint, people.length);
    const transform = new T.Object3D();
    const palette = ['#e7d5ac', '#8e5446', '#706c51', '#9c9b8a', '#2f4740', '#b57b4e', '#455762', '#bbb298'];
    for (const [i, [x, y, z, pick, variance]] of people.entries()) {
      transform.position.set(x, y, z);
      transform.scale.set(0.16 + variance * 0.04, 0.28, 0.135);
      transform.updateMatrix();
      tops.setMatrixAt(i, transform.matrix);
      tops.setColorAt(i, new T.Color(palette[Math.floor(pick * palette.length)]));
      transform.position.y += 0.32;
      transform.scale.set(0.092, 0.113, 0.09);
      transform.updateMatrix();
      heads.setMatrixAt(i, transform.matrix);
      heads.setColorAt(i, new T.Color(variance < 0.48 ? '#a86948' : '#dfb38c'));
    }
    group.add(tops, heads);
  }
  // Clusters at different heights break the stadium silhouette.
  const greens = ['#303a2b', '#4d5034', '#676343', '#404833'].map(value => material(value));
  const foliage = new T.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 38; i++) {
    const x = (random() - 0.5) * 77;
    const z = -end - 7 - random() * 23;
    const size = 0.8 + random() * 3.7;
    mesh(group, foliage, greens[i % greens.length], x, 2 + size * 0.62, z, size, size * 1.27, size);
  }
  return signage(group, court.name, colors, -end + 0.145);
}

function playingArea(scene, court, grain, seed) {
  const { length, widthDoubles: doubles, widthSingles: singles, colors, serviceLine, netHeight } = court;
  const outMap = texture(court.surface, grain, seed);
  const courtMap = texture(court.surface, grain, seed + 1);
  outMap.repeat.set(9, court.surface === 'grass' ? 8 : 13);
  courtMap.repeat.set(5, court.surface === 'grass' ? 6 : 9);
  const out = material(colors.out, { map: outMap });
  const playing = material(colors.playing, { map: courtMap });
  const line = material(colors.line);
  const net = material('#272b27');
  const tape = material('#ebe0ca');
  const post = material('#323331', { metalness: 0.23 });
  const w = doubles + 0.95;
  block(scene, out, 0, -0.045, 0, doubles + 7.6, 0.09, length + 10.1);
  block(scene, playing, 0, -0.025, 0, doubles + 0.075, 0.06, length + 0.075);
  for (const x of [-doubles / 2, -singles / 2, singles / 2, doubles / 2]) {
    block(scene, line, x, 0.009, 0, 0.052, 0.009, length);
  }
  for (const z of [-length / 2, -serviceLine, serviceLine, length / 2]) {
    block(scene, line, 0, 0.009, z, Math.abs(z) === serviceLine ? singles : doubles, 0.009, 0.062);
  }
  block(scene, line, 0, 0.009, 0, 0.051, 0.009, serviceLine * 2);
  for (const side of [-1, 1]) {
    block(scene, line, 0, 0.009, side * (length / 2 - 0.11), 0.052, 0.009, 0.23);
    block(scene, post, side * w / 2, netHeight * 0.51, 0, 0.12, netHeight * 1.15, 0.14).castShadow = true;
    block(scene, tape, side * w / 2, netHeight * 1.095, 0, 0.14, 0.043, 0.15);
  }
  const segments = 72;
  const grid = [];
  const top = x => netHeight + 0.093 * (x / (w / 2)) ** 2;
  for (let i = 0; i <= segments; i++) {
    const x = i / segments * w - w / 2;
    grid.push(x, 0.035, 0, x, top(x), 0);
    if (i === segments) continue;
    const next = x + w / segments;
    const cap = block(scene, tape, (x + next) / 2, (top(x) + top(next)) / 2, 0, w / segments + 0.013, 0.048, 0.04);
    cap.rotation.z = Math.atan2(top(next) - top(x), next - x);
    for (let j = 0; j < 11; j++) {
      const t = j / 11;
      grid.push(x, 0.035 + t * (top(x) - 0.035), 0, next, 0.035 + t * (top(next) - 0.035), 0);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(grid, 3));
  scene.add(new T.LineSegments(geometry, new T.LineBasicMaterial({ color: '#24231f', transparent: true, opacity: 0.74 })));
  block(scene, net, 0, 0.045, 0, w, 0.026, 0.02);
  return [outMap, courtMap];
}

export class CourtView {
  constructor(canvas, display) {
    this.canvas = canvas;
    this.display = display;
    const { canvas: settings, scene } = display;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: settings.antialias, alpha: false });
    this.renderer.shadowMap.enabled = scene.shadow;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.17;
    this.camera = new T.PerspectiveCamera(display.camera.fovDegrees, 1, 0.15, 180);
    this.focus = new T.Vector3();
  }

  setCourt(court, seed, ballRadius) {
    if (this.world) {
      const geometries = new Set();
      const materials = new Set();
      this.world.traverse(item => {
        if (item.geometry && ![box, sphere, limb].includes(item.geometry)) geometries.add(item.geometry);
        if (item.material) materials.add(item.material);
        if (item.shadow) item.shadow.dispose();
        if (item.isInstancedMesh) item.dispose();
      });
      geometries.forEach(item => item.dispose());
      materials.forEach(item => item.dispose());
      this.maps.forEach(item => item.dispose());
    }
    const settings = this.display.scene;
    const scene = new T.Scene();
    scene.background = new T.Color(settings.sky);
    scene.fog = new T.FogExp2(settings.fog, 0.017);
    const sun = new T.DirectionalLight(settings.sun, settings.lightIntensity);
    sun.position.set(-16, 24, 9);
    sun.castShadow = settings.shadow;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -23, right: 23, top: 24, bottom: -24, near: 2, far: 68 });
    sun.shadow.normalBias = 0.025;
    scene.add(sun, new T.HemisphereLight('#fff2db', settings.ambient, 1.85));
    this.maps = [architecture(scene, court, settings, seed), ...playingArea(scene, court, settings.grain, seed)];
    this.models = settings.kits.map((kit, i) => avatar(scene, kit, i === 1));
    this.ball = mesh(scene, sphere, material(settings.ball, { emissive: settings.ball, emissiveIntensity: 0.34 }),
      0, 1, 0, ballRadius * 2.6, ballRadius * 2.6, ballRadius * 2.6);
    this.ball.castShadow = true;
    this.ballShadow = new T.Mesh(new T.CircleGeometry(0.115, 16), new T.MeshBasicMaterial({
      color: '#20170f', opacity: 0.47, transparent: true, depthWrite: false,
    }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    scene.add(this.ballShadow);
    this.world = scene;
    this.drawnTick = null;
    this.focus.set(0, 0.3, this.display.camera.targetZ);
  }

  render(state, step, alpha, previous, frozen) {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (!width || !height) return;
    const resized = width !== this.width || height !== this.height;
    if (!resized && frozen && state.tick === this.drawnTick && this.wasFrozen) return;
    this.drawnTick = state.tick;
    this.wasFrozen = frozen;
    if (resized) {
      this.width = width;
      this.height = height;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.display.canvas.pixelRatioCap));
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
    const camera = this.display.camera;
    const narrow = Math.max(0, 1.4 - width / height);
    this.camera.position.set(0.85, camera.height + narrow * 3, camera.distance + narrow * 4);
    const targetX = camera.followBall && state.phase === 'rally' ? state.ball.x * 0.055 : 0;
    if (!frozen) this.focus.x += (targetX - this.focus.x) * camera.smoothing;
    this.camera.lookAt(this.focus);
    const between = (from, to) => from + (to - from) * alpha;
    for (const [i, player] of state.players.entries()) {
      const old = previous.players[i];
      pose(this.models[i], { ...player, x: between(old.x, player.x), z: between(old.z, player.z) },
        state, i, state.tick * step);
    }
    const ball = state.ball;
    this.ball.position.set(between(previous.ball.x, ball.x), between(previous.ball.y, ball.y), between(previous.ball.z, ball.z));
    this.ballShadow.position.set(this.ball.position.x, 0.023, this.ball.position.z);
    this.renderer.render(this.world, this.camera);
  }
}
