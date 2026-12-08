// The 3D game table on the home page. A live market sits in the middle; five seats call Yes or No each round.
import * as THREE from 'three';

const SEATS = [
  { name: 'You', color: 0xf97316 },
  { name: 'Player A', color: 0x3b82f6 },
  { name: 'Careful AI', color: 0x14b8a6, ai: 'careful' },
  { name: 'Bold AI', color: 0xef4444, ai: 'bold' },
  { name: 'Player B', color: 0xa855f7 },
];

function textTexture(draw, w = 512, h = 256) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return { c, t, redraw: () => { const g = c.getContext('2d'); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; } };
}

function wrap(g, text, max, maxLines) {
  const words = String(text).split(/\s+/), lines = [];
  let line = '';
  for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (g.measureText(t).width > max && line) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
  return lines;
}

function mount(box, getMarket) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  box.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 7.2, 9.5); camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x30261c, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(4, 10, 6); scene.add(sun);

  const world = new THREE.Group(); scene.add(world);
  const felt = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 0.3, 64), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9 }));
  world.add(felt);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(4.05, 0.2, 16, 96), new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.5 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.15; world.add(rim);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 2, 32), new THREE.MeshStandardMaterial({ color: 0x3f2a17 }));
  base.position.y = -1.15; world.add(base);

  // The market card in the middle.
  let market = null, result = null;
  const center = textTexture((g, w, h) => {
    g.fillStyle = 'rgba(255,250,240,0.96)'; g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 28); g.fill();
    g.fillStyle = '#1f2937'; g.textAlign = 'center';
    g.font = '600 30px system-ui, sans-serif';
    const lines = wrap(g, market ? market.title : 'Finding a live market…', w - 60, 2);
    lines.forEach((l, i) => g.fillText(l, w / 2, 58 + i * 36));
    if (market) {
      g.font = '800 84px system-ui, sans-serif'; g.fillStyle = result ? (result === 'yes' ? '#15803d' : '#b91c1c') : '#ea580c';
      g.fillText(result ? `${result === 'yes' ? 'Yes' : 'No'} ahead` : `${Math.round(market.yes * 100)}%`, w / 2, 190);
      g.font = '500 24px system-ui, sans-serif'; g.fillStyle = '#6b7280';
      g.fillText(result ? `${Math.round(market.yes * 100)}% chance of Yes` : 'chance of Yes, live', w / 2, 228);
    }
  });
  center.redraw();
  const card = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshBasicMaterial({ map: center.t, transparent: true }));
  card.position.y = 1.9; scene.add(card);

  // Seats.
  const seats = SEATS.map((s, i) => {
    const a = (i / SEATS.length) * Math.PI * 2 + Math.PI / 2;
    const pos = new THREE.Vector3(Math.cos(a) * 4.9, 0, Math.sin(a) * 4.9);
    const g = new THREE.Group(); g.position.copy(pos); world.add(g);
    const mat = new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.4, emissive: s.color, emissiveIntensity: 0 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.5, 8, 16), mat); body.position.y = 0.7; g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), mat); head.position.y = 1.55; g.add(head);
    const label = textTexture((c, w, h) => {
      c.font = '700 44px system-ui, sans-serif'; c.textAlign = 'center';
      const tw = c.measureText(s.name).width + 48;
      c.fillStyle = 'rgba(17,24,39,0.85)'; c.beginPath(); c.roundRect((w - tw) / 2, 10, tw, 64, 32); c.fill();
      c.fillStyle = '#fff'; c.fillText(s.name, w / 2, 58);
    }, 512, 84);
    label.redraw();
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: label.t, depthTest: false }));
    tag.scale.set(2.8, 0.46, 1); tag.position.y = 2.25; g.add(tag);
    return { ...s, pos, mat, chip: null };
  });

  const chipGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.12, 32);
  const chipMat = { yes: new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.35 }), no: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }) };
  const chipLabel = (side) => { const t = textTexture((g, w, h) => { g.fillStyle = '#fff'; g.font = '800 120px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(side === 'yes' ? 'YES' : 'NO', w / 2, h / 2); }, 256, 256); t.redraw(); return t.t; };
  const chipTop = { yes: chipLabel('yes'), no: chipLabel('no') };

  const tweens = [];
  const tween = (ms, fn, done) => tweens.push({ t0: performance.now(), ms, fn, done });

  function call(seat, side, delay) {
    setTimeout(() => {
      const chip = new THREE.Mesh(chipGeo, chipMat[side]);
      const top = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32), new THREE.MeshBasicMaterial({ map: chipTop[side], transparent: true }));
      top.rotation.x = -Math.PI / 2; top.position.y = 0.065; chip.add(top);
      const from = seat.pos.clone().multiplyScalar(0.95).setY(0.25), to = seat.pos.clone().multiplyScalar(0.55).setY(0.22);
      chip.position.copy(from); world.add(chip); seat.chip = { mesh: chip, side };
      tween(700, (k) => { const e = 1 - (1 - k) ** 3; chip.position.lerpVectors(from, to, e); chip.position.y += Math.sin(k * Math.PI) * 0.6; chip.rotation.y = e * Math.PI * 2; });
    }, delay);
  }

  let timers = [];
  function round() {
    timers.forEach(clearTimeout); timers = [];
    const m = getMarket();
    if (m) market = m;
    result = null; center.redraw();
    for (const s of seats) { if (s.chip) world.remove(s.chip.mesh); s.chip = null; s.mat.emissiveIntensity = 0; }
    if (!market) { timers.push(setTimeout(round, 2000)); return; }
    const fav = market.yes >= 0.5 ? 'yes' : 'no', dog = fav === 'yes' ? 'no' : 'yes';
    seats.forEach((s, i) => call(s, s.ai === 'careful' ? fav : s.ai === 'bold' ? dog : Math.random() < market.yes ? 'yes' : 'no', 600 + i * 650));
    timers.push(setTimeout(() => {
      // The side the live chance favors right now lights up.
      result = market.yes >= 0.5 ? 'yes' : 'no'; center.redraw();
      for (const s of seats) if (s.chip && s.chip.side === result) tween(600, (k) => { s.mat.emissiveIntensity = 0.55 * k; });
    }, 600 + seats.length * 650 + 1200));
    timers.push(setTimeout(round, 600 + seats.length * 650 + 5200));
  }

  // Drag to spin, slow turn otherwise.
  let spin = reduce ? 0 : 0.0025, drag = null, vel = 0;
  const el = renderer.domElement;
  el.style.touchAction = 'pan-y'; el.style.cursor = 'grab';
  el.addEventListener('pointerdown', (e) => { drag = e.clientX; vel = 0; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; });
  el.addEventListener('pointermove', (e) => { if (drag == null) return; const dx = e.clientX - drag; drag = e.clientX; world.rotation.y += dx * 0.01; vel = dx * 0.01; });
  const up = () => { drag = null; el.style.cursor = 'grab'; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);

  const resize = () => {
    const w = box.clientWidth, h = box.clientHeight, narrow = w < 560;
    renderer.setSize(w, h, false); camera.aspect = w / h;
    camera.fov = narrow ? 50 : 34;
    camera.position.set(0, narrow ? 7.5 : 6.2, narrow ? 10.8 : 10.5); camera.lookAt(0, 0.6, 0); camera.updateProjectionMatrix();
    card.quaternion.copy(camera.quaternion); card.scale.setScalar(narrow ? 1.05 : 0.85);
  };
  const ro = new ResizeObserver(resize); ro.observe(box); resize();

  let visible = true, raf = 0, alive = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(box);
  const frame = () => {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) return;
    const now = performance.now();
    for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i], k = Math.min(1, (now - tw.t0) / tw.ms); tw.fn(k); if (k >= 1) tweens.splice(i, 1); }
    if (drag == null) { vel *= 0.94; world.rotation.y += spin + vel; }
    // Live chance between rounds.
    const m = getMarket(); if (m && !result && market && m.ticker === market.ticker && m.yes !== market.yes) { market = m; center.redraw(); }
    renderer.render(scene, camera);
  };
  round(); frame();
  return () => { alive = false; cancelAnimationFrame(raf); timers.forEach(clearTimeout); ro.disconnect(); io.disconnect(); renderer.dispose(); renderer.domElement.remove(); };
}

window.clueTable = { mount };
