// 週間ランキングの3D縦動画の元（Three.js）。直したら同じフォルダの README.md の手順で ../video3d.bundle.js を作り直す。
// at(t) でその秒の絵を1枚描く（1単位=100px、カードの面が z=0）
import * as THREE from 'three';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
const W = 1080, H = 1920, D = window.DATA, N = D.items.length;
const INTRO = 1.5, OUT = 3, SEG = [];
{ let t = INTRO; for (let r = N; r > 0; r--) { const L = r > 3 ? 1.5 : 2.25; SEG.push({ r, s: t, L }); t += L; } window.T = t + OUT; }
const T = window.T;
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const io = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
const eo = (x) => 1 - Math.pow(1 - cl(x), 3);
const back = (x) => { x = cl(x); const c = 1.4; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
const COL = { o: 0xff5a1c, 1: 0xffc53a, 2: 0xd3dbe6, 3: 0xe08a4a };
const colOf = (r) => COL[r] ?? COL.o;

const out = document.getElementById('c'), cx = out.getContext('2d');
const gl = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setSize(W, H, false); gl.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false;
const scene = new THREE.Scene(), CAM = 26;
const cam = new THREE.PerspectiveCamera(2 * Math.atan(H / 200 / CAM) * 180 / Math.PI, W / H, 1, 120); cam.position.z = CAM;

const VS = 'varying vec2 u;varying vec3 n,p,l;void main(){u=uv;l=position;n=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
const sh = (fs, un, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 u;varying vec3 n,p,l;' + fs, uniforms: Object.fromEntries(Object.entries(un).map(([k, v]) => [k, { value: v }])), ...o });
// カードの面：絵の色はそのまま、角度で動くツヤだけ足す
const face = (map) => sh('uniform sampler2D map;uniform float dim,sweep,op;void main(){vec3 c=texture2D(map,u).rgb;vec3 v=normalize(cameraPosition-p),nn=normalize(n);vec3 r=reflect(-v,nn);float g=abs(dot(nn,v));c*=mix(.35,1.,g);float b=exp(-pow((r.x*.9+r.y*.35-.42)*5.,2.))*.13;float s=u.x*.8+u.y*.5;b+=exp(-pow((s-sweep)*9.,2.))*.26;c+=b*vec3(1.,.93,.85);gl_FragColor=vec4(c*dim,op);}', { map, dim: 1, sweep: -1, op: 1 });
// 金属っぽい側面・立体文字
const metal = (c) => sh('uniform vec3 col;uniform float dim;void main(){vec3 v=normalize(cameraPosition-p),nn=normalize(n);vec3 r=reflect(-v,nn);float e=smoothstep(-.5,.7,r.y+.35*r.x);float k=.3+.75*e;k+=exp(-pow((r.y-.35+.25*r.x)*6.,2.))*.7;float f=smoothstep(.9,1.,nn.z);k=mix(k,.82+.13*sin(l.y*1.4+l.x*.7+r.x*5.),f*.8);vec3 c=col*k+vec3(1.)*pow(max(k-1.05,0.),1.)*.9;gl_FragColor=vec4(c*dim,1.);}', { col: new THREE.Color(c), dim: 1 });

const bg = new THREE.Mesh(new THREE.PlaneGeometry(90, 150), sh(`uniform float t,glow,rays;uniform vec3 col;void main(){vec2 q=(u-.5)*vec2(90.,150.);q.y-=1.;float d=length(q*vec2(1.,.8));vec3 c=vec3(.035,.04,.058);
c+=col*glow*(.42*exp(-d*d/170.)+.12*exp(-d*d/900.));float a=atan(q.y,q.x);float ry=pow(.5+.5*sin(a*14.+t*.5),3.)*.6+pow(.5+.5*sin(a*9.-t*.35),4.)*.5;c+=col*rays*ry*.34*exp(-d/22.)*smoothstep(1.,8.,d);
float st=fract((q.x*.9+q.y*.42)/1.3-t*.12);c+=vec3(1.)*.018*smoothstep(.06,.0,abs(st-.5)-.04);c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)-.5)*.012;gl_FragColor=vec4(c,1.);}`, { t: 0, glow: 1, rays: 0, col: new THREE.Color(COL.o) }, { depthWrite: false }));
bg.position.z = -34; bg.renderOrder = -10; scene.add(bg);

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t; };
const rr = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };
const slab = (w, h, r, d, bev) => {
  const body = new THREE.ExtrudeGeometry(rr(w - bev * 2, h - bev * 2, r - bev), { depth: d - bev * 2, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 10 }); body.translate(0, 0, -(d / 2 - bev));
  const fr = new THREE.ShapeGeometry(rr(w - bev * 2, h - bev * 2, r - bev), 10), P = fr.attributes.position, U = fr.attributes.uv;
  for (let i = 0; i < P.count; i++) U.setXY(i, P.getX(i) / (w - bev * 2) + .5, P.getY(i) / (h - bev * 2) + .5);
  return { body, fr, z: d / 2 + .012 };
};
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const fitFont = (g, txt, font, size, max) => { let s = size; do g.font = font.replace('$', s); while (g.measureText(txt).width > max && --s > 12); return s; };
// file:// では fetch が使えないので XHR で読む
const readFile = (src) => new Promise((ok, ng) => { const x = new XMLHttpRequest(); x.open('GET', src); x.responseType = 'arraybuffer'; x.onload = () => ok(x.response); x.onerror = () => ng(new Error(src)); x.send(); });
const load = (src) => new Promise((ok, ng) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ng(new Error(src)); i.src = src; });

const CW = 9.2, CH = 8.9, tower = new THREE.Group(); scene.add(tower);
const cards = [], bars = [], digits = {};
let logo, top10, conf, dust, rail;

async function build() {
  await Promise.all(['900 40px Sa', '700 40px Sa', '500 40px Sa', '400 40px An'].map((f) => document.fonts.load(f, 'あA1')));
  logo = await load('logo.svg');
  const font = new FontLoader().parse(new TTFLoader().parse(await readFile(window.ANTON)));
  const text = (s, size, depth) => { const g = new TextGeometry(s, { font, size, depth, curveSegments: 8, bevelEnabled: true, bevelThickness: .09, bevelSize: .05, bevelSegments: 3 }); g.computeBoundingBox(); const b = g.boundingBox; g.userData.w = b.max.x - b.min.x; g.translate(-(b.max.x + b.min.x) / 2, -(b.max.y + b.min.y) / 2, -depth / 2); return g; };
  const sl = slab(CW, CH, .5, .34, .1), sb = slab(9.6, 1.0, .16, .3, .05);
  const mg = mk(8, 8)[1], barFs = Math.min(...D.items.map((x) => fitFont(mg, x.name.replace('|', ''), '900 $px Sa', 50, x.mv ? 740 : 850)));
  for (const s of SEG) {
    const x = D.items[s.r - 1], col = colOf(s.r), S = 110, [c, g] = mk(990, 957);
    g.fillStyle = '#151922'; g.fillRect(0, 0, 990, 957);
    if (x.pic) { const im = await load(x.pic); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 990, 649); }
    else { g.fillStyle = '#ea551b'; g.fillRect(0, 0, 990, 649); g.fillStyle = '#ffffff18'; for (let i = -10; i < 30; i++) { g.save(); g.transform(1, 0, -.45, 1, i * 60, 0); g.fillRect(0, 0, 14, 649); g.restore(); } g.fillStyle = '#fff'; g.textAlign = 'center'; const L = x.name.split('|'); L.forEach((q, i) => { fitFont(g, q, '900 $px Sa', 96, 860); g.fillText(q, 495, 355 + (i - (L.length - 1) / 2) * 125); }); g.textAlign = 'left'; }
    g.fillStyle = hex(col); g.fillRect(0, 649, 990, 10);
    const L = x.name.split('|'); g.fillStyle = '#fff'; let fs = L.length > 1 ? 70 : 84; for (const q of L) fs = Math.min(fs, fitFont(g, q, '900 $px Sa', fs, 890)); g.font = `900 ${fs}px Sa`;
    L.forEach((q, i) => g.fillText(q, 48, L.length > 1 ? 742 + i * 84 : 772));
    const y = L.length > 1 ? 893 : 868; g.font = '900 34px Sa'; const dw = g.measureText(x.start).width + 36;
    g.fillStyle = hex(col); g.beginPath(); g.roundRect(48, y - 37, dw, 52, 8); g.fill(); g.fillStyle = '#14161c'; g.fillText(x.start, 66, y + 1);
    g.fillStyle = '#cbd2de'; fitFont(g, x.sub, '700 $px Sa', 34, 890 - dw - 20); g.fillText(x.sub, 48 + dw + 20, y + 1);
    const [b, h] = mk(990, 957); h.fillStyle = '#14171f'; h.fillRect(0, 0, 990, 957); h.fillStyle = '#ffffff0b'; for (let i = -12; i < 34; i++) { h.save(); h.transform(1, 0, -.45, 1, i * 44, 0); h.fillRect(0, 0, 8, 957); h.restore(); }
    h.strokeStyle = hex(col); h.lineWidth = 8; h.beginPath(); h.roundRect(44, 44, 902, 869, 26); h.stroke(); h.fillStyle = hex(col); h.font = '400 520px An'; h.textAlign = 'center'; h.textBaseline = 'middle'; h.fillText('?', 495, 450); h.drawImage(logo, 345, 800, 300, 35.5);
    const q = new THREE.Group(), m1 = face(tex(c)), m2 = face(tex(b)), m3 = metal(col);
    const f = new THREE.Mesh(sl.fr, m1); f.position.z = sl.z; const k = new THREE.Mesh(sl.fr, m2); k.position.z = -sl.z; k.rotation.y = Math.PI;
    q.add(new THREE.Mesh(sl.body, m3), f, k); tower.add(q); cards.push({ q, f, k, m1, m2, m3, r: s.r });
    const dg = new THREE.Mesh(text(String(s.r), 1.8, .6), metal(col)); dg.visible = false; scene.add(dg); digits[s.r] = dg;
    // 最後の一覧の板
    const [bc, z] = mk(1425, 135); z.fillStyle = '#171b25'; z.fillRect(0, 0, 1425, 135); z.fillStyle = hex(col); z.fillRect(0, 0, 14, 135);
    z.textBaseline = 'middle'; z.textAlign = 'center'; z.font = '400 84px An'; z.fillText(s.r, 82, 70);
    if (x.pic) z.drawImage(await load(x.pic), 0, 60, 732, 400, 150, 0, 247, 135);
    z.textAlign = 'left'; z.fillStyle = '#fff'; const nm = x.name.replace('|', ''); z.font = `900 ${barFs}px Sa`; z.fillText(nm, 424, 70);
    z.textAlign = 'right'; if (x.mv) { z.font = '900 38px Sa'; z.fillStyle = /NEW|▲/.test(x.mv) ? '#ff6a2b' : '#9aa2b0'; z.fillText(x.mv, 1290, 70); } z.fillStyle = '#fff'; z.font = '400 74px An'; z.fillText(x.score, 1398, 70);
    const br = new THREE.Group(), bm = face(tex(bc)), bf = new THREE.Mesh(sb.fr, bm); bf.position.z = sb.z; br.add(new THREE.Mesh(sb.body, metal(col)), bf); br.visible = false; scene.add(br); bars.push({ br, bm, r: s.r });
  }
  top10 = new THREE.Mesh(text('TOP10', 3.0, 1.1), metal(COL.o)); scene.add(top10);
  // カードをつなぐらせんのレール
  const pts = []; for (let i = -6; i <= N + 6; i += .1) pts.push(new THREE.Vector3(Math.sin(i * STEP) * (R - .6), i * DY - 1.2, Math.cos(i * STEP) * (R - .6)));
  rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 700, .07, 6), new THREE.MeshBasicMaterial({ color: 0xff5a1c, transparent: true, opacity: .55 })); scene.add(rail);
  let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const P = []; for (let i = 0; i < 420; i++) P.push((rnd() - .5) * 34, (rnd() - .5) * 44, -26 + rnd() * 38);
  dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)), sh('uniform float op;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.55,.25)*op*smoothstep(.5,.0,d),1.);}', { op: .8, y: 0 }, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.material.vertexShader = 'uniform float y;void main(){vec3 q=position;q.y=mod(q.y+y+22.,44.)-22.;vec4 m=viewMatrix*vec4(q,1.);gl_PointSize=min(190./-m.z,26.);gl_Position=projectionMatrix*m;}'; dust.frustumCulled = false; scene.add(dust);
  conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.26, .4), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 200); conf.frustumCulled = false; conf.userData = [];
  for (let i = 0; i < 200; i++) { conf.userData.push([rnd() * 6.283, rnd(), rnd(), rnd(), rnd()]); conf.setColorAt(i, new THREE.Color([0xffc53a, 0xff5a1c, 0xffffff, 0xffe39a][i % 4])); } scene.add(conf);
}
const R = 6.4, STEP = 52 * Math.PI / 180, DY = 7.2;
const segAt = (t) => SEG.findLast((s) => t >= s.s - 1e-6);
// らせんの現在地（0=10位、9=1位）
function pos(t) {
  if (t < INTRO - .2) return 8.6 - 10.1 * io(t / (INTRO - .2));
  let p = -1.5;
  SEG.forEach((s, i) => { const a = s.r === 1 ? .16 : .12, L = s.r === 1 ? .72 : s.r < 4 ? .6 : .5, k = cl((t - s.s + a) / L); if (k > 0) { const from = i ? i - 1 : -1.5; p = from + (i - from) * back(io(k) * .45 + eo(k) * .55); } });
  if (t > T - OUT - .1) p += 4.5 * io((t - T + OUT + .1) / .9);
  return p;
}
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
function pose(t) {
  const p = pos(t), s = segAt(t), u = s ? t - s.s : 0, fin = t >= T - OUT - .1, one = s?.r === 1 && !fin;
  const kick = s && !fin ? Math.exp(-Math.max(0, u - .06) * 9) * (u > .06 ? 1 : 0) * (s.r === 1 ? .35 : .12) : 0;
  cam.position.set(Math.sin(t * .8) * .25 + Math.sin(t * 90) * kick * .5, Math.cos(t * .6) * .2 + Math.cos(t * 77) * kick * .5, CAM - (s && !fin ? .5 * cl(u / s.L) : 0)); cam.lookAt(0, 0, 0);
  const b = bg.material.uniforms; b.t.value = t; b.col.value.set(one ? COL[1] : COL.o); b.glow.value = fin ? .3 : (one ? .62 : .46) + kick * 3; b.rays.value = fin ? .2 : one ? 1.1 : s && s.r < 4 ? .55 : .14;
  cards.forEach((c, i) => {
    const d = i - p, th = d * STEP, e = io(cl(p - i + 1)), top = c.r < 4;
    c.q.visible = Math.abs(d) < 3.2; if (!c.q.visible) return;
    // 発表前のカードは、裏返って見えても中身を出さない
    c.f.material = t < INTRO - .2 || d > .75 ? c.m2 : c.m1;
    const act = cl(1 - Math.abs(d));
    c.q.position.set(Math.sin(th) * R, d * DY - .43, Math.cos(th) * R - R - 5.5 * io(Math.abs(d)) * (t < INTRO ? .4 : 1));
    c.q.rotation.set(act * .035 * Math.sin(t * 1.7), th + Math.PI * (1 - e) * (top ? 3 : 1) * (t < INTRO - .2 ? 0 : 1) + (t < INTRO - .2 ? Math.PI : 0) + act * .09 * Math.sin(t * 1.9 + i), 0);
    let dim = (t < INTRO ? .5 : .2 + .8 * act * act) * (fin ? 1 - .75 * io((t - T + OUT) / .4) : 1); if (t < INTRO && t > INTRO - .3) dim = .5 - .3 * (t - INTRO + .3) / .3;
    for (const m of [c.m1, c.m2, c.m3]) m.uniforms.dim.value = dim;
    c.m1.uniforms.sweep.value = s?.r === c.r ? -.3 + (u - .3) * 2.1 : -1;
  });
  rail.position.set(0, -p * DY, -R); rail.rotation.y = -p * STEP; rail.material.opacity = fin ? .15 : .5;
  dust.material.uniforms.y.value = -p * 5 + 200 - t * .6;
  // 立体の順位
  for (const r in digits) { const g = digits[r], on = s && +r === s.r && !fin; g.visible = !!on; if (!on) continue; const k = back(eo(u / .4)); const x = cl((s.s + s.L - .03 - t) / .13); g.scale.setScalar((.4 + .6 * k) * Math.max(.001, x)); g.rotation.set(0, -Math.PI * 1.5 * (1 - eo(u / .5)) + .22 * Math.sin(t * 1.6), 0); g.position.set(-4.6 + g.geometry.userData.w / 2, 5.42, .8); }
  const te = cl((t - INTRO + .28) / .25); top10.visible = te < 1; top10.position.set(0, .35 - te * te * 14, 3); top10.rotation.set(-te * 1.2, .5 * Math.cos(t * 2.2 + .5), 0); top10.scale.setScalar(.92 + .05 * t);
  bars.forEach(({ br, bm, r }) => { const k = (t - (T - OUT) + .08 - (r - 1) * .05) / .45; br.visible = k > 0; if (k <= 0) return; const e = back(eo(k)); br.position.set(0, (960 - 300 - 50 - (r - 1) * 112) / 100, -3 * (1 - e)); br.rotation.x = -Math.PI * .9 * (1 - e); bm.uniforms.sweep.value = -.4 + (t - (T - OUT) - 1.0 - r * .04) * 1.5; });
  const ct = t - SEG.at(-1).s - .1; conf.visible = ct > 0 && t < T - OUT + 1.2;
  if (conf.visible) { conf.userData.forEach(([a, b1, c1, d1, e1], i) => { const v = 5 + 13 * b1, dr = 1 - Math.exp(-ct * 2.6), zz = 1 + 7 * c1; V.set(Math.cos(a) * v * dr * .75, Math.sin(a) * v * dr * .8 + 3 * dr - 1.9 * ct * ct * (.5 + .5 * d1), -1.2 - zz * .6 * dr); EU.set(ct * (4 + 6 * d1) + a, ct * (3 + 7 * e1), a); M.compose(V, Q.setFromEuler(EU), ONE); conf.setMatrixAt(i, M); }); conf.instanceMatrix.needsUpdate = true; }
}
const [acc, ax] = mk(W, H), [sm, sx] = mk(W / 4, H / 4);
function hud(t) {
  const s = segAt(t), fin = t >= T - OUT, g = cx, u = s ? t - s.s : 0; g.textBaseline = 'alphabetic'; g.shadowColor = '#000a'; g.shadowBlur = 14;
  g.fillStyle = '#ea551b'; g.beginPath(); g.moveTo(0, 150); g.lineTo(372, 150); g.lineTo(340, 222); g.lineTo(0, 222); g.fill(); g.fillRect(0, 0, 0, 0); g.shadowBlur = 0; g.drawImage(logo, 60, 170, 250, 29.6); g.shadowBlur = 14;
  if (!s) {
    g.textAlign = 'center'; g.fillStyle = '#fff'; const o = 1 - cl((t - INTRO + .25) / .2); g.globalAlpha = o; g.shadowBlur = 30;
    fitFont(g, D.season, '900 $px Sa', 104, 940); g.fillText(D.season, 540, 545); g.fillText(D.kind + 'ランキング', 540, 675, 940); g.fillStyle = '#ff6a2b'; g.beginPath(); g.fillStyle = '#fff'; g.font = '900 68px Sa'; g.fillText('1位はどの作品？', 540, 1215); g.globalAlpha = 1; g.textAlign = 'left'; g.shadowBlur = 0; return;
  }
  g.textAlign = 'right'; g.font = '900 42px Sa'; g.fillStyle = '#fff'; const t2 = `${D.kind}TOP${N}`; g.fillText(t2, 1020, 201); const w2 = g.measureText(t2).width; g.fillStyle = '#ff6a2b'; g.fillText(D.season + ' ', 1020 - w2, 201); g.textAlign = 'left';
  if (!fin) {
    const x = D.items[s.r - 1], o = eo((u - .12) / .25) * cl((s.L - .04 - u) / .1); g.globalAlpha = o; g.fillStyle = '#fff';
    g.font = '900 88px Sa'; g.fillText('位', 80 + digits[s.r].geometry.userData.w * 100 + 22, 488);
    g.textAlign = 'right'; g.font = '900 52px Sa'; g.fillText('点', 1000, 488); g.font = '400 150px An'; g.fillText(Math.round(x.score * eo(u / .5)), 938, 488);
    if (x.move) { g.font = '900 34px Sa'; const w = g.measureText(x.move).width + 36; g.shadowBlur = 0; g.fillStyle = /NEW|▲/.test(x.move) ? '#ea551b' : '#2a303d'; g.fillRect(1000 - w, 268, w, 52); g.fillStyle = '#fff'; g.fillText(x.move, 982, 306); }
    g.textAlign = 'left'; g.fillStyle = '#c3cad6'; g.shadowBlur = 8; const c1 = x.credit ? `画像：PR TIMES（一部を拡大）　${x.credit}` : ''; fitFont(g, c1, '500 $px Sa', 21, 900); g.fillText(c1, 80, 1490); g.font = '500 21px Sa'; g.fillText(`${D.asOf}・アニメネット調べ（100点満点）・過去シーズンの画像を含みます`, 80, 1520); g.globalAlpha = 1;
  } else {
    const o = eo((t - T + OUT - .7) / .4); g.globalAlpha = o; g.font = '900 44px Sa'; g.fillStyle = '#fff'; const y = 1520 + (1 - o) * 40; g.fillText('みんなの1位はどれ？', 60, y); const a = g.measureText('みんなの1位はどれ？').width; g.fillStyle = '#ff6a2b'; g.fillText('コメントで教えて！', 60 + a, y); g.fillStyle = '#fff'; g.fillText('最新の順位は ', 60, y + 64); const b = g.measureText('最新の順位は ').width; g.fillStyle = '#ff6a2b'; g.fillText('anime-net.com', 60 + b, y + 64); g.globalAlpha = 1;
  }
  g.shadowBlur = 0;
}
window.at = (t) => {
  // 速く動く所だけ、少しずつ時間をずらして重ねる（ブレ）
  const v = Math.abs(pos(t + .016) - pos(t - .016)), n = window.FAST ? 1 : v > .12 ? 10 : v > .03 ? 4 : v > .008 ? 2 : 1;
  for (let i = 0; i < n; i++) { pose(t + (i / n) * (n > 1 ? .022 : 0)); gl.render(scene, cam); ax.globalAlpha = 1 / (i + 1); ax.drawImage(gl.domElement, 0, 0); }
  cx.globalCompositeOperation = 'source-over'; cx.drawImage(acc, 0, 0);
  sx.filter = 'brightness(.75) contrast(1.9) blur(9px)'; sx.drawImage(acc, 0, 0, W / 4, H / 4); sx.filter = 'none';
  cx.globalCompositeOperation = 'lighter'; cx.globalAlpha = .12; cx.drawImage(sm, 0, 0, W, H); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  const s = segAt(t), u = s ? t - s.s : 9; if (s && t < T - OUT && u < .22) { cx.fillStyle = `rgba(255,${s.r === 1 ? '225,150' : '190,140'},${(s.r === 1 ? .36 : s.r < 4 ? .25 : .1) * (1 - u / .22)})`; cx.fillRect(0, 0, W, H); }
  hud(t);
};
window.ready = build().then(() => true);
window.frame = (t) => { window.at(t); return out.toDataURL('image/jpeg', .95).split(',')[1]; };
