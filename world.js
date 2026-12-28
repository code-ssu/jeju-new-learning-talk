// 제주 섬 하나를 만들고, 장마다 카메라가 섬의 다른 장소로 날아갑니다.
window.World = (function () {
  const canvas = document.getElementById('scene');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) {
    return null;
  }
  const T = THREE;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.5, 900);
  scene.fog = new T.Fog(0xd3e8ee, 130, 430);

  // 같은 모양이 매번 나오도록 고정된 난수
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const clamp01 = v => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const mat = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: 0.9, flatShading: true }, o));
  const C = { basalt: 0x3b4246, leaf: 0x3f7d4a, trunk: 0x6b4a34, orange: 0xf28a1c, wall: 0xf4f1e8, roof: 0xd8622b, water: 0x3f9db3, white: 0xffffff, yellow: 0xf5c93a, teal: 0x1f7a8c, skin: 0xf0c9a4 };

  function mesh(geo, color, parent, x, y, z, o) {
    const m = new T.Mesh(geo, color.isMaterial ? color : mat(color, o));
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // ---------- 하늘, 빛 ----------
  const skyU = { top: { value: new T.Color() }, low: { value: new T.Color() } };
  const sky = new T.Mesh(new T.SphereGeometry(700, 24, 16), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 top;uniform vec3 low;varying float h;void main(){gl_FragColor=vec4(mix(low,top,smoothstep(0.,.45,h)),1.);\n#include <colorspace_fragment>\n}'
  }));
  scene.add(sky);
  const hemi = new T.HemisphereLight(0xffffff, 0x8aa07a, 1.6);
  const sun = new T.DirectionalLight(0xfff1d8, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  // ---------- 섬 ----------
  const A = 85, B = 60;
  function height(x, z) {
    const r = Math.hypot(x / A, z / B) + 0.03 * Math.sin(Math.atan2(z, x) * 7) + 0.02 * Math.sin(Math.atan2(z, x) * 13);
    const d = Math.hypot(x / 1.35, z);
    let h = -2.5 + 3.7 * smooth(1.02, 0.88, r);
    h += 23 * Math.exp(-Math.pow(d / 17, 2)) - 5 * Math.exp(-Math.pow(d / 4, 2));
    for (const [ox, oz, oh, or] of [[-34, 6, 5, 6], [36, 2, 5.5, 6], [-20, -30, 5, 7], [28, -28, 5, 7], [-58, -8, 4, 5], [60, -8, 4.5, 5]])
      h += oh * Math.exp(-Math.pow(Math.hypot(x - ox, z - oz) / or, 2));
    return h;
  }
  let land;
  {
    let g = new T.PlaneGeometry(200, 150, 130, 98).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
    g = g.toNonIndexed();
    const q = g.attributes.position, col = new Float32Array(q.count * 3), c = new T.Color();
    for (let i = 0; i < q.count; i += 6) {
      // 네모 한 칸(삼각형 두 개)마다 같은 색
      let y = 0;
      for (let k = 0; k < 6; k++) y += q.getY(i + k) / 6;
      const x = q.getX(i), z = q.getZ(i);
      const field = Math.sin(x * 0.23 + 1) * Math.sin(z * 0.31);
      c.set(y < 0.55 ? 0x4b5256 : y < 1.0 ? 0xe5d6ab : y > 17 ? 0x8d8f86 : y > 9 ? 0x4f8455 : field > 0.62 && y < 2 ? 0xf0cf4a : 0x8dbb62);
      c.offsetHSL(0, 0, (rnd() - 0.5) * 0.035);
      for (let k = 0; k < 6; k++) c.toArray(col, (i + k) * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.computeVertexNormals();
    land = new T.Mesh(g, mat(0xffffff, { vertexColors: true }));
    land.receiveShadow = true;
    land.castShadow = true;
    scene.add(land);
  }
  const sea = new T.Mesh(new T.PlaneGeometry(1400, 1400, 90, 90).rotateX(-Math.PI / 2), mat(C.water, { roughness: 0.45 }));
  sea.position.y = 0.1;
  scene.add(sea);
  const seaBase = Float32Array.from(sea.geometry.attributes.position.array);

  // ---------- 장소: 해안을 따라 다섯 곳. 로컬 +z가 바다(카메라) 쪽 ----------
  const place = {};
  [[2, -60], [3, -30], [4, 0], [5, 30], [6, 60]].forEach(([n, deg]) => {
    const a = deg * Math.PI / 180, x = A * 0.72 * Math.sin(a), z = B * 0.72 * Math.cos(a), g = new T.Group();
    g.position.set(x, 1.22, z);
    g.rotation.y = Math.atan2(x, z);
    scene.add(g);
    g.updateMatrixWorld();
    place[n] = g;
  });

  // ---------- 부품 ----------
  function person(parent, x, z, color, s, y) {
    const g = new T.Group();
    mesh(new T.CylinderGeometry(0.2, 0.42, 1.1, 8), color, g, 0, 0.55, 0);
    mesh(new T.IcosahedronGeometry(0.34, 1), C.skin, g, 0, 1.42, 0);
    mesh(new T.SphereGeometry(0.37, 9, 6, 0, 6.3, 0, 1.45), 0x2d2622, g, 0, 1.47, -0.03);
    g.scale.setScalar(s || 1);
    g.position.set(x, y || 0, z);
    parent.add(g);
    return g;
  }
  const winMat = mat(0x6fa6b5, { emissive: 0xffc566, emissiveIntensity: 0 });
  function school(parent, x, z, s) {
    const g = new T.Group();
    mesh(new T.BoxGeometry(5.4, 2.2, 2), C.wall, g, 0, 1.1, 0);
    mesh(new T.BoxGeometry(5.8, 0.3, 2.4), C.roof, g, 0, 2.3, 0);
    mesh(new T.BoxGeometry(1.5, 3, 2.5), C.wall, g, 0, 1.5, 0.05);
    mesh(new T.ConeGeometry(1.35, 0.9, 4).rotateY(Math.PI / 4), C.roof, g, 0, 3.45, 0.05);
    mesh(new T.CylinderGeometry(0.36, 0.36, 0.08, 16).rotateX(Math.PI / 2), C.white, g, 0, 2.4, 1.33);
    mesh(new T.BoxGeometry(0.7, 1.1, 0.1), C.teal, g, 0, 0.55, 1.32);
    for (const wx of [-2.1, -1.25, 1.25, 2.1]) for (const wy of [0.7, 1.6]) mesh(new T.BoxGeometry(0.55, 0.5, 0.08), winMat, g, wx, wy, 1.01);
    g.scale.setScalar(s);
    g.position.set(x, 0, z);
    parent.add(g);
    return g;
  }
  function question(parent, s, color) {
    const g = new T.Group();
    class Q extends T.Curve {
      getPoint(t) {
        const arc = 0.78;
        if (t < arc) { const a = Math.PI * (1.02 - (t / arc) * 1.42); return new T.Vector3(Math.cos(a) * 1.35, 4.4 + Math.sin(a) * 1.35, 0); }
        const a = Math.PI * -0.4, k = (t - arc) / (1 - arc), x0 = Math.cos(a) * 1.35, y0 = 4.4 + Math.sin(a) * 1.35;
        return new T.Vector3(x0 * (1 - k) * (1 - k), y0 - k * 1.15, 0);
      }
    }
    const m = mat(color, { flatShading: false, roughness: 0.5, emissive: color, emissiveIntensity: 0.12 });
    mesh(new T.TubeGeometry(new Q(), 60, 0.42, 14), m, g);
    mesh(new T.SphereGeometry(0.42, 16, 12), m, g, new Q().getPoint(0).x, new Q().getPoint(0).y, 0);
    mesh(new T.SphereGeometry(0.42, 16, 12), m, g, 0, new Q().getPoint(1).y, 0);
    mesh(new T.SphereGeometry(0.56, 18, 14), m, g, 0, 0.75, 0);
    g.scale.setScalar(s);
    parent.add(g);
    return g;
  }
  function tree(parent, x, z, s) {
    const g = new T.Group();
    mesh(new T.CylinderGeometry(0.15, 0.25, 1, 6), C.trunk, g, 0, 0.5, 0);
    mesh(new T.IcosahedronGeometry(1, 1), C.leaf, g, 0, 1.7, 0);
    for (let i = 0; i < 7; i++) {
      const a = rnd() * 6.3, e = rnd() * 1.6 - 0.5;
      mesh(new T.IcosahedronGeometry(0.15, 0), C.orange, g, Math.cos(a) * Math.cos(e), 1.7 + Math.sin(e), Math.sin(a) * Math.cos(e));
    }
    g.scale.setScalar(s);
    g.position.set(x, height(x, z) - 0.05, z);
    parent.add(g);
  }
  function rock(parent, x, y, z, r) {
    const m = mesh(new T.DodecahedronGeometry(r, 0), C.basalt, parent, x, y, z);
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.scale.y = 0.8;
    return m;
  }
  const inPlace = (x, z, r) => Object.values(place).some(g => Math.hypot(g.position.x - x, g.position.z - z) < r);

  // 섬 전체에 감귤나무
  for (let i = 0, n = 0; i < 900 && n < 85; i++) {
    const x = (rnd() - 0.5) * 160, z = (rnd() - 0.5) * 112, y = height(x, z);
    if (y < 1.1 || y > 7 || inPlace(x, z, 13)) continue;
    tree(scene, x, z, 0.9 + rnd() * 0.8);
    n++;
  }
  // 바닷가 풍력발전기
  const blades = [];
  [[-72, 10], [-78, -4], [-74, -18], [74, -16]].forEach(([x, z]) => {
    const y = Math.max(0, height(x, z));
    mesh(new T.CylinderGeometry(0.2, 0.4, 11, 8), C.white, scene, x, y + 5.5, z);
    const b = new T.Group();
    for (let k = 0; k < 3; k++) {
      const p = new T.Group();
      mesh(new T.BoxGeometry(0.35, 4.6, 0.1), C.white, p, 0, 2.3, 0);
      p.rotation.z = k * 2.094;
      b.add(p);
    }
    b.position.set(x, y + 11, z + 0.5);
    scene.add(b);
    blades.push(b);
  });

  // ---------- 2장: 새학력 나무 ----------
  {
    const g = place[2];
    mesh(new T.CylinderGeometry(0.5, 0.95, 4, 9), C.trunk, g, 0, 2, 0);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283 + 0.2, L = 2.6 + rnd() * 1.4, v = (r, y) => new T.Vector3(Math.cos(a + r * 0.06) * r, y, Math.sin(a + r * 0.06) * r);
      mesh(new T.TubeGeometry(new T.CatmullRomCurve3([v(0.3, 1.2), v(1, 0.45), v(L * 0.65, 0.22), v(L, -0.2)]), 14, 0.24, 7), C.trunk, g);
    }
    [[0, 6.3, 0, 2.3], [-1.9, 5.3, 0.3, 1.7], [1.9, 5.3, 0.2, 1.8], [0.2, 5, 1.5, 1.6], [0, 5.4, -1.6, 1.7]].forEach(([x, y, z, r]) => {
      mesh(new T.IcosahedronGeometry(r, 1), C.leaf, g, x, y, z);
      for (let i = 0; i < 8; i++) {
        const a = rnd() * Math.PI, e = rnd() * 1.7 - 0.7;
        mesh(new T.IcosahedronGeometry(0.27, 1), C.orange, g, x + Math.cos(a) * Math.cos(e) * r, y + Math.sin(e) * r, z + Math.sin(a) * Math.cos(e) * r);
      }
    });
    person(g, -3.6, 2.6, C.yellow, 0.9);
    person(g, -4.6, 1.8, C.teal, 0.9);
  }

  function pond(g, rx, rz) {
    const m = mesh(new T.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat(C.water, { roughness: 0.35 }), g, 0, 0.12, 0);
    m.scale.set(rx, 1, rz);
    m.castShadow = false;
    for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283; rock(g, Math.cos(a) * rx, 0.12, Math.sin(a) * rz, 0.26 + rnd() * 0.22); }
  }
  // ---------- 3장: 돌이 빠진 징검다리 ----------
  {
    const g = place[3];
    pond(g, 3.9, 3);
    mesh(new T.CylinderGeometry(0.1, 0.1, 2.4, 6), C.trunk, g, -5.3, 1.2, 0);
    mesh(new T.CylinderGeometry(0.1, 0.1, 2.4, 6), C.trunk, g, -3.9, 1.2, 0);
    mesh(new T.BoxGeometry(2.1, 1.3, 0.14), C.wall, g, -4.6, 2.2, 0.1);
    for (let i = 0; i < 3; i++) mesh(new T.BoxGeometry(1.5 - i * 0.25, 0.1, 0.05), C.basalt, g, -4.6 - i * 0.12, 2.5 - i * 0.28, 0.2);
    mesh(new T.CylinderGeometry(0.7, 0.8, 0.45, 9), C.basalt, g, -2.5, 0.25, 0.3);
    person(g, -2.5, 0.3, C.yellow, 0.85, 0.47);
    for (const x of [-0.8, 0.9, 2.5]) {
      const ring = mesh(new T.TorusGeometry(0.66, 0.05, 6, 24).rotateX(Math.PI / 2), C.white, g, x, 0.16, 0.3);
      ring.castShadow = false;
    }
    school(g, 5.4, -1.2, 0.95).rotation.y = -0.35;
  }

  // ---------- 4장: 네 개의 징검돌 ----------
  let hopper;
  const stones = [-7.5, -2.5, 2.5, 7.5];
  {
    const g = place[4];
    pond(g, 11.2, 3.4);
    stones.forEach(x => mesh(new T.CylinderGeometry(1.7, 1.9, 0.7, 11), 0x59636a, g, x, 0.35, 0));
    // 숙의: 둥근 탁자와 사람들
    mesh(new T.CylinderGeometry(0.55, 0.45, 0.6, 14), C.orange, g, -7.5, 1, -0.2);
    [0.3, 1.5, 2.8, 4, 5.3].forEach((a, i) => person(g, -7.5 + Math.cos(a) * 1.15, -0.2 - Math.sin(a) * 0.95, [C.teal, C.yellow, C.roof, C.leaf, C.wall][i], 0.75, 0.7));
    // 교육과정: 펼친 책
    const book = new T.Group();
    for (const s of [-1, 1]) {
      const c = mesh(new T.BoxGeometry(1.4, 0.12, 1.9), C.teal, book, s * 0.68, 0, 0); c.rotation.z = s * 0.2;
      const p = mesh(new T.BoxGeometry(1.25, 0.2, 1.7), C.white, book, s * 0.66, 0.14, 0); p.rotation.z = s * 0.2;
      for (let i = 0; i < 4; i++) { const l = mesh(new T.BoxGeometry(0.85, 0.03, 0.09), 0x7d8f96, book, s * 0.66, 0.26, -0.55 + i * 0.36); l.rotation.z = s * 0.2; }
    }
    book.position.set(-2.5, 1.7, -0.2);
    book.rotation.x = 0.75;
    g.add(book);
    // 수업: 물음표
    question(g, 0.46, C.orange).position.set(2.5, 0.5, -0.2);
    // 평가: 답안지와 연필
    const paper = mesh(new T.BoxGeometry(1.7, 2.2, 0.1), C.white, g, 7.3, 1.8, -0.3);
    paper.rotation.x = -0.15;
    for (let i = 0; i < 5; i++) mesh(new T.BoxGeometry(i === 4 ? 0.7 : 1.2, 0.08, 0.05), 0x7d8f96, g, i === 4 ? 7.05 : 7.3, 2.5 - i * 0.32, -0.32 + i * 0.05);
    const pen = new T.Group();
    mesh(new T.CylinderGeometry(0.15, 0.15, 1.7, 6), C.yellow, pen, 0, 1.2, 0);
    mesh(new T.ConeGeometry(0.15, 0.35, 6).rotateX(Math.PI), C.skin, pen, 0, 0.18, 0);
    pen.position.set(7.9, 1.2, 0.3);
    pen.rotation.z = -0.5;
    g.add(pen);
    hopper = person(g, -7.5, 1.15, C.yellow, 0.95, 0.7);
  }

  // ---------- 5장: 질문과 아이들 ----------
  let bigQ;
  const kids = [];
  {
    const g = place[5];
    mesh(new T.CylinderGeometry(3.6, 3.9, 0.35, 24), 0xe5d6ab, g, 0, 0.1, 0);
    bigQ = question(g, 1.25, C.orange);
    bigQ.position.y = 0.3;
    [[-2.9, 1.5, C.yellow, 0.95], [-1.4, 2.7, C.teal, 1.1], [1.5, 2.7, C.roof, 1.25], [3, 1.4, C.leaf, 1.05], [-3.3, -0.6, C.wall, 1.2], [3.4, -0.8, C.teal, 0.95]].forEach(k => kids.push(person(g, k[0], k[1], k[2], k[3], 0.25)));
  }

  // ---------- 6장: 중간 리더와 학습공동체 ----------
  const walkers = [];
  {
    const g = place[6];
    school(g, 0, -3.4, 1.35);
    // 깃발을 든 리더와 뒤따르는 교사들
    const lead = person(g, -4.1, 0.8, C.roof, 1.25);
    mesh(new T.CylinderGeometry(0.05, 0.05, 3, 6), C.trunk, lead, 0.5, 1.5, 0);
    mesh(new T.BoxGeometry(1.1, 0.65, 0.06), C.orange, lead, 1.05, 2.65, 0);
    walkers.push(lead);
    [[-5.6, 1.2, C.teal], [-6.8, 0.4, C.yellow], [-7.9, 1.2, C.leaf], [-6.2, -0.7, C.wall]].forEach(p => walkers.push(person(g, p[0], p[1], p[2], 1.05)));
    // 둘러앉은 교사들
    mesh(new T.CylinderGeometry(1.25, 1.1, 0.75, 18), C.trunk, g, 6, 0.4, 0.4);
    for (let i = 0; i < 4; i++) mesh(new T.BoxGeometry(0.5, 0.06, 0.65), i % 2 ? C.white : C.yellow, g, 6 + Math.cos(i * 1.57 + 0.5) * 0.7, 0.81, 0.4 + Math.sin(i * 1.57 + 0.5) * 0.7).rotation.y = i;
    [0.2, 1.05, 2.1, 2.95, 4.0, 5.4].forEach((a, i) => person(g, 6 + Math.cos(a) * 2, 0.4 - Math.sin(a) * 1.75, [C.teal, C.roof, C.wall, C.yellow, C.leaf, C.orange][i], 1.05));
  }

  // ---------- 7장: 섬으로 번지는 불빛 ----------
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.25, 'rgba(255,190,90,.6)'); r.addColorStop(1, 'rgba(255,150,40,0)');
    x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  })();
  const lights = [], origin = place[5].position.clone().setY(15);
  function glow(x, y, z, size) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0.75, fog: false }));
    s.position.set(x, y, z);
    s.visible = false;
    s.userData.size = size;
    scene.add(s);
    return s;
  }
  const originGlow = glow(origin.x - 3, 9, origin.z - 7, 34);
  originGlow.material.depthTest = true; // 물음표 뒤에서 비추는 빛
  originGlow.material.opacity = 0.55;
  for (let i = 0, spots = []; i < 3000 && spots.length < 24; i++) {
    const x = (rnd() - 0.5) * 156, z = (rnd() - 0.45) * 108, y = height(x, z);
    if (y < 1.1 || y > 4 || (z < 0 && Math.abs(x) < 32) || inPlace(x, z, 18) || spots.some(p => Math.hypot(p[0] - x, p[1] - z) < 11)) continue;
    spots.push([x, z]);
    const s = school(scene, x, z, 0.75);
    s.position.y = y - 0.1;
    s.rotation.y = Math.atan2(x, z + 60) * 0.6;
    const end = new T.Vector3(x, y + 2, z), dist = end.distanceTo(origin);
    const mid = end.clone().lerp(origin, 0.5); mid.y += 7 + dist * 0.2;
    const line = new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(origin, mid, end), 48, 0.13, 5), new T.MeshBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.8, fog: false }));
    line.visible = false;
    scene.add(line);
    lights.push({ line, glow: glow(x, y + 1.6, z, 9), delay: 0.8 + dist * 0.045, n: line.geometry.index.count });
  }

  // ---------- 최적화: 움직이지 않는 물체를 하나로 합쳐 그리기 횟수를 줄입니다 ----------
  function bake(root, skip) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), found = [], win = [], rest = [];
    (function walk(o) {
      if (skip.has(o)) return;
      if (o.isMesh && o.material.isMeshStandardMaterial && o.material.flatShading) found.push(o);
      o.children.forEach(walk);
    })(root);
    found.forEach(o => (o.material === winMat ? win : rest).push(o));
    [[win, winMat], [rest, mat(0xffffff, { vertexColors: true })]].forEach(([list, material]) => {
      if (!list.length) return;
      const parts = list.map(o => {
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        return { g: g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)), c: o.material.color };
      });
      const total = parts.reduce((n, p) => n + p.g.attributes.position.count, 0);
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
      let at = 0;
      parts.forEach(({ g, c }) => {
        pos.set(g.attributes.position.array, at);
        nor.set(g.attributes.normal.array, at);
        for (let i = 0; i < g.attributes.position.array.length; i += 3) c.toArray(col, at + i);
        at += g.attributes.position.array.length;
      });
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      geo.setAttribute('color', new T.BufferAttribute(col, 3));
      const m = new T.Mesh(geo, material);
      m.castShadow = m.receiveShadow = true;
      list.forEach(o => { o.removeFromParent(); });
      root.add(m);
    });
  }
  const moving = [...blades, ...kids, ...walkers, hopper];
  moving.forEach(o => bake(o, new Set()));
  bake(scene, new Set([...moving, sea, land]));

  // ---------- 카메라 ----------
  // at: 장소, cam/look: 그 장소 기준 좌표, off: 피사체를 화면 오른쪽/아래로 미는 비율
  const shots = {
    1: { cam: [0, 50, 192], look: [0, 5, 0], off: [0.19, 0.05] },
    2: { at: 2, cam: [1.5, 5.2, 23], look: [0, 3.5, 0], off: [0.2, 0] },
    3: { at: 3, cam: [0, 8, 27], look: [0.6, 1.6, 0], off: [0.2, 0] },
    4: { at: 4, cam: [0, 8, 24], look: [0, 1.3, 0], off: [0, 0.14] },
    5: { at: 5, cam: [-1.5, 4.6, 25], look: [0, 4, 0], off: [0.22, 0] },
    6: { at: 6, cam: [0, 7.5, 25], look: [0, 1.6, 0], off: [0, 0.13] },
    7: { cam: [0, 58, 172], look: [0, 2, 4], off: [0, 0.19] }
  };
  const day = { top: 0x8fc4d9, low: 0xe4f1f3, hemi: 1.6, sun: 2.6, sunC: 0xfff1d8 };
  const dusk = { top: 0x101c3a, low: 0xa8646e, hemi: 0.8, sun: 1.1, sunC: 0xff9d6b };
  const ca = new T.Color(), cb = new T.Color();
  const mixC = (a, b, t) => ca.set(a).lerp(cb.set(b), t);

  function resolve(n) {
    const s = shots[n], cam = new T.Vector3(...s.cam), look = new T.Vector3(...s.look);
    if (s.at) { place[s.at].localToWorld(cam); place[s.at].localToWorld(look); }
    const aspect = innerWidth / innerHeight;
    let off = s.off;
    if (aspect < 1.6) cam.sub(look).multiplyScalar(Math.min(s.at ? 2.7 : 1.7, 1.6 / aspect)).add(look);
    if (aspect < 1) off = [0, 0.2];
    return { cam, look, off: new T.Vector2(...off), dusk: n === 7 ? 1 : 0 };
  }
  let from, to, cur, k = 1, slide = 1, entered = 0, dur = 2.4;
  function go(n, instant) {
    slide = n;
    to = resolve(n);
    if (instant || still || !cur) { cur = resolve(n); from = resolve(n); k = 1; entered = instant ? -99 : now; }
    else { from = { cam: cur.cam.clone(), look: cur.look.clone(), off: cur.off.clone(), dusk: cur.dusk }; k = 0; entered = now + 1.2; }
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    if (cur) { to = resolve(slide); cur = resolve(slide); k = 1; }
  }

  const v = new T.Vector3();
  function project(n, x, y, z) {
    v.set(x, y, z);
    place[n].localToWorld(v);
    v.project(camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  }

  let now = 0, last = performance.now(), onFrame = () => {};
  function frame(t) {
    const dt = Math.min(0.1, Math.max(0, (t - last) / 1000)); last = t; now += dt;
    if (k < 1) {
      k = Math.min(1, k + dt / dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      cur.cam.lerpVectors(from.cam, to.cam, e);
      cur.cam.y += Math.sin(e * Math.PI) * Math.min(12, from.cam.distanceTo(to.cam) * 0.15);
      cur.look.lerpVectors(from.look, to.look, e);
      cur.off.lerpVectors(from.off, to.off, e);
      cur.dusk = from.dusk + (to.dusk - from.dusk) * e;
    }
    const m = still ? 0 : now, d = cur.dusk;
    camera.position.copy(cur.cam);
    const sway = cur.cam.distanceTo(cur.look) * 0.018;
    camera.position.x += Math.sin(m * 0.25) * sway;
    camera.position.y += Math.sin(m * 0.18) * sway * 0.4;
    camera.lookAt(cur.look);
    sky.position.copy(camera.position);
    scene.fog.near = Math.max(130, cur.cam.distanceTo(cur.look) * 0.9);
    scene.fog.far = scene.fog.near + 300;
    camera.setViewOffset(innerWidth, innerHeight, -cur.off.x * innerWidth, -cur.off.y * innerHeight, innerWidth, innerHeight);
    camera.updateMatrixWorld();

    skyU.top.value.copy(mixC(day.top, dusk.top, d));
    skyU.low.value.copy(mixC(day.low, dusk.low, d));
    scene.fog.color.copy(mixC(day.low, dusk.low, d));
    hemi.intensity = day.hemi + (dusk.hemi - day.hemi) * d;
    sun.intensity = day.sun + (dusk.sun - day.sun) * d;
    sun.color.copy(mixC(day.sunC, dusk.sunC, d));
    winMat.emissiveIntensity = d * 1.6;
    const wide = cur.cam.distanceTo(cur.look) > 70, ext = wide ? 110 : 20;
    sun.target.position.copy(cur.look);
    // 해는 카메라 왼쪽 뒤에서 비춥니다
    v.subVectors(cur.cam, cur.look).setY(0).normalize();
    sun.position.copy(cur.look).add(new T.Vector3(v.x * 0.7 - v.z * 0.7, 1.1, v.z * 0.7 + v.x * 0.7).multiplyScalar(wide ? 140 : 40));
    const sc = sun.shadow.camera;
    if (sc.right !== ext) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = 1; sc.far = 400; sc.updateProjectionMatrix(); }

    const p = sea.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = seaBase[i * 3], z = seaBase[i * 3 + 2];
      p.array[i * 3 + 1] = Math.sin(x * 0.08 + m * 0.7) * 0.18 + Math.cos(z * 0.11 + m * 0.5) * 0.18;
    }
    p.needsUpdate = true;
    blades.forEach((b, i) => { b.rotation.z = m * 0.9 + i; });
    bigQ.scale.setScalar(1.25 * (1 + 1.3 * d));
    bigQ.children[0].material.emissiveIntensity = 0.12 + 0.4 * d;
    bigQ.rotation.y = Math.sin(m * 0.6) * 0.3 * (1 - d * 0.6) - place[5].rotation.y * d; // 마지막 장에서는 정면을 봅니다
    bigQ.position.y = 0.45 + Math.sin(m * 1.1) * 0.12;
    kids.forEach((g, i) => { g.position.y = 0.27 + Math.abs(Math.sin(m * 2 + i * 1.3)) * 0.16; });
    walkers.forEach((g, i) => { g.position.y = Math.abs(Math.sin(m * 2.4 + i)) * 0.1; });
    // 아이가 돌을 하나씩 건너갑니다
    const c = (m * 0.42) % 5, s = Math.min(3, Math.floor(c)), h = s < 3 ? smooth(0.55, 1, c - s) : 0;
    hopper.position.x = stones[s] + (s < 3 ? (stones[s + 1] - stones[s]) * h : 0);
    hopper.position.y = 0.7 + Math.sin(h * Math.PI) * 1.5;

    const since = still ? 99 : now - entered;
    lights.forEach(l => {
      const a = slide === 7 ? smooth(0, 1.6, since - l.delay) : 0;
      l.line.visible = a > 0.01;
      l.line.geometry.setDrawRange(0, Math.floor(l.n * a / 30) * 30);
      const b = slide === 7 ? smooth(1.3, 2.1, since - l.delay) : 0;
      l.glow.visible = b > 0.01;
      l.glow.scale.setScalar(l.glow.userData.size * b * (1 + Math.sin(m * 1.5 + l.delay * 5) * 0.06) + 0.001);
    });
    originGlow.visible = d > 0.05;
    originGlow.scale.setScalar(originGlow.userData.size * d);

    renderer.render(scene, camera);
    onFrame();
    requestAnimationFrame(frame);
  }
  addEventListener('resize', resize);
  resize();
  return { go, project, info: renderer.info, start(cb) { onFrame = cb; requestAnimationFrame(frame); } };
})();
