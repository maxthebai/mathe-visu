/* MatheVisu – digitales Geodreieck der Schülerfirma Dispektrum
 * Weltkoordinaten in Millimetern. Das Geodreieck ist 16 cm lang wie ein echtes. */
'use strict';

const $ = (id) => document.getElementById(id);
const app = $('app'), board = $('board'), ctx = board.getContext('2d'), cam = $('cam');
const logoImg = new Image(); logoImg.src = 'logo.png';

/* ---------- Zustand ---------- */
const S = {
  objs: [],                         // Konstruktion
  geo: { x: 0, y: 0, deg: 0, on: true },
  view: { k: 4, ox: 0, oy: 0 },     // Bildschirm = Welt * k + o
  tool: 'line', color: 'ink', thick: false, dash: 0, measure: true,
  bg: 'grid', bgV: 1, snap: true, labels: true, geoPdf: false, compass: true,   // bgV: Stand der Hintergrund-Vorgabe (1 = kariert)
  segEnds: true, arcEnds: true,     // Endpunkte von Strecken bzw. Bögen anzeigen
  arcNames: false,                  // Endpunkte von Bögen beschriften (B1a, B1b)
  frame: null,                      // Druckbereich in Weltkoordinaten {x,y,w,h}
  sel: -1, copyTransparent: true,
  nid: 0,                           // Zähler für stabile Objekt-IDs (zählt nur hoch)
  descDock: false, descOpen: false, // Konstruktionsbeschreibung als feste Seitenleiste (angeheftet) bzw. gerade offen
};
const HYP = 80, APEX = 80;          // halbe Hypotenuse, Höhe (mm)
const HANDLE_D = 13;                // Griff-Abstand über der Spitze (mm)
const SNAP_PX = 16, SNAP_PX_TOUCH = 24;   // Fangradius in Bildschirmpixeln (Finger und Stift sind ungenauer als die Maus)
const DOCK_W = 280;                       // Breite der Seitenleiste (px)
let ptype = 'mouse';

/* ---------- Hilfen ---------- */
const rad = () => -S.geo.deg * Math.PI / 180;
const W = () => board.clientWidth, H = () => board.clientHeight;
const toScreen = (p, v = S.view) => ({ x: p.x * v.k + v.ox, y: p.y * v.k + v.oy });
const toWorld = (x, y) => ({ x: (x - S.view.ox) / S.view.k, y: (y - S.view.oy) / S.view.k });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const fmtCm = (mm) => (Math.round(mm) / 10).toFixed(1).replace('.', ',') + ' cm';
const fmtDeg = (d) => { const r = Math.round(d * 10) / 10; return (Math.abs(r - Math.round(r)) < 0.05 ? Math.round(r) : r.toFixed(1).replace('.', ',')) + '°'; };
const norm360 = (d) => ((d % 360) + 360) % 360;
function snapDeg(d) { const n15 = Math.round(d / 15) * 15; return norm360(Math.abs(d - n15) < 1.5 ? n15 : Math.round(d)); }
function L2W(lx, ly) { const a = rad(), c = Math.cos(a), s = Math.sin(a); return { x: S.geo.x + lx * c - ly * s, y: S.geo.y + lx * s + ly * c }; }
function W2L(p) { const a = rad(), c = Math.cos(a), s = Math.sin(a), dx = p.x - S.geo.x, dy = p.y - S.geo.y; return { x: dx * c + dy * s, y: -dx * s + dy * c }; }
function inGeo(p) { if (!S.geo.on) return false; const l = W2L(p); return l.y <= 0.5 && Math.abs(l.x) <= HYP + l.y + 0.5; }
function geoEdges() {
  const A = L2W(-HYP, 0), B = L2W(HYP, 0), C = L2W(0, -APEX);
  return [{ id: 'hyp', a: A, b: B, mm: true }, { id: 'l1', a: A, b: C }, { id: 'l2', a: B, b: C }];
}
function handlePos() { return L2W(0, -APEX - HANDLE_D); }
function projParam(p, a, b) { const L = dist(a, b), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L; return { t: (p.x - a.x) * ux + (p.y - a.y) * uy, L, ux, uy }; }
function along(e, t) { const L = dist(e.a, e.b); return { x: e.a.x + (e.b.x - e.a.x) * t / L, y: e.a.y + (e.b.y - e.a.y) * t / L }; }
function segDist(p, a, b) { const { t, L } = projParam(p, a, b); const tt = Math.max(0, Math.min(L, t)); return dist(p, along({ a, b }, tt)); }
const inkColor = () => (S.bg === 'board' ? '#f4f4f4' : '#1a1a1a');
const colorOf = (c) => (c === 'ink' ? inkColor() : c);

/* Fangpunkte: Punkte, Streckenenden, Kreismittelpunkte, Winkelscheitel */
function snapCandidates() {
  const out = [], add = (p) => out.push({ p });
  for (const o of S.objs) {
    if (o.t === 'pt') { if (!o.off) out.push({ p: o.p, pt: o }); }
    else if (o.t === 'seg') { add(o.a); add(o.b); }
    else if (o.t === 'circ') add(o.m);
    else if (o.t === 'ang') add(o.v);
    else if (o.t === 'arc') { add(o.m); add(arcPt(o, 0)); add(arcPt(o, 1)); }
  }
  return out;
}
const snapPx = () => (ptype === 'mouse' ? SNAP_PX : SNAP_PX_TOUCH);
function nearestPoint(w, px = snapPx(), skip = null) {
  let best = null, bd = px / S.view.k;
  for (const c of snapCandidates()) { if (skip && skip.some((q) => dist(c.p, q) < 0.6)) continue; const d = dist(w, c.p); if (d < bd) { bd = d; best = c; } }
  if (best && !best.pt) best.pt = ptAt(best.p);   // liegt dort ein benannter Punkt, wird er mitgeliefert (kein Doppelpunkt)
  return best;
}
function nearEdge(w, px = SNAP_PX) {
  if (!S.geo.on) return null; let best = null, bd = px / S.view.k;
  for (const e of geoEdges()) { const d = segDist(w, e.a, e.b); if (d < bd) { bd = d; best = e; } }
  return best;
}
/** Punkt fangen: vorhandener Punkt > Geodreieck-Kante (auf mm gerundet) > Strecke > frei */
function snap(w, { segs = false } = {}) {
  if (!S.snap) return { p: w };
  const np = nearestPoint(w); if (np) return { p: { ...np.p }, pt: np.pt };
  const e = nearEdge(w, 12);
  if (e) { let { t, L } = projParam(w, e.a, e.b); t = Math.max(0, Math.min(L, e.mm ? Math.round(t) : t)); return { p: along(e, t), edge: e }; }
  if (segs) {
    let best = null, bd = 12 / S.view.k;
    for (const o of S.objs) if (o.t === 'seg') { const d = segDist(w, o.a, o.b); if (d < bd) { bd = d; best = o; } }
    if (best) { const { t, L } = projParam(w, best.a, best.b); return { p: along(best, Math.max(0, Math.min(L, t))) }; }
  }
  return { p: w };
}
/** Nächster freier Großbuchstabe (A, B, C … Z, A1, B1 …); „S“ bleibt den Schnittpunkten S1, S2 … und „B1, B2 …“ den Bögen vorbehalten */
function nextLabel() {
  const used = new Set(S.objs.filter((o) => o.t === 'pt').map((o) => o.label));
  for (let n = 0; ; n++) for (let i = 0; i < 26; i++) { const l = String.fromCharCode(65 + i) + (n ? n : ''); if (!used.has(l) && !/^S\d*$|^B\d+$/.test(l)) return l; }
}
/** Schnittpunkte heißen immer S1, S2, S3 … (fortlaufend) */
function nextInterLabel() {
  let n = 0;
  for (const o of S.objs) { const m = o.t === 'pt' && /^S(\d+)$/.exec(o.label || ''); if (m) n = Math.max(n, +m[1]); }
  return 'S' + (n + 1);
}
/** Bögen heißen B1, B2, B3 …, ihre Endpunkte B1a und B1b */
function nextArcLabel() {
  let n = 0;
  for (const o of S.objs) { const m = /^B(\d+)[ab]?$/.exec(o.label || ''); if (m) n = Math.max(n, +m[1]); }
  return 'B' + (n + 1);
}
const ptAt = (p) => S.objs.find((q) => q.t === 'pt' && !q.off && dist(q.p, p) < 0.6);
/** Definierende Punkte eines neuen Objekts (Streckenenden, Kreis-/Bogenmittelpunkt, Bogenenden) anlegen, falls dort noch kein Punkt liegt. Den Namen vergibt nameVisible() */
function nameDefPoints(...ps) {
  if (!S.labels) return;
  for (const p of ps) if (!ptAt(p)) S.objs.push({ t: 'pt', p: { x: p.x, y: p.y }, label: '', c: S.color, def: true });
}
/** Wovon ist p ein definierender Punkt? */
function rolesAt(p) {
  const r = { seg: false, arc: false, mid: false }, at = (q) => dist(q, p) < 0.6;
  for (const o of S.objs) {
    if (o.t === 'seg') { if (at(o.a) || at(o.b)) r.seg = true; }
    else if (o.t === 'circ') { if (at(o.m)) r.mid = true; }
    else if (o.t === 'arc') { if (at(o.m)) r.mid = true; if (at(arcPt(o, 0)) || at(arcPt(o, 1))) r.arc = true; }
  }
  return r;
}
/** Automatisch angelegte Endpunkte, die laut Einstellung nicht gezeichnet werden. Sie bleiben vorhanden (Einrasten, Verschieben); Mittelpunkte und selbst gesetzte Punkte sind nie betroffen */
function hiddenPts() {
  const h = new Set(); if (S.segEnds && S.arcEnds) return h;
  for (const o of S.objs) if (o.t === 'pt' && o.def) {
    const r = rolesAt(o.p);
    if (!r.mid && (r.seg || r.arc) && !(r.seg && S.segEnds) && !(r.arc && S.arcEnds)) h.add(o);
  }
  return h;
}
/** Bogenenden, deren Name laut Einstellung nicht angezeigt wird (das Kreuz bleibt) */
function mutedPts() {
  const m = new Set(); if (S.arcNames) return m;
  for (const o of S.objs) if (o.t === 'pt' && o.def && o.label) {
    if (/^B\d+[ab]$/.test(o.label)) { m.add(o); continue; }
    const r = rolesAt(o.p); if (r.arc && !r.seg && !r.mid) m.add(o);
  }
  return m;
}
/** Sichtbare, noch namenlose Punkte benennen. Ausgeblendete bekommen keinen Namen, damit in A, B, C … keine Lücken entstehen */
function nameVisible() {
  if (!S.labels || !S.objs.some((o) => o.def && !o.label)) return;
  const h = hiddenPts();
  for (const o of S.objs) if (o.def && !o.label && !h.has(o)) o.label = arcEndLabel(o.p) || nextLabel();
}
function arcEndLabel(p) {
  for (const o of S.objs) if (o.t === 'arc' && o.label) for (const t of [0, 1]) {
    const l = o.label + 'ab'[t]; if (dist(arcPt(o, t), p) < 0.6 && !S.objs.some((q) => q.label === l)) return l;
  }
  return null;
}
/** Löschen: ausgeblendete Endpunkte verschwinden mit ihrem Objekt, statt danach plötzlich sichtbar zu werden */
function removing(fn) {
  const h = hiddenPts(); fn();
  if (h.size) S.objs = S.objs.filter((o) => { if (!h.has(o)) return true; const r = rolesAt(o.p); return r.seg || r.arc || r.mid; });
}
/** Ausgeblendeten Endpunkt zu einem normalen, sichtbaren Punkt machen */
function promotePt(o) { delete o.def; if (!o.label && S.labels) o.label = arcEndLabel(o.p) || nextLabel(); }

/** Stabile Objekt-ID (wird beim ersten Bedarf vergeben und mitgespeichert). Anders als die Listenposition ändert sie sich durch Löschen, Stutzen oder Rückgängig nicht */
function idOf(o) {
  if (!o.id) { let m = S.nid || 0; for (const q of S.objs) if (q.id > m) m = q.id; o.id = S.nid = m + 1; }
  return o.id;
}
const byId = (id) => S.objs.find((q) => q.id === id) || null;

/* ---------- Verlauf (Rückgängig) & Speichern ---------- */
let hist = [], hidx = -1;
let rev = 0;         // zählt bei jeder Änderung der Konstruktion hoch (macht die vorgezeichnete Ebene ungültig)
/** Verlaufsschritt: ein JSON-Text je Objekt; unveränderte Objekte teilen sich den Text mit dem vorigen Schritt (spart viel Speicher) */
function snapshot() { const old = new Map((hist[hidx] || []).map((t) => [t, t])); return S.objs.map((o) => { const t = JSON.stringify(o); return old.get(t) || t; }); }
const fromSnapshot = (h) => JSON.parse('[' + h.join(',') + ']');
function record() {
  S.objs = S.objs.filter((o) => !o.off || (o.src && o.src.every(byId)));   // ausgeblendete Schnittpunkte ohne Elternobjekte entfernen
  nameVisible();
  const snap = snapshot(); rev++;
  hist = hist.slice(0, hidx + 1); hist.push(snap); if (hist.length > 200) hist.shift(); hidx = hist.length - 1;
  updUndo(); persist(); renderDesc();
}
function undo() { S.sel = -1; clearLasso(); if (hidx > 0) { hidx--; S.objs = fromSnapshot(hist[hidx]); nameVisible(); rev++; updUndo(); persist(); renderDesc(); draw(); } }
function redo() { S.sel = -1; clearLasso(); if (hidx < hist.length - 1) { hidx++; S.objs = fromSnapshot(hist[hidx]); nameVisible(); rev++; updUndo(); persist(); renderDesc(); draw(); } }
function updUndo() { $('btnUndo').disabled = hidx <= 0; $('btnRedo').disabled = hidx >= hist.length - 1; }
const KEY = 'mathevisu.v1';
/** Speichern kurz aufschieben: Mausrad und Drehen rufen es sehr oft auf. Beim Verlassen der Seite wird sofort gespeichert */
let persistT = 0;
function persist() { if (!persistT) persistT = setTimeout(persistNow, 250); }
function flushPersist() { if (persistT) persistNow(); }
window.addEventListener('pagehide', flushPersist);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPersist(); });
function persistNow() {
  clearTimeout(persistT); persistT = 0;
  try {
    const { objs, geo, tool, color, thick, dash, measure, bg, snap, labels, geoPdf, compass, segEnds, arcEnds, arcNames, bgV, frame, copyTransparent, nid, descDock, descOpen } = S;
    localStorage.setItem(KEY, JSON.stringify({ objs, geo, tool, color, thick, dash, measure, bg: bg === 'camera' ? 'grid' : bg, snap, labels, geoPdf, compass, segEnds, arcEnds, arcNames, bgV, frame, copyTransparent, nid, descDock, descOpen }));
  } catch (e) { }
}
function restore() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o) { Object.assign(S, o, { geo: { ...S.geo, ...(o.geo || {}) } }); if (!o.bgV && S.bg === 'white') S.bg = 'grid'; /* früher war Weiß vorgegeben: einmalig auf kariert umstellen */ } } catch (e) { }
}

/* ---------- Zeichnen ---------- */
function resize() {
  const dpr = window.devicePixelRatio || 1;
  board.width = Math.round(W() * dpr); board.height = Math.round(H() * dpr);
  draw();
}
let live = null;     // Vorschau beim Zeichnen
let hoverEdge = null, rotating = false;

/** Neuzeichnen: höchstens einmal pro Bildschirmbild (Stift und Finger liefern oft mehr Ereignisse, als der Bildschirm zeigen kann) */
let rafId = 0;
function draw() { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; drawNow(); }); }
function drawNow() {
  const dpr = board.width / Math.max(1, W());
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = W(), h = H(), v = S.view, lsel = lasso && S.tool === 'lasso' ? new Set(lasso.idx) : null, size = [v.k, w, h, dpr].join();
  const paint = (c, pw, ph, pv) => render(c, pw, ph, pv, { geo: false, live: false, px: 1, bgFill: S.bg !== 'camera', sel: S.sel, lsel });
  // Ausgewähltes und gerade veränderte Objekte immer direkt zeichnen
  const direct = S.sel >= 0 || lsel || (act && ['ptmove', 'erase', 'lassoxf'].includes(act.kind));
  if (!drawLayer(objLayer, direct ? null : [rev, S.objs.length, S.bg, S.measure, S.segEnds, S.arcEnds, S.arcNames, size].join(), v, dpr, paint)) paint(ctx, w, h, v);
  if (live) drawLive(ctx, v, 1);
  if (S.geo.on) {
    const moving = act && (act.kind === 'geo' || act.kind === 'rot' || (act.kind === 'two' && act.geo));
    const body = !moving && drawLayer(geoLayer, [S.geo.x, S.geo.y, S.geo.deg, logoImg.complete, size].join(), v, dpr, (c, pw, ph, pv) => {
      const o = toScreen(S.geo, pv); c.clearRect(0, 0, pw, ph); c.save(); c.translate(o.x, o.y); c.rotate(rad()); c.scale(pv.k, pv.k); geoBody(c, pv.k, 1, 1); c.restore();
    });
    drawGeo(ctx, v, 1, true, body);
  }
  drawLasso(ctx);
  if (live && (live.t === 'circ' || live.t === 'arc')) { if (S.compass) drawCompass(ctx, S.view); drawRadiusLabel(ctx, S.view); }
  if (live && live.snapAt) drawSnapRing(ctx, live.snapAt); else if (hoverSnap) drawSnapRing(ctx, hoverSnap);
  if (S.frame) drawFrame(ctx);
  const deg = norm360(Math.round(S.geo.deg));
  $('geoAngle').textContent = deg + '°';
}

/* Vorgezeichnete Ebenen: Konstruktion und Geodreieck liegen als fertige Bilder bereit, solange sie sich nicht ändern.
 * So muss beim Zeichnen nur die Vorschau neu gemalt werden. Der Rand ringsum reicht, um die Ansicht ein Stück zu verschieben */
const LAYER_PAD = 128;
const objLayer = { key: null, cv: null }, geoLayer = { key: null, cv: null };
/** Ebene einblenden. false = (noch) nicht verwendbar, dann direkt zeichnen: Angelegt wird sie erst, wenn zwei Bilder nacheinander gleich wären (also nicht beim Zoomen) */
function drawLayer(L, key, v, dpr, paint) {
  if (key === null || key !== L.key) { L.key = key; L.ok = false; return false; }
  const P = LAYER_PAD;
  if (!L.ok || Math.abs(v.ox - L.ox) > P || Math.abs(v.oy - L.oy) > P) {
    const w = W() + 2 * P, h = H() + 2 * P, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (!L.cv) L.cv = document.createElement('canvas');
    if (L.cv.width !== cw || L.cv.height !== ch) { L.cv.width = cw; L.cv.height = ch; }
    const c = L.cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    L.ox = v.ox; L.oy = v.oy; L.ok = true;
    paint(c, w, h, { k: v.k, ox: v.ox + P, oy: v.oy + P });
  }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (L === objLayer) ctx.globalCompositeOperation = 'copy';   // ersetzt das alte Bild
  ctx.drawImage(L.cv, Math.round((v.ox - L.ox - P) * dpr), Math.round((v.oy - L.oy - P) * dpr)); ctx.restore();
  return true;
}

function render(c, w, h, v, o) {
  if (o.clear !== false) c.clearRect(0, 0, w, h);
  const px = o.px;
  // Hintergrund
  if (o.bgFill) {
    c.fillStyle = S.bg === 'board' ? '#1f2b25' : '#ffffff'; c.fillRect(0, 0, w, h);
    if (S.bg === 'grid') drawGrid(c, w, h, v, px);
  }
  // Objekte
  const hid = hiddenPts(), mute = mutedPts();
  S.objs.forEach((ob, i) => {
    if (ob.off || (hid.has(ob) && i !== o.sel)) return;
    if (mute.has(ob)) ob = { ...ob, label: '' };
    if (i === o.sel || (o.lsel && o.lsel.has(i))) { c.save(); c.shadowColor = '#F8B933'; c.shadowBlur = 14 * px; drawObj(c, { ...ob, thick: true }, v, px); drawObj(c, { ...ob, thick: true }, v, px); c.restore(); }
    drawObj(c, ob, v, px);
  });
  if (o.live && live) drawLive(c, v, px);
  if (o.geo) drawGeo(c, v, px, o.live);
}

function drawGrid(c, w, h, v, px) {
  const step = 5 * v.k; if (step < 6) return;
  const x0 = ((v.ox % step) + step) % step, y0 = ((v.oy % step) + step) % step;
  c.lineWidth = 1 * px; c.strokeStyle = '#c9dcef';
  c.beginPath();
  for (let x = x0; x < w; x += step) { c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, h); }
  for (let y = y0; y < h; y += step) { c.moveTo(0, Math.round(y) + 0.5); c.lineTo(w, Math.round(y) + 0.5); }
  c.stroke();
}

function label(c, text, x, y, color, px, size = 16, align = 'center') {
  c.font = `700 ${size * px}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  c.textAlign = align; c.textBaseline = 'middle';
  c.lineWidth = (size > 12 ? 4 : 3) * px; c.lineJoin = 'round';
  c.strokeStyle = S.bg === 'board' ? 'rgba(31,43,37,.92)' : 'rgba(255,255,255,.92)';
  c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
}
const TXT = 14;   // Schriftgröße der Namen und Maße in der Konstruktion (px)
const lw = (ob, px) => (ob.thick ? 6 : 3) * px;
/** Linienart: 0 durchgezogen, 1 gestrichelt, 2 gepunktet (alte Dateien ohne Angabe = durchgezogen) */
function dashOf(ob, px) { const w = lw(ob, px); return ob.ds === 1 ? [w * 3.5, w * 2.2] : ob.ds === 2 ? [0.01, w * 2.2] : []; }

function drawSegLen(c, a, b, color, px, len) {
  if (len < 1) return;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  let nx = -(b.y - a.y), ny = b.x - a.x; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  if (ny > 0) { nx = -nx; ny = -ny; }
  label(c, fmtCm(len), mx + nx * 14 * px, my + ny * 14 * px, color, px, TXT);
}

function drawObj(c, ob, v, px) {
  const col = colorOf(ob.c);
  c.strokeStyle = col; c.fillStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
  c.setLineDash(['seg', 'path', 'circ', 'arc'].includes(ob.t) ? dashOf(ob, px) : []);
  if (ob.t === 'seg') {
    const a = toScreen(ob.a, v), b = toScreen(ob.b, v);
    c.lineWidth = lw(ob, px); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    if (S.measure) drawSegLen(c, a, b, col, px, dist(ob.a, ob.b));
  } else if (ob.t === 'path') {
    c.lineWidth = lw(ob, px); c.beginPath();
    ob.pts.forEach((p, i) => { const s = toScreen(p, v); i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); });
    if (ob.pts.length === 1) { const s = toScreen(ob.pts[0], v); c.lineTo(s.x + 0.1, s.y); }
    c.stroke();
  } else if (ob.t === 'pt') {
    const s = toScreen(ob.p, v), r = 6 * px;
    c.lineWidth = 3 * px; c.beginPath(); c.moveTo(s.x - r, s.y - r); c.lineTo(s.x + r, s.y + r); c.moveTo(s.x + r, s.y - r); c.lineTo(s.x - r, s.y + r); c.stroke();
    if (ob.label) label(c, ob.label, s.x + 10 * px, s.y - 12 * px, col, px, TXT, 'left');
  } else if (ob.t === 'circ') {
    const m = toScreen(ob.m, v);
    c.lineWidth = lw(ob, px); c.beginPath(); c.arc(m.x, m.y, ob.r * v.k, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(m.x, m.y, 2.5 * px, 0, Math.PI * 2); c.fill();
    if (S.measure && !ob.live) label(c, 'r = ' + fmtCm(ob.r), m.x, m.y + 20 * px, col, px, TXT);   // unter dem Mittelpunkt, der Name steht darüber
  } else if (ob.t === 'ang') {
    drawAngle(c, ob.v, ob.a, ob.b, col, v, px);
  } else if (ob.t === 'arc') {
    const m = toScreen(ob.m, v);
    c.lineWidth = lw(ob, px); c.beginPath(); c.arc(m.x, m.y, ob.r * v.k, ob.a0, ob.a0 + ob.sw, ob.sw < 0); c.stroke();
    c.beginPath(); c.arc(m.x, m.y, 2.5 * px, 0, Math.PI * 2); c.fill();
    const mid = ob.a0 + ob.sw * 0.75, rr = ob.r * v.k;   // Maße im hinteren Teil des Bogens, Name im vorderen: in der Mitte kreuzen sich Bögen meistens
    if (ob.label) { const q = ob.a0 + ob.sw * 0.25; label(c, ob.label, m.x + Math.cos(q) * (rr - 16 * px), m.y + Math.sin(q) * (rr - 16 * px), col, px, TXT); }   // Name innen, Maße außen
    if (S.measure && !ob.live) {
      label(c, fmtCm(ob.r) + ' · ' + fmtDeg(Math.abs(ob.sw) * 180 / Math.PI), m.x + Math.cos(mid) * (rr + 10 * px + Math.abs(Math.cos(mid)) * 38 * px), m.y + Math.sin(mid) * (rr + 15 * px), col, px, TXT);
    }
  }
  c.setLineDash([]);
}

function angleValue(vx, a, b) {
  let d = Math.abs(Math.atan2(a.y - vx.y, a.x - vx.x) - Math.atan2(b.y - vx.y, b.x - vx.x)) * 180 / Math.PI;
  return d > 180 ? 360 - d : d;
}
function drawAngle(c, vw, aw, bw, col, v, px) {
  const vs = toScreen(vw, v), as = toScreen(aw, v), bs = toScreen(bw, v);
  let t1 = Math.atan2(as.y - vs.y, as.x - vs.x), t2 = Math.atan2(bs.y - vs.y, bs.x - vs.x);
  let d = t2 - t1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  const r = 34 * px, val = angleValue(vw, aw, bw);
  c.save(); c.globalAlpha = 0.18; c.beginPath(); c.moveTo(vs.x, vs.y); c.arc(vs.x, vs.y, r, t1, t1 + d, d < 0); c.closePath(); c.fill(); c.restore();
  c.lineWidth = 2.5 * px; c.beginPath();
  if (Math.abs(val - 90) < 0.05) { // rechter Winkel: Viertelkreis mit Punkt
    c.arc(vs.x, vs.y, r, t1, t1 + d, d < 0); c.stroke();
    const mid = t1 + d / 2; c.beginPath(); c.arc(vs.x + Math.cos(mid) * r * 0.5, vs.y + Math.sin(mid) * r * 0.5, 2.5 * px, 0, Math.PI * 2); c.fill();
  } else { c.arc(vs.x, vs.y, r, t1, t1 + d, d < 0); c.stroke(); }
  // Schenkel andeuten, falls nicht gezeichnet
  c.save(); c.setLineDash([5 * px, 5 * px]); c.lineWidth = 1.5 * px; c.globalAlpha = 0.6; c.beginPath();
  c.moveTo(vs.x, vs.y); c.lineTo(as.x, as.y); c.moveTo(vs.x, vs.y); c.lineTo(bs.x, bs.y); c.stroke(); c.restore();
  const mid = t1 + d / 2;
  label(c, fmtDeg(val), vs.x + Math.cos(mid) * (r + 21 * px), vs.y + Math.sin(mid) * (r + 21 * px), col, px, TXT);
}

function drawLive(c, v, px) {
  if (live.t === 'lasso') return;   // wird in drawLasso gezeichnet
  const col = colorOf(S.color);
  c.strokeStyle = col; c.fillStyle = col; c.lineCap = 'round';
  if (live.t === 'seg' || live.t === 'path' || live.t === 'circ') drawObj(c, { ...live, live: true, c: S.color, thick: S.thick, ds: S.dash }, v, px);
  if (live.t === 'seg') { const b = toScreen(live.b, v); label(c, fmtCm(dist(live.a, live.b)), b.x + 18, b.y - 22, col, px, 18, 'left'); }
  if (live.t === 'circ') { const m = toScreen(live.m, v); c.save(); c.setLineDash([6, 6]); c.lineWidth = 2; c.beginPath(); c.moveTo(m.x, m.y); const e = toScreen(live.e, v); c.lineTo(e.x, e.y); c.stroke(); c.restore(); }
  if (live.t === 'arc') {
    const m = toScreen(live.m, v);
    c.save(); c.setLineDash([6, 6]); c.lineWidth = 1.5; c.globalAlpha = 0.5; c.beginPath(); c.arc(m.x, m.y, live.r * v.k, 0, Math.PI * 2); c.stroke(); c.restore();
    if (live.stage === 2) drawObj(c, { t: 'arc', live: true, m: live.m, r: live.r, a0: live.a0, sw: live.sw, c: S.color, thick: S.thick, ds: S.dash }, v, px);
    const e = toScreen(tipPt(), v);
    c.save(); c.setLineDash([6, 6]); c.lineWidth = 2; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(e.x, e.y); c.stroke(); c.restore();
  }
  if (live.t === 'framedraw') { /* wird in drawFrame gezeichnet */ }
  if (live.t === 'angpick') {
    live.pts.forEach((p) => { const s = toScreen(p, v); c.beginPath(); c.arc(s.x, s.y, 7, 0, Math.PI * 2); c.fillStyle = '#F8B933'; c.fill(); });
    if (live.pts.length >= 2) { const a = toScreen(live.pts[0], v), b = toScreen(live.pts[1], v); c.strokeStyle = '#F8B933'; c.lineWidth = 2; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
  }
}
/** Fangpunkt sichtbar machen: gelber Ring mit dunklem Rand, daneben der Name des Punkts */
let hoverSnap = null;
function drawSnapRing(c, p) {
  const s = toScreen(p), n = ptName(p);
  c.save(); c.setLineDash([]);
  c.lineWidth = 6; c.strokeStyle = 'rgba(26,26,26,.85)'; c.beginPath(); c.arc(s.x, s.y, 12, 0, Math.PI * 2); c.stroke();
  c.lineWidth = 3.5; c.strokeStyle = '#F8B933'; c.beginPath(); c.arc(s.x, s.y, 12, 0, Math.PI * 2); c.stroke();
  if (n) label(c, n, s.x + 18, s.y + 20, inkColor(), 1, 18, 'left');
  c.restore();
}
/** Vorschau des Fangpunkts (Maus: beim Überfahren, Finger/Stift: solange aufgesetzt) für die Werkzeuge, die Punkte fangen */
function showSnap(w) {
  const on = S.snap && ['line', 'circle', 'arc', 'point', 'angle'].includes(S.tool) && !(live && live.t === 'arc' && live.stage === 2);
  const np = on ? nearestPoint(w) : null, p = np ? np.p : null;
  if ((p && hoverSnap && dist(p, hoverSnap) < 1e-9) || (!p && !hoverSnap)) return;
  hoverSnap = p; draw();
}

/* Das Geodreieck */
/** Beim Verschieben/Drehen wird der (unveränderliche) Körper als fertiges Bild gedreht statt jedes Mal neu gemalt – das ist am hochauflösenden iPad deutlich flüssiger */
let geoSprite = null;
function geoSpriteFor(k, dev) {
  if (geoSprite && geoSprite.k === k && geoSprite.dev === dev) return geoSprite;
  const s = dev * k, pad = 28 / k + 2, x0 = -HYP - pad, y0 = -APEX - pad, w = 2 * HYP + 2 * pad, h = APEX + 2 * pad;
  if (w * s > 4096 || h * s > 4096) return null;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s);
  const x = cv.getContext('2d'); x.setTransform(s, 0, 0, s, -x0 * s, -y0 * s);
  geoBody(x, k, 1, dev);
  return (geoSprite = { k, dev, cv, x0, y0, w: cv.width / s, h: cv.height / s });
}
/** bodyDone: Körper liegt schon auf der Zeichenfläche (aus der vorgezeichneten Ebene) */
function drawGeo(c, v, px, interactive, bodyDone = false) {
  const k = v.k, a = rad();
  const o = toScreen({ x: S.geo.x, y: S.geo.y }, v);
  c.save(); c.translate(o.x, o.y); c.rotate(a); c.scale(k, k);
  const u = px / k;   // 1 Bildschirm-Pixel in mm
  const moving = interactive && act && (act.kind === 'geo' || act.kind === 'rot' || (act.kind === 'two' && act.geo));
  const spr = moving ? geoSpriteFor(k, board.width / Math.max(1, W())) : null;
  if (bodyDone) { /* schon gezeichnet */ } else if (spr) c.drawImage(spr.cv, spr.x0, spr.y0, spr.w, spr.h); else geoBody(c, k, px, px);
  geoOverlay(c, v, px, interactive, k, a, u);
}
/** Körper mit Skalen (Zeichenfläche bereits in mm, Ursprung = Nullpunkt). sh: Skalierung für den Schatten */
function geoBody(c, k, px, sh) {
  const u = px / k;
  c.lineCap = 'butt'; c.lineJoin = 'miter';   // unabhängig davon, was vorher gezeichnet wurde
  c.beginPath(); c.moveTo(-HYP, 0); c.lineTo(HYP, 0); c.lineTo(0, -APEX); c.closePath();
  c.save(); c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 14 * sh; c.shadowOffsetY = 4 * sh;
  c.fillStyle = 'rgba(226,240,255,.62)'; c.fill(); c.restore();
  c.lineWidth = 1.6 * u; c.strokeStyle = 'rgba(29,53,87,.9)'; c.stroke();
  c.save(); c.clip();
  // Rand innen etwas kräftiger
  c.lineWidth = 3 * u; c.strokeStyle = 'rgba(55,134,212,.25)'; c.stroke();
  const ink = '#14304f';
  c.strokeStyle = ink; c.fillStyle = ink;
  // Parallele Linien zur Hypotenuse im Abstand von 5 mm (volle cm etwas kräftiger)
  c.globalAlpha = 0.3;
  for (let y = 5; y < APEX; y += 5) {
    const cm = y % 10 === 0, hw = HYP * (1 - y / APEX);
    c.lineWidth = (cm ? 1 : 0.6) * u; c.beginPath(); c.moveTo(-hw, -y); c.lineTo(hw, -y); c.stroke();
  }
  c.globalAlpha = 1;
  // Mittellinie zur Spitze
  c.lineWidth = 0.9 * u; c.beginPath(); c.moveTo(0, -3); c.lineTo(0, -APEX); c.stroke();
  // mm-Skala auf der Hypotenuse
  const showMm = k * 1 >= 3.2 * px;
  for (let i = -70; i <= 70; i++) {
    const big = i % 10 === 0, mid = i % 5 === 0;
    if (!big && !mid && !showMm) continue;
    const len = big ? 5 : mid ? 3.4 : 2.1;
    c.lineWidth = (big ? 1.4 : 0.9) * u; c.beginPath(); c.moveTo(i, 0); c.lineTo(i, -len); c.stroke();
  }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const fs = Math.max(3.6, 13 * u);
  c.font = `700 ${fs}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  for (let i = -7; i <= 7; i++) c.fillText(String(Math.abs(i)), i * 10, -5.8 - 0.6);
  // Zwei mm-Skalen entlang der Höhe, seitlich versetzt (links/rechts der Mittellinie), Nullpunkt an der Hypotenuse
  const SC_X = 15, SC_LEN = 40;
  c.lineWidth = 0.9 * u;
  for (const sd of [-1, 1]) {
    const x0 = sd * SC_X;
    c.lineWidth = 0.9 * u; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0, -SC_LEN); c.stroke();
    for (let i = 0; i <= SC_LEN; i++) {
      const big = i % 10 === 0, mid = i % 5 === 0;
      if (!big && !mid && !showMm) continue;
      const len = big ? 4.2 : mid ? 3 : 1.9;
      c.lineWidth = (big ? 1.3 : 0.8) * u; c.beginPath(); c.moveTo(x0, -i); c.lineTo(x0 + sd * len, -i); c.stroke();
    }
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const fs3 = Math.max(3.2, 11 * u);
  c.font = `700 ${fs3}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  for (let cm = 2; cm <= SC_LEN / 10; cm++) for (const sd of [-1, 1]) c.fillText(String(cm), sd * (SC_X - 4.5), -cm * 10);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.font = `700 ${fs}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  // Winkelskala an den Katheten (wie beim echten Geodreieck): Strahl vom Nullpunkt bis zur Kante
  const edgeR = (cx, cy) => APEX / (Math.abs(cx) - cy);
  const showDeg = k * 60 * Math.PI / 180 >= 2.6 * px;
  for (let d = 0; d <= 180; d++) {
    const ten = d % 10 === 0, five = d % 5 === 0;
    if (!five && !showDeg) continue;
    const t = Math.PI + d * Math.PI / 180, cx = Math.cos(t), cy = Math.sin(t), re = edgeR(cx, cy);
    const r0 = re - (ten ? 5 : five ? 3.4 : 2);
    c.lineWidth = (ten ? 1.1 : 0.7) * u;
    c.beginPath(); c.moveTo(cx * r0, cy * r0); c.lineTo(cx * re, cy * re); c.stroke();
  }
  const fs2 = Math.max(2.8, 11 * u);
  c.font = `600 ${fs2}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; c.textBaseline = 'middle';
  for (let d = 10; d <= 170; d += 10) {
    const t = Math.PI + d * Math.PI / 180, cx = Math.cos(t), cy = Math.sin(t), re = edgeR(cx, cy);
    c.fillStyle = ink; c.fillText(String(180 - d), cx * (re - 8), cy * (re - 8));          // außen: 0° rechts
    c.fillStyle = '#b3261e'; c.fillText(String(d), cx * (re - 14.5), cy * (re - 14.5));   // innen: 0° links
  }
  // feiner Halbkreis als Orientierung
  c.globalAlpha = 0.35; c.lineWidth = 0.8 * u; c.beginPath(); c.arc(0, 0, 40, Math.PI, 2 * Math.PI); c.stroke(); c.globalAlpha = 1;
  c.fillStyle = ink;
  // Logo und Name
  if (logoImg.complete && logoImg.naturalWidth) { c.globalAlpha = 0.92; c.drawImage(logoImg, -7, -27, 14, 14); c.globalAlpha = 1; }
  c.restore();
}
function geoOverlay(c, v, px, interactive, k, a, u) {
  c.lineCap = 'butt'; c.lineJoin = 'miter';
  // Nullpunkt
  c.lineWidth = 1.2 * u; c.strokeStyle = '#b3261e';
  c.beginPath(); c.arc(0, 0, 1.6, Math.PI, 2 * Math.PI); c.stroke();
  c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -3); c.stroke();
  // hervorgehobene Kante
  if (interactive && hoverEdge) {
    const e = hoverEdge.id, pts = { hyp: [[-HYP, 0], [HYP, 0]], l1: [[-HYP, 0], [0, -APEX]], l2: [[HYP, 0], [0, -APEX]] }[e];
    c.lineWidth = 5 * u; c.strokeStyle = 'rgba(248,185,51,.9)'; c.beginPath(); c.moveTo(...pts[0]); c.lineTo(...pts[1]); c.stroke();
  }
  // Drehgriff
  if (interactive) {
    const hr = Math.max(6, 22 * u);
    c.lineWidth = 1.2 * u; c.strokeStyle = 'rgba(29,53,87,.6)';
    c.beginPath(); c.moveTo(0, -APEX); c.lineTo(0, -APEX - HANDLE_D + hr); c.stroke();
    c.beginPath(); c.arc(0, -APEX - HANDLE_D, hr, 0, Math.PI * 2);
    c.fillStyle = rotating ? '#F8B933' : 'rgba(18,19,22,.85)'; c.fill();
    c.strokeStyle = '#F8B933'; c.lineWidth = 2 * u; c.stroke();
    c.save(); c.translate(0, -APEX - HANDLE_D); c.rotate(-a);
    c.strokeStyle = rotating ? '#1a1a1a' : '#fff'; c.lineWidth = 2.2 * u; c.beginPath(); c.arc(0, 0, hr * 0.5, -Math.PI * 0.9, Math.PI * 0.5); c.stroke();
    c.fillStyle = c.strokeStyle; c.beginPath(); const ex = Math.cos(Math.PI * 0.5) * hr * 0.5, ey = Math.sin(Math.PI * 0.5) * hr * 0.5;
    c.moveTo(ex - 3.5 * u, ey - 2 * u); c.lineTo(ex + 3 * u, ey + 3.5 * u); c.lineTo(ex - 4 * u, ey + 4 * u); c.closePath(); c.fill();
    c.restore();
  }
  c.restore();
  if (interactive && rotating) {
    const h = toScreen(handlePos(), v);
    label(c, norm360(Math.round(S.geo.deg)) + '°', h.x, h.y - 46, '#b3261e', px, 26);
  }
}

/* ---------- Zirkel (Ansicht von oben) ---------- */
const LEG = 110;             // Schenkellänge (mm)
const TILT = 0.2;            // Blick fast senkrecht von oben: das Gelenk erscheint leicht neben der Linie Nadel–Stift
const PEN = 11;              // so weit (mm) erscheint das hintere Stiftende neben der Spitze
/** Zirkel zur laufenden Konstruktion: Nadel im Mittelpunkt, Stiftspitze auf dem Kreis, Gelenk und Griff darüber.
 *  Maßstäblich wie das Geodreieck, bei starkem Zoom aber begrenzt, damit er die Zeichnung nicht verdeckt */
function drawCompass(c, v) {
  const m = toScreen(live.m, v), e = toScreen(tipPt(), v);
  const u = Math.max(2, Math.min(6, v.k)), r = Math.hypot(e.x - m.x, e.y - m.y);
  const L = Math.max(LEG * u, r * 0.56), h = Math.sqrt(L * L - r * r / 4);   // sehr große Radien: Schenkel werden verlängert
  const mid = lerp(m, e, 0.5), nr = r || 1;
  const side = r < 0.5 ? { x: 0, y: -1 } : { x: (e.y - m.y) / nr, y: -(e.x - m.x) / nr };   // Versatz quer zur Öffnung: dreht sich mit, die Stiftspitze bleibt immer sichtbar
  const top = { x: mid.x + side.x * h * TILT, y: mid.y + side.y * h * TILT };
  const line = (a, b, w, col) => { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); };
  /** Schenkelstück, das zum Gelenk hin breiter wird; Licht von links oben */
  const taper = (a, b, wa, wb, fill, edge) => {
    const d = dist(a, b); if (d < 0.5) return; const nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
    c.beginPath(); c.moveTo(a.x + nx * wa, a.y + ny * wa); c.lineTo(b.x + nx * wb, b.y + ny * wb); c.lineTo(b.x - nx * wb, b.y - ny * wb); c.lineTo(a.x - nx * wa, a.y - ny * wa); c.closePath();
    let f = fill;
    if (Array.isArray(fill)) { f = c.createLinearGradient(a.x + nx * wb, a.y + ny * wb, a.x - nx * wb, a.y - ny * wb); fill.forEach((q, i) => f.addColorStop(i / (fill.length - 1), q)); }
    c.fillStyle = f; c.fill(); c.lineWidth = 1; c.strokeStyle = edge; c.stroke();
  };
  const disc = (x, y, rr, a, b) => {
    const g = c.createRadialGradient(x - rr * 0.35, y - rr * 0.4, rr * 0.1, x, y, rr); g.addColorStop(0, a); g.addColorStop(1, b);
    c.beginPath(); c.arc(x, y, rr, 0, Math.PI * 2); c.fillStyle = g; c.fill(); c.lineWidth = 1; c.strokeStyle = '#2b3138'; c.stroke();
  };
  const STEEL = ['#8b949e', '#f3f5f7', '#a9b1ba', '#6f7882'], EDGE = '#3d454e';
  c.save(); c.setLineDash([]); c.lineCap = 'round'; c.lineJoin = 'round';
  // Schatten auf dem Blatt: an den Spitzen anliegend, zum Gelenk hin weiter entfernt
  const sh = { x: mid.x + h * 0.1, y: mid.y + h * 0.05 }, SH = 'rgba(0,0,0,.10)';
  c.lineWidth = 4 * u; c.strokeStyle = SH; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(sh.x, sh.y); c.lineTo(e.x, e.y); c.stroke();
  // Nadelschenkel
  line(m, lerp(m, top, 0.16), Math.max(1.6, 0.7 * u), '#4a525b');
  taper(lerp(m, top, 0.12), top, 1.1 * u, 2.6 * u, STEEL, EDGE);
  // Stiftschenkel; der Bleistift steht steil in der Klemme: von oben sieht man vor allem sein hinteres Ende, der Schaft ist stark verkürzt
  const dl = dist(e, top) || 1, ax = { x: (top.x - e.x) / dl, y: (top.y - e.y) / dl }, pen = (d) => ({ x: e.x + ax.x * d * u, y: e.y + ax.y * d * u });
  const YEL = ['#c98a0a', '#F8B933', '#ffdc8a', '#d9980f'], ink = colorOf(S.color);
  taper(pen(PEN * 0.6), top, 1.5 * u, 2.6 * u, STEEL, EDGE);
  taper(e, pen(PEN * 0.3), 0.3 * u, 1.7 * u, '#ecd2a4', '#7a5608');
  taper(e, pen(PEN * 0.11), 0.3 * u, 0.8 * u, ink, ink);
  taper(pen(PEN * 0.3), pen(PEN * 0.6), 1.7 * u, 2.3 * u, YEL, '#7a5608');
  const cl = pen(PEN * 0.6); disc(cl.x, cl.y, 3.6 * u, '#6b747e', '#2b3138');
  taper(cl, pen(PEN), 2.3 * u, 2.9 * u, YEL, '#7a5608');
  const pe = pen(PEN), pa = Math.atan2(ax.y, ax.x) + Math.PI / 6;
  const hex = (rr) => { c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(pe.x + Math.cos(pa + i * Math.PI / 3) * rr, pe.y + Math.sin(pa + i * Math.PI / 3) * rr); c.closePath(); };
  hex(3.4 * u); c.fillStyle = '#F8B933'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#7a5608'; c.stroke();
  c.beginPath(); c.arc(pe.x, pe.y, 2.4 * u, 0, Math.PI * 2); c.fillStyle = '#ecd2a4'; c.fill();
  c.beginPath(); c.arc(pe.x, pe.y, 0.95 * u, 0, Math.PI * 2); c.fillStyle = ink; c.fill(); c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke();
  // Gelenk und gerändelter Griff, fast genau von oben gesehen
  disc(top.x, top.y, 5.6 * u, '#eef1f4', '#7d8791');
  const kn = { x: top.x + side.x * 16 * u * TILT, y: top.y + side.y * 16 * u * TILT };
  line(top, kn, 5 * u, '#2b3138');
  disc(kn.x, kn.y, 2.8 * u, '#79838d', '#23282e');
  c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,.35)'; c.beginPath();
  for (let i = 0; i < 16; i++) { const t = i * Math.PI / 8; c.moveTo(kn.x + Math.cos(t) * 2.1 * u, kn.y + Math.sin(t) * 2.1 * u); c.lineTo(kn.x + Math.cos(t) * 2.7 * u, kn.y + Math.sin(t) * 2.7 * u); }
  c.stroke();
  c.restore();
}
/** Messwert außen neben der Stiftspitze, dort verdeckt ihn der Zirkel nicht */
function drawRadiusLabel(c, v) {
  if (live.r < 1) return;
  const m = toScreen(live.m, v), e = toScreen(tipPt(), v), r = dist(m, e) || 1;
  label(c, live.t === 'circ' || live.stage === 1 ? 'r = ' + fmtCm(live.r) : fmtDeg(Math.abs(live.sw) * 180 / Math.PI), e.x + (e.x - m.x) / r * 62, e.y + (e.y - m.y) / r * 32, colorOf(S.color), 1, 18);
}

/* ---------- Kreisbögen ---------- */
const normPi = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a <= -Math.PI) a += 2 * Math.PI; return a; };
function arcPt(o, t) { const a = o.a0 + t * o.sw; return { x: o.m.x + Math.cos(a) * o.r, y: o.m.y + Math.sin(a) * o.r }; }
/** Lage eines Punktes auf dem Bogen als 0…1, oder null wenn außerhalb */
function arcParam(o, w) {
  const a = Math.atan2(w.y - o.m.y, w.x - o.m.x);
  let d = (a - o.a0) * Math.sign(o.sw || 1); d = ((d % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const t = d / Math.abs(o.sw); return t <= 1 + 1e-9 ? Math.min(1, t) : null;
}
function startArc(w) { const s = snap(w); act = { kind: 'arc1' }; live = { t: 'arc', m: s.p, r: 0, a0: 0, sw: 0, stage: 1, snapAt: s.pt ? s.p : null }; hint('Zum Startpunkt des Bogens ziehen (legt den Radius fest)', true); draw(); }
function moveArcRadius(w) {
  const np = nearestPoint(w); const tgt = np && dist(np.p, live.m) > 0.5 ? np.p : w;
  const d = dist(live.m, tgt) || 1; live.r = np ? d : Math.round(d); live.a0 = Math.atan2(tgt.y - live.m.y, tgt.x - live.m.x);
  live.snapAt = np ? np.p : null; draw();
}
/** Stiftspitze des Zirkels: beim Aufziehen eines Bogens dort, wo die Hand gerade ist – nicht unbedingt an einem Bogenende */
function tipPt() {
  if (live.t === 'circ') return live.e;
  return live.pen === undefined ? arcPt(live, 1) : arcPt({ ...live, a0: live.pen, sw: 0 }, 0);
}
function arcSweepStart(w) {
  if (live.hovered) return;                 // mit der Maus schon aufgezogen: Klick beendet
  const a = Math.atan2(w.y - live.m.y, w.x - live.m.x);
  live.raw = normPi(a - live.th0); live.prev = a; arcSnapSweep(w); draw();
}
function arcSweepMove(w, fromHover) {
  const a = Math.atan2(w.y - live.m.y, w.x - live.m.x);
  if (live.raw === undefined) { live.raw = 0; live.prev = live.th0; }
  live.raw += normPi(a - live.prev); live.prev = a;
  if (fromHover !== false) live.hovered = live.hovered || fromHover === true;
  arcSnapSweep(w); draw();
}
/** Wie beim echten Zirkel: hin- und herfahren verlängert den Bogen nach beiden Seiten, er reicht immer zwischen den äußersten erreichten Stellen.
 *  Winkel zählen ab dem aufgespannten Punkt (th0); lo/hi: äußerste Stellen */
function arcSnapSweep(w) {
  const np = nearestPoint(w), L = live, R = L.r * S.view.k, full = 2 * Math.PI; let pen;
  if (np && Math.abs(dist(np.p, L.m) - L.r) * S.view.k < 8) { // genau auf vorhandenen Punkt
    const base = Math.atan2(np.p.y - L.m.y, np.p.x - L.m.x) - L.th0;
    pen = base + full * Math.round((L.raw - base) / full); L.snapAt = np.p;
  } else { pen = Math.round(L.raw * 180 / Math.PI) * Math.PI / 180; L.snapAt = null; }
  L.pen = L.th0 + pen;
  if (!L.away) { L.lo = L.hi = 0; L.away = Math.abs(L.raw) * R > 24; }   // kleines Zittern am Startpunkt zählt noch nicht
  L.lo = Math.min(L.lo, pen); L.hi = Math.max(L.hi, pen);
  let { lo, hi } = L; const tol = (L.snapAt ? 24 : 12) / R;   // knapp zu weit gefahren: ein kleines Stück zurück korrigiert das Ende
  if (pen > 0 && hi - pen <= tol) hi = pen; else if (pen < 0 && pen - lo <= tol) lo = pen;
  if (L.hi - L.lo >= full - 1e-6) { L.a0 = L.th0; L.sw = full; }
  else if (hi >= -lo) { L.a0 = L.th0 + lo; L.sw = hi - lo; } else { L.a0 = L.th0 + hi; L.sw = lo - hi; }
}
function finishArc() {
  const { m, r, a0, sw } = live; live = null; $('hint').hidden = true;
  if (Math.abs(sw) >= 2 * Math.PI - 1e-6) { S.objs.push({ t: 'circ', m, r, c: S.color, thick: S.thick, ds: S.dash }); nameDefPoints(m); }
  else { const o = { t: 'arc', m, r, a0, sw, label: S.labels ? nextArcLabel() : '', c: S.color, thick: S.thick, ds: S.dash }; S.objs.push(o); nameDefPoints(m, arcPt(o, 0), arcPt(o, 1)); }
  record(); draw();
}

/* ---------- Schnittpunkte & Stutzen (wie „Trim“ in FreeCAD) ---------- */
function geomOf(o) { return o.t === 'seg' ? { k: 's', a: o.a, b: o.b } : o.t === 'circ' ? { k: 'c', m: o.m, r: o.r } : o.t === 'arc' ? { k: 'c', m: o.m, r: o.r, arc: o } : null; }
function interSS(g, h, ext) {
  const rx = g.b.x - g.a.x, ry = g.b.y - g.a.y, sx = h.b.x - h.a.x, sy = h.b.y - h.a.y, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return [];
  const qx = h.a.x - g.a.x, qy = h.a.y - g.a.y, t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  return ext || (t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ? [{ x: g.a.x + t * rx, y: g.a.y + t * ry }] : [];
}
function interSC(g, c, ext) {
  const dx = g.b.x - g.a.x, dy = g.b.y - g.a.y, fx = g.a.x - c.m.x, fy = g.a.y - c.m.y;
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - c.r * c.r, D = B * B - 4 * A * C;
  if (D < 0 || A < 1e-12) return [];
  const out = []; const sq = Math.sqrt(D);
  for (const t of D < 1e-12 ? [-B / (2 * A)] : [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) if (ext || (t >= -1e-9 && t <= 1 + 1e-9)) out.push({ x: g.a.x + t * dx, y: g.a.y + t * dy });
  return out;
}
function interCC(c1, c2) {
  const d = dist(c1.m, c2.m); if (d < 1e-9 || d > c1.r + c2.r + 1e-9 || d < Math.abs(c1.r - c2.r) - 1e-9) return [];
  const a = (c1.r * c1.r - c2.r * c2.r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, c1.r * c1.r - a * a));
  const px = c1.m.x + a * (c2.m.x - c1.m.x) / d, py = c1.m.y + a * (c2.m.y - c1.m.y) / d;
  const rx = -(c2.m.y - c1.m.y) * h / d, ry = (c2.m.x - c1.m.x) * h / d;
  return h < 1e-9 ? [{ x: px, y: py }] : [{ x: px + rx, y: py + ry }, { x: px - rx, y: py - ry }];
}
/** ext: Strecken als unendliche Geraden und Bögen als volle Kreise behandeln */
function intersections(g, h, ext = false) {
  let pts = g.k === 's' && h.k === 's' ? interSS(g, h, ext) : g.k === 's' ? interSC(g, h, ext) : h.k === 's' ? interSC(h, g, ext) : interCC(g, h);
  if (!ext) for (const q of [g, h]) if (q.arc) pts = pts.filter((p) => arcParam(q.arc, p) !== null);
  return pts;
}
function trimAt(w) {
  const i = hitIndex(w, 18, (q) => q.t !== 'pt');   // die benannten Punkte an den Enden sollen das Stutzen nicht abfangen
  if (i < 0) { toast('Tippe direkt auf eine Linie, einen Kreis oder Bogen'); return; }
  const o = S.objs[i], g = geomOf(o);
  if (!g) { removing(() => S.objs.splice(i, 1)); record(); draw(); return; }
  const pts = [];
  S.objs.forEach((p, j) => { if (j === i) return; const h = geomOf(p); if (h) pts.push(...intersections(g, h)); });
  const keep = { c: o.c, thick: o.thick, ds: o.ds }; let pieces = [];
  if (o.id) for (const q of S.objs) if (q.isx && q.src && q.src.includes(o.id) && q.src.every(byId)) { initInter(q); q.ext = true; }   // Schnittpunkte bleiben auch dann, wenn ihr Stück weggeschnitten wird
  const EPS = 1e-6;
  if (o.t === 'seg' || o.t === 'arc') {
    const par = (p) => (o.t === 'seg' ? projParam(p, o.a, o.b).t / dist(o.a, o.b) : arcParam(o, p));
    const ts = pts.map(par).filter((t) => t !== null && t > EPS && t < 1 - EPS).sort((a, b) => a - b);
    const tc = par(o.t === 'seg' ? w : { x: o.m.x + (w.x - o.m.x), y: o.m.y + (w.y - o.m.y) }) ?? 0.5;
    const lo = ts.filter((t) => t < tc).pop() ?? 0, hi = ts.find((t) => t > tc) ?? 1;
    const part = (t0, t1) => o.t === 'seg'
      ? { t: 'seg', a: lerp(o.a, o.b, t0), b: lerp(o.a, o.b, t1), ...keep }
      : { t: 'arc', m: o.m, r: o.r, a0: o.a0 + o.sw * t0, sw: o.sw * (t1 - t0), ...keep };
    if (lo > EPS) pieces.push(part(0, lo));
    if (hi < 1 - EPS) pieces.push(part(hi, 1));
  } else { // Vollkreis: braucht mindestens zwei Schnittpunkte
    const angs = [...new Set(pts.map((p) => +((Math.atan2(p.y - o.m.y, p.x - o.m.x) + 2 * Math.PI) % (2 * Math.PI)).toFixed(9)))].sort((a, b) => a - b);
    if (angs.length >= 2) {
      const ac = (Math.atan2(w.y - o.m.y, w.x - o.m.x) + 2 * Math.PI) % (2 * Math.PI);
      let prev = angs.filter((a) => a <= ac).pop(); if (prev === undefined) prev = angs[angs.length - 1];
      let next = angs.find((a) => a > ac); if (next === undefined) next = angs[0];
      const gap = ((next - prev) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
      pieces.push({ t: 'arc', m: o.m, r: o.r, a0: next, sw: 2 * Math.PI - gap, ...keep });
    }
  }
  pieces = pieces.filter((p) => (p.t === 'seg' ? dist(p.a, p.b) > 0.05 : Math.abs(p.sw) * p.r > 0.05));
  let nb = +nextArcLabel().slice(1);
  pieces.forEach((p, n) => { if (!n && o.id) p.id = o.id; if (p.t === 'arc') p.label = !n && o.label ? o.label : S.labels ? 'B' + nb++ : ''; });   // das erste Stück bleibt „dasselbe“ Objekt
  removing(() => S.objs.splice(i, 1, ...pieces));
  S.sel = -1; record(); draw();
}
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/* ---------- Auswahl (Farbe/Stärke nachträglich ändern) ---------- */
function selectAt(w, i = hitIndex(w)) {
  S.sel = i;
  if (S.sel >= 0) { hint('Ausgewählt: jetzt Farbe, Strichstärke oder Linienart antippen · Entf löscht', true); const o = S.objs[S.sel]; setDash(o.ds || 0, false); document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('active', b.dataset.c === o.c)); }
  else hint(toolHints.select, true);
  draw();
}
const same = (q, p) => dist(q, p) < 0.6;
/** Alles außer Bögen, was an der Stelle p hängt: [Objekt, Feld] */
function refsAt(p) {
  const refs = [], keys = { pt: ['p'], seg: ['a', 'b'], circ: ['m'], ang: ['v', 'a', 'b'] };
  for (const o of S.objs) if (!o.off) for (const k of keys[o.t] || []) if (same(o[k], p)) refs.push([o, k]);
  return refs;
}
/* Schnittpunkte folgen ihren beiden Elternobjekten (src). bi: welcher der höchstens zwei Schnittpunkte (Reihenfolge bleibt beim Bewegen gleich),
 * ext: liegt auf der Verlängerung, off: zurzeit kein Schnitt vorhanden – der Punkt ist ausgeblendet und kommt von selbst wieder */
const interParents = (o) => { const ps = o.isx && o.src ? o.src.map(byId) : []; return ps.length === 2 && ps.every((q) => q && geomOf(q)) ? ps : null; };
const onObj = (o, p) => (o.t === 'seg' ? segDist(p, o.a, o.b) < 0.05 : o.t === 'circ' || arcParam(o, p) !== null || dist(arcPt(o, 0), p) < 0.05 || dist(arcPt(o, 1), p) < 0.05);
function initInter(o) {
  const ps = interParents(o); if (!ps || o.bi !== undefined) return;
  const pts = intersections(geomOf(ps[0]), geomOf(ps[1]), true); let bi = 0;
  pts.forEach((p, n) => { if (dist(p, o.p) < dist(pts[bi], o.p)) bi = n; });
  o.bi = bi; if (!ps.every((q) => onObj(q, o.p))) o.ext = true;
}
/** Vor dem Bewegen festhalten, was an welchem Schnittpunkt hängt (als Objektnummern – das Lasso tauscht die Objekte beim Ziehen aus) */
function startInter(except = null) {
  const ix = new Map(S.objs.map((o, i) => [o, i])), out = [];
  const refs = (p, no) => refsAt(p).filter(([o]) => !no.includes(o)).map(([o, k]) => [ix.get(o), k]);
  for (const o of S.objs) {
    const ps = o !== except && interParents(o); if (!ps) continue;
    initInter(o);
    const arcs = [];
    for (const q of S.objs) if (q.t === 'arc' && !ps.includes(q)) {
      const t = same(q.m, o.p) ? -1 : same(arcPt(q, 0), o.p) ? 0 : same(arcPt(q, 1), o.p) ? 1 : null;
      if (t !== null) arcs.push({ i: ix.get(q), t, e: [0, 1].map((n) => (n === t ? [] : refs(arcPt(q, n), [o, ...ps]))) });
    }
    out.push({ i: ix.get(o), par: ps.map((q) => ix.get(q)), refs: refs(o.p, [o, ...ps]), arcs });
  }
  return out;
}
/** Schnittpunkte neu berechnen; Strecken, Kreise und Bögen, die an ihnen hängen, wandern mit. Zwei Durchgänge, falls Schnittpunkte voneinander abhängen */
function solveInter(list) {
  for (let n = 0; n < 2; n++) for (const d of list) {
    const o = S.objs[d.i], ps = d.par.map((i) => S.objs[i]), pts = intersections(geomOf(ps[0]), geomOf(ps[1]), true), p = pts[Math.min(o.bi, pts.length - 1)];
    if (!p || (!o.ext && !ps.every((q) => onObj(q, p)))) { o.off = true; continue; }
    delete o.off; o.p = { x: p.x, y: p.y };
    for (const [i, k] of d.refs) S.objs[i][k] = { x: p.x, y: p.y };
    for (const a of d.arcs) {
      const q = S.objs[a.i];
      if (a.t < 0) q.m = { x: p.x, y: p.y }; else { q.r = Math.max(1, dist(q.m, p)); turnArcEnd(q, a.t, p); }
      a.e.forEach((refs, t) => { const z = arcPt(q, t); for (const [i, k] of refs) S.objs[i][k] = { x: z.x, y: z.y }; });
    }
  }
}
/** Punkt per Auswahl verschieben: alles, was an dieser Stelle hängt, wandert mit (Streckenenden, Mittelpunkte, Winkelpunkte, Bogenenden).
 *  Bogenende: der Mittelpunkt bleibt fest, Öffnungswinkel und Radius folgen. Bogenmittelpunkt: der ganze Bogen samt Endpunkten wandert mit. */
function startPtMove(i, w) {
  const pt = S.objs[i], p0 = { ...pt.p }, arcs = S.objs.filter((o) => o.t === 'arc'), par = interParents(pt);
  if (par && !par.every((o) => (o.t === 'seg' ? same(o.a, p0) || same(o.b, p0) : o.t === 'arc' && (same(arcPt(o, 0), p0) || same(arcPt(o, 1), p0))))) {   // Ausnahme: beide Objekte enden hier (Ecke)
    selectAt(w, i); hint(`${pt.label || 'Der Schnittpunkt'} wandert mit seinen beiden Objekten mit – verschiebe diese`, true); return;
  }
  const ends = [];
  for (const o of arcs) for (const t of [0, 1]) if (same(arcPt(o, t), p0)) {
    const q = arcPt(o, 1 - t);   // das andere Ende rückt mit, wenn sich der Radius ändert – außer dort hängt noch ein Bogen, dann bleibt der Radius fest
    ends.push({ o, t, r0: o.r, others: refsAt(q), locked: arcs.some((n) => n !== o && [n.m, arcPt(n, 0), arcPt(n, 1)].some((z) => same(z, q))) });
  }
  const a = { kind: 'ptmove', i, p0, w0: w, refs: refsAt(p0), ends, cur: p0, moved: false, s0: toScreen(w), inter: startInter(pt) };
  if (arcs.some((o) => same(o.m, p0)) || ends.filter((e) => e.locked).length > 1) {   // Mittelpunkt, oder durch mehrere Bögen festgelegt: alles über Bögen Verbundene starr mitnehmen
    const locs = [p0], group = new Set();
    for (let n = 0; n < locs.length; n++) for (const o of arcs) {
      const ps = [o.m, arcPt(o, 0), arcPt(o, 1)];
      if (group.has(o) || !ps.some((z) => same(z, locs[n]))) continue;
      group.add(o); for (const z of ps) if (!locs.some((l) => same(l, z))) locs.push({ ...z });
    }
    a.rigid = [...locs.flatMap(refsAt), ...[...group].map((o) => [o, 'm'])].map(([o, k]) => ({ o, k, q: { ...o[k] } })); a.locs = locs; a.ends = [];
  }
  selectAt(w, i); act = a;
}
/** Bogenende t auf die Richtung von p drehen (ohne Sprung über die Gegenseite) */
function turnArcEnd(o, t, p) {
  const d = normPi(Math.atan2(p.y - o.m.y, p.x - o.m.x) - (o.a0 + t * o.sw));
  let sw = o.sw + (t ? d : -d), a1 = o.a0 + o.sw;
  if (Math.abs(sw) > 2 * Math.PI) sw -= Math.sign(sw) * 2 * Math.PI;
  if (Math.abs(sw) < Math.PI / 180) sw = (sw < 0 ? -1 : 1) * Math.PI / 180;
  if (!t) o.a0 = a1 - sw;
  o.sw = sw;
}
function movePt(w) {
  const a = act;
  if (!a.moved && Math.hypot(toScreen(w).x - a.s0.x, toScreen(w).y - a.s0.y) < 5) return;
  a.moved = true;
  let p = { x: a.p0.x + w.x - a.w0.x, y: a.p0.y + w.y - a.w0.y };
  const skip = [a.p0, a.cur];
  if (a.rigid) for (const l of a.locs) skip.push(l, { x: l.x + a.cur.x - a.p0.x, y: l.y + a.cur.y - a.p0.y });
  for (const e of a.ends) skip.push(e.o.m, arcPt(e.o, 1 - e.t));
  const np = S.snap ? nearestPoint(p, snapPx(), skip) : null;
  if (np) p = { ...np.p };
  const fix = a.ends.find((e) => e.locked), e = fix || (a.ends.length === 1 ? a.ends[0] : null);
  if (e && (fix || !np)) {   // entlang des Bogens gezogen bleibt der Radius erhalten, sonst volle mm; Winkel in vollen Grad (wie beim Zeichnen)
    const o = e.o, d = dist(o.m, p);
    o.r = fix || Math.abs(d - e.r0) * S.view.k < 14 ? e.r0 : Math.max(1, Math.round(d));
    const other = o.a0 + (1 - e.t) * o.sw; turnArcEnd(o, e.t, p);
    if (!np) { o.sw = Math.round(o.sw * 180 / Math.PI) * Math.PI / 180; if (!e.t) o.a0 = other - o.sw; }
    p = arcPt(o, e.t);
  }
  a.cur = p;
  if (a.rigid) for (const { o, k, q } of a.rigid) o[k] = { x: q.x + p.x - a.p0.x, y: q.y + p.y - a.p0.y };
  else for (const [o, k] of a.refs) o[k] = { x: p.x, y: p.y };
  for (const n of a.ends) {
    if (n !== e || np) { if (!n.locked) n.o.r = Math.max(1, dist(n.o.m, p)); turnArcEnd(n.o, n.t, p); }
    const q = arcPt(n.o, 1 - n.t); for (const [o, k] of n.others) o[k] = { x: q.x, y: q.y };
  }
  solveInter(a.inter);
  const l = S.objs[a.i].label || '';
  hint(e ? `Punkt ${l} · r = ${fmtCm(e.o.r)} · ${fmtDeg(Math.abs(e.o.sw) * 180 / Math.PI)}` : `Punkt ${l} verschieben`); draw();
}

/* ---------- Schnittpunkt-Werkzeug ---------- */
const isGeom = (o) => !!geomOf(o);
function interAt(w) {
  const i = hitIndex(w, 18, isGeom);
  if (i < 0) { toast('Tippe direkt auf eine Linie, einen Kreis oder Bogen'); return; }
  if (S.sel < 0) { S.sel = i; hint('Jetzt das zweite Objekt antippen', true); draw(); return; }
  if (i === S.sel) { S.sel = -1; hint(toolHints.inter, true); draw(); return; }   // nochmal auf das erste tippen = Auswahl aufheben
  const g = geomOf(S.objs[S.sel]), h = geomOf(S.objs[i]);
  let pts = intersections(g, h), ext = false;
  if (!pts.length) { pts = intersections(g, h, true); ext = pts.length > 0; }
  if (!pts.length) { toast('Diese beiden Objekte schneiden sich nicht'); return; }
  const made = [], had = [], src = [idOf(S.objs[S.sel]), idOf(S.objs[i])];   // Elternobjekte über stabile IDs merken
  for (const p of pts) {
    const ex = ptAt(p);
    if (ex) { if (hiddenPts().has(ex)) { promotePt(ex); made.push(ex.label || 'Punkt'); continue; } had.push(ex.label || 'Punkt'); continue; }
    const label = nextInterLabel(); made.push(label);
    const o = { t: 'pt', p: { x: p.x, y: p.y }, label, c: S.color, isx: true, src }; S.objs.push(o); initInter(o);
  }
  S.sel = -1; hint(toolHints.inter, true);
  if (made.length) { record(); toast((made.length > 1 ? 'Schnittpunkte ' : 'Schnittpunkt ') + made.join(' und ') + (ext ? ' (auf der Verlängerung)' : '')); }
  else toast('Der Schnittpunkt ist schon als ' + had.join(' und ') + ' vorhanden');
  draw();
}
function deleteSelected() { if (S.sel < 0) return; removing(() => S.objs.splice(S.sel, 1)); S.sel = -1; record(); draw(); }

/* ---------- Lasso (wie in Goodnotes): frei umkreisen, dann verschieben, skalieren, drehen ---------- */
let lasso = null;   // { idx: [Objektnummern] }
const LASSO_PAD = 12, LASSO_ROT = 36;
function clearLasso() { lasso = null; }
/** Stützpunkte eines Objekts (Welt) – für Lasso-Treffer und Rahmen */
function objSamples(o) {
  if (o.t === 'pt') return o.off ? [] : [o.p];
  if (o.t === 'seg') return [o.a, lerp(o.a, o.b, 0.25), lerp(o.a, o.b, 0.5), lerp(o.a, o.b, 0.75), o.b];
  if (o.t === 'path') return o.pts;
  if (o.t === 'ang') return [o.v, o.a, o.b];
  if (o.t === 'circ') { const r = []; for (let i = 0; i < 16; i++) { const t = i * Math.PI / 8; r.push({ x: o.m.x + Math.cos(t) * o.r, y: o.m.y + Math.sin(t) * o.r }); } return r; }
  if (o.t === 'arc') { const r = [o.m]; for (let i = 0; i <= 12; i++) r.push(arcPt(o, i / 12)); return r; }
  return [];
}
function inPoly(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) ins = !ins;
  }
  return ins;
}
/** Ein Objekt gilt als eingefangen, wenn mindestens die Hälfte seiner Stützpunkte im Lasso liegt */
function lassoPick(poly) {
  const idx = [];
  S.objs.forEach((o, i) => {
    const sm = o.t === 'arc' ? objSamples(o).slice(1) : objSamples(o);
    if (!sm.length) return;
    const n = sm.filter((p) => inPoly(p, poly)).length;
    if (n / sm.length >= 0.5) idx.push(i);
  });
  return idx;
}
function lassoBoxWorld() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const i of lasso.idx) for (const p of objSamples(S.objs[i])) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1 };
}
function lassoBoxScreen() {
  const b = lassoBoxWorld(), a = toScreen({ x: b.x0, y: b.y0 }), c = toScreen({ x: b.x1, y: b.y1 });
  return { x: a.x - LASSO_PAD, y: a.y - LASSO_PAD, w: c.x - a.x + 2 * LASSO_PAD, h: c.y - a.y + 2 * LASSO_PAD };
}
const lassoCorners = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
/** Knöpfe unter dem Rahmen (für das iPad, das keine Entf-Taste hat) */
function lassoButtons(r) {
  const bw = 96, bh = 34, gap = 10, y = r.y + r.h + 14, x = r.x + r.w / 2 - bw - gap / 2;
  return [{ id: 'dup', txt: 'Kopie', x, y, w: bw, h: bh }, { id: 'del', txt: 'Löschen', x: x + bw + gap, y, w: bw, h: bh }];
}
function lassoHit(sp) {
  const r = lassoBoxScreen(), tol = 24;
  for (const b of lassoButtons(r)) if (sp.x >= b.x && sp.x <= b.x + b.w && sp.y >= b.y && sp.y <= b.y + b.h) return { mode: 'btn', id: b.id };
  if (Math.hypot(sp.x - (r.x + r.w / 2), sp.y - (r.y - LASSO_ROT)) < tol) return { mode: 'rot' };
  const cs = lassoCorners(r);
  const ci = cs.findIndex(([x, y]) => Math.hypot(sp.x - x, sp.y - y) < tol);
  if (ci >= 0) return { mode: 'scale', ci };
  if (sp.x >= r.x && sp.x <= r.x + r.w && sp.y >= r.y && sp.y <= r.y + r.h) return { mode: 'move' };
  return null;
}
/** Ähnlichkeitsabbildung p -> c + s·R(th)·(p − c) + d auf ein Objekt anwenden */
function xfObj(o, c, s, th, d) {
  const co = Math.cos(th), si = Math.sin(th);
  const f = (p) => { const x = p.x - c.x, y = p.y - c.y; return { x: c.x + s * (x * co - y * si) + d.x, y: c.y + s * (x * si + y * co) + d.y }; };
  const n = JSON.parse(JSON.stringify(o));
  if (n.t === 'pt') n.p = f(o.p);
  else if (n.t === 'seg') { n.a = f(o.a); n.b = f(o.b); }
  else if (n.t === 'path') n.pts = o.pts.map(f);
  else if (n.t === 'ang') { n.v = f(o.v); n.a = f(o.a); n.b = f(o.b); }
  else if (n.t === 'circ') { n.m = f(o.m); n.r = o.r * s; }
  else if (n.t === 'arc') { n.m = f(o.m); n.r = o.r * s; n.a0 = o.a0 + th; }
  return n;
}
function startLasso(sp, w) {
  if (lasso) {
    const h = lassoHit(sp);
    if (h && h.mode === 'btn') { act = { kind: 'lassobtn', id: h.id }; return; }
    if (h) {
      const b = lassoBoxWorld(), cw = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];
      const pivot = h.mode === 'scale' ? { x: cw[(h.ci + 2) % 4][0], y: cw[(h.ci + 2) % 4][1] } : { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
      act = { kind: 'lassoxf', mode: h.mode, w0: w, s0: sp, pivot, inter: startInter(), orig: lasso.idx.map((i) => S.objs[i]), moved: false };
      return;
    }
    lasso = null;
  }
  act = { kind: 'lassodraw' }; live = { t: 'lasso', pts: [w] }; draw();
}
function moveLasso(sp, w) {
  const a = act;
  if (a.kind === 'lassodraw') { const last = live.pts[live.pts.length - 1]; if (dist(last, w) * S.view.k > 3) { live.pts.push(w); draw(); } return; }
  if (!a.moved && Math.hypot(sp.x - a.s0.x, sp.y - a.s0.y) < 3) return;
  a.moved = true;
  let s = 1, th = 0, d = { x: 0, y: 0 };
  if (a.mode === 'move') { d = { x: w.x - a.w0.x, y: w.y - a.w0.y }; hint(`Verschieben · ${fmtCm(Math.hypot(d.x, d.y))}`); }
  else if (a.mode === 'scale') {
    s = dist(w, a.pivot) / Math.max(0.01, dist(a.w0, a.pivot));
    s = Math.max(0.05, Math.round(s * 100) / 100); if (Math.abs(s - 1) < 0.03) s = 1;
    hint('Größe ×' + s.toFixed(2).replace('.', ',') + (s !== 1 ? ' · Längen ändern sich mit' : ''));
  } else {
    const ang = (p) => Math.atan2(p.y - a.pivot.y, p.x - a.pivot.x);
    let deg = (ang(w) - ang(a.w0)) * 180 / Math.PI; deg = ((deg + 540) % 360) - 180;
    const n15 = Math.round(deg / 15) * 15; deg = Math.abs(deg - n15) < 2 ? n15 : Math.round(deg);
    th = deg * Math.PI / 180; hint('Drehen · ' + fmtDeg(Math.abs(deg)));
  }
  lasso.idx.forEach((i, j) => { S.objs[i] = xfObj(a.orig[j], a.pivot, s, th, d); });
  solveInter(a.inter);
  draw();
}
function endLasso(a) {
  if (a.kind === 'lassodraw') {
    const pts = live ? live.pts : []; live = null;
    const idx = pts.length >= 3 ? lassoPick(pts) : [];
    lasso = idx.length ? { idx } : null;
    hint(lasso ? `${idx.length} ${idx.length === 1 ? 'Objekt' : 'Objekte'} eingefangen · innen ziehen = verschieben, Ecke = Größe, runder Griff = drehen` : 'Nichts eingefangen – Objekte ganz umkreisen', true);
    draw(); return;
  }
  if (a.kind === 'lassobtn') { if (a.id === 'del') deleteLasso(); else dupLasso(); return; }
  if (a.moved) { record(); hint(toolHints.lasso, true); }
  draw();
}
function deleteLasso() {
  if (!lasso) return;
  const del = new Set(lasso.idx); removing(() => { S.objs = S.objs.filter((o, i) => !del.has(i)); }); lasso = null; record(); hint(toolHints.lasso, true); draw();
}
/** Kopie 5 mm versetzt; benannte Punkte bekommen neue Namen */
function dupLasso() {
  if (!lasso) return;
  const start = S.objs.length, names = {}, ids = {}; let nb = +nextArcLabel().slice(1);
  for (const i of lasso.idx) { const o = S.objs[i]; if (o.t === 'arc' && o.label) names[o.label] = 'B' + nb++; }   // Bögen zuerst: ihre Endpunkte heißen danach
  for (const i of lasso.idx) {
    const n = xfObj(S.objs[i], { x: 0, y: 0 }, 1, 0, { x: 5, y: 5 }); delete n.id;   // eine Kopie ist ein neues Objekt
    if (n.t === 'arc' && n.label) n.label = names[n.label];
    if (n.t === 'pt' && n.label) { const m = /^(B\d+)([ab])$/.exec(n.label); n.label = /^S\d+$/.test(n.label) ? nextInterLabel() : m && names[m[1]] ? names[m[1]] + m[2] : nextLabel(); }
    S.objs.push(n); if (S.objs[i].id) ids[S.objs[i].id] = n;
  }
  for (const n of S.objs.slice(start)) if (n.src) { if (n.src.every((id) => ids[id])) n.src = n.src.map((id) => idOf(ids[id])); else delete n.src; }   // kopierte Schnittpunkte hängen an den kopierten Objekten
  lasso = { idx: lasso.idx.map((_, j) => start + j) }; record(); toast('Kopie eingefügt'); draw();
}
/** Farbe, Strichstärke, Linienart auf alle eingefangenen Objekte anwenden */
function lassoStyle(fn) { if (!lasso) return false; for (const i of lasso.idx) fn(S.objs[i]); record(); draw(); return true; }
function drawLasso(c) {
  c.save();
  if (live && live.t === 'lasso' && live.pts.length > 1) {
    c.beginPath(); live.pts.forEach((p, i) => { const s = toScreen(p); i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y); }); c.closePath();
    c.fillStyle = 'rgba(55,134,212,.08)'; c.fill();
    c.setLineDash([8, 6]); c.lineWidth = 2; c.strokeStyle = '#3786D4'; c.stroke();
  }
  if (lasso && S.tool === 'lasso') {
    lasso.idx = lasso.idx.filter((i) => i < S.objs.length);
    if (!lasso.idx.length) { lasso = null; c.restore(); return; }
    const r = lassoBoxScreen();
    c.setLineDash([8, 6]); c.lineWidth = 2; c.strokeStyle = '#3786D4'; c.strokeRect(r.x, r.y, r.w, r.h); c.setLineDash([]);
    c.beginPath(); c.moveTo(r.x + r.w / 2, r.y); c.lineTo(r.x + r.w / 2, r.y - LASSO_ROT); c.stroke();
    c.fillStyle = '#fff'; c.lineWidth = 2.5;
    for (const [x, y] of lassoCorners(r)) { c.beginPath(); c.rect(x - 8, y - 8, 16, 16); c.fill(); c.stroke(); }
    c.beginPath(); c.arc(r.x + r.w / 2, r.y - LASSO_ROT, 11, 0, Math.PI * 2); c.fillStyle = '#F8B933'; c.fill(); c.stroke();
    c.beginPath(); c.arc(r.x + r.w / 2, r.y - LASSO_ROT, 5, -Math.PI * 0.9, Math.PI * 0.5); c.strokeStyle = '#1a1a1a'; c.lineWidth = 1.8; c.stroke();
    c.font = '700 14px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const b of lassoButtons(r)) {
      c.beginPath(); c.roundRect ? c.roundRect(b.x, b.y, b.w, b.h, 17) : c.rect(b.x, b.y, b.w, b.h);
      c.fillStyle = b.id === 'del' ? '#b3261e' : '#2a2f36'; c.fill(); c.fillStyle = '#fff'; c.fillText(b.txt, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
    }
  }
  c.restore();
}

/* ---------- Druckbereich ---------- */
function frameScreen() { const a = toScreen({ x: S.frame.x, y: S.frame.y }), b = toScreen({ x: S.frame.x + S.frame.w, y: S.frame.y + S.frame.h }); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; }
function startFrame(sp, w) {
  if (S.frame) {
    const f = frameScreen(), cs = [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]];
    const ci = cs.findIndex(([x, y]) => Math.hypot(sp.x - x, sp.y - y) < 26);
    if (ci >= 0) { const [ox, oy] = cs[3 - ci]; act = { kind: 'frame', mode: 'size', anchor: toWorld(ox, oy) }; return; }
    if (sp.x > f.x && sp.x < f.x + f.w && sp.y > f.y && sp.y < f.y + f.h) { act = { kind: 'frame', mode: 'move', p0: w, f0: { ...S.frame } }; return; }
  }
  S.frame = { x: w.x, y: w.y, w: 0, h: 0 }; act = { kind: 'frame', mode: 'size', anchor: w }; draw();
}
function moveFrame(sp, w) {
  if (act.mode === 'move') { S.frame.x = act.f0.x + w.x - act.p0.x; S.frame.y = act.f0.y + w.y - act.p0.y; }
  else { const a = act.anchor; S.frame = { x: Math.min(a.x, w.x), y: Math.min(a.y, w.y), w: Math.abs(w.x - a.x), h: Math.abs(w.y - a.y) }; }
  draw();
}
function drawFrame(c) {
  const f = frameScreen(); if (f.w < 2 || f.h < 2) return;
  c.save();
  c.beginPath(); c.rect(0, 0, W(), H()); c.rect(f.x, f.y, f.w, f.h); c.fillStyle = 'rgba(20,24,30,.16)'; c.fill('evenodd');
  c.setLineDash([10, 6]); c.lineWidth = 2; c.strokeStyle = '#3786D4'; c.strokeRect(f.x, f.y, f.w, f.h); c.setLineDash([]);
  if (S.tool === 'frame') { c.fillStyle = '#3786D4'; for (const [x, y] of [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]]) c.fillRect(x - 7, y - 7, 14, 14); }
  const t = `Druckbereich · ${fmtCm(S.frame.w)} × ${fmtCm(S.frame.h)}`;
  c.font = '700 13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; const tw = c.measureText(t).width;
  c.fillStyle = '#3786D4'; c.fillRect(f.x, f.y - 24, tw + 16, 22); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(t, f.x + 8, f.y - 13);
  c.restore();
}

/* ---------- Eingabe ---------- */
const ptrs = new Map();
let act = null;     // laufende Aktion
function screenPt(e) { const r = board.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function onHandle(w) { const hr = Math.max(6 * S.view.k, 22); return S.geo.on && dist(w, handlePos()) * S.view.k < hr + 8; }

board.addEventListener('pointerdown', (e) => {
  board.setPointerCapture(e.pointerId); ptype = e.pointerType || 'mouse'; hoverSnap = null;
  const sp = screenPt(e); ptrs.set(e.pointerId, sp);
  closeMenu();
  if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) { // Mausrad/rechts gedrückt halten = Ansicht verschieben (CAD-Konvention)
    e.preventDefault(); act = { kind: 'pan', p0: sp, o0: { x: S.view.ox, y: S.view.oy } }; board.style.cursor = 'grabbing'; return;
  }
  if (ptrs.size === 2) { startTwo(); return; }
  if (ptrs.size > 2) return;
  const w = toWorld(sp.x, sp.y);
  if (onHandle(w)) { act = { kind: 'rot', deg0: S.geo.deg, th0: Math.atan2(sp.y - toScreen(S.geo).y, sp.x - toScreen(S.geo).x) }; rotating = true; draw(); return; }
  const tool = S.tool;
  if (tool === 'line' && S.geo.on) {
    const edge = nearEdge(w, 22);
    if (edge && S.snap) { startEdgeLine(edge, w); return; }
  }
  if (tool === 'circle') { startCircle(w); return; }
  if (tool === 'arc') { if (live && live.t === 'arc' && live.stage === 2) { arcSweepStart(w); act = { kind: 'arc2' }; } else { startArc(w); } return; }
  if (tool === 'frame') { startFrame(sp, w); return; }
  if (tool === 'trim') { act = { kind: 'trimtap', w }; return; }
  if (tool === 'inter') { act = { kind: 'intertap', w }; return; }
  if (tool === 'lasso') { startLasso(sp, w); return; }
  if (tool === 'select') {
    const i = hitIndex(w, 16, (o) => o.t === 'pt');   // Punkte haben Vorrang vor den Linien und Bögen, auf denen sie liegen
    if (i >= 0) { startPtMove(i, w); return; }   // Punkt antippen und ziehen = verschieben
    act = { kind: 'seltap', w }; return;
  }
  if (inGeo(w) && tool !== 'erase') {
    act = { kind: 'geo', p0: sp, g0: { x: S.geo.x, y: S.geo.y }, tapTool: ['point', 'angle'].includes(tool) ? tool : null, w, moved: false };
    return;
  }
  if (tool === 'move') { act = { kind: 'pan', p0: sp, o0: { x: S.view.ox, y: S.view.oy } }; return; }
  if (tool === 'line') { const s = snap(w); act = { kind: 'line' }; live = { t: 'seg', a: s.p, b: s.p, snapAt: s.pt || s.edge ? s.p : null }; draw(); return; }
  if (tool === 'pen') { act = { kind: 'pen' }; live = { t: 'path', pts: [w] }; draw(); return; }
  if (tool === 'erase') { act = { kind: 'erase', changed: eraseAt(w) }; draw(); return; }
  if (tool === 'point' || tool === 'angle') { act = { kind: 'tap', tool, w }; showSnap(w); return; }
});

board.addEventListener('pointermove', (e) => {
  const sp = screenPt(e); ptype = e.pointerType || 'mouse';
  if (!ptrs.has(e.pointerId)) { hover(sp, e.pointerType); return; }
  ptrs.set(e.pointerId, sp);
  if (!act) return;
  if (act.kind === 'two') { moveTwo(); return; }
  const w = toWorld(sp.x, sp.y);
  switch (act.kind) {
    case 'rot': {
      const g = toScreen(S.geo); const th = Math.atan2(sp.y - g.y, sp.x - g.x);
      let d = th - act.th0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      S.geo.deg = snapDeg(act.deg0 - d * 180 / Math.PI); draw(); break;
    }
    case 'geo': {
      if (!act.moved && Math.hypot(sp.x - act.p0.x, sp.y - act.p0.y) < (act.tapTool ? 8 : 3)) return;
      act.moved = true;
      S.geo.x = act.g0.x + (sp.x - act.p0.x) / S.view.k; S.geo.y = act.g0.y + (sp.y - act.p0.y) / S.view.k; draw(); break;
    }
    case 'pan': { // auf ganze Gerätepixel runden, damit die vorgezeichneten Ebenen scharf bleiben
      const q = window.devicePixelRatio || 1; S.view.ox = act.o0.x + Math.round((sp.x - act.p0.x) * q) / q; S.view.oy = act.o0.y + Math.round((sp.y - act.p0.y) * q) / q; draw(); break;
    }
    case 'edge': moveEdgeLine(w); break;
    case 'line': { const s = snap(w); live.b = s.p; live.snapAt = s.pt || s.edge ? s.p : null; draw(); break; }
    case 'pen': { const last = live.pts[live.pts.length - 1]; if (dist(last, w) * S.view.k > 1.5) { live.pts.push(w); draw(); } break; }
    case 'circle': moveCircle(w); break;
    case 'erase': if (eraseAt(w)) { act.changed = true; draw(); } break;
    case 'arc1': moveArcRadius(w); break;
    case 'arc2': arcSweepMove(w, false); break;
    case 'frame': moveFrame(sp, w); break;
    case 'ptmove': movePt(w); break;
    case 'tap': act.w = w; showSnap(w); break;   // Finger darf vor dem Loslassen noch zum Fangpunkt gleiten
    case 'lassodraw': case 'lassoxf': moveLasso(sp, w); break;
  }
});

function endPtr(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId); if (hoverSnap && e.pointerType !== 'mouse') { hoverSnap = null; draw(); }
  if (act && act.kind === 'two') { if (ptrs.size === 0) { act = null; persist(); draw(); } return; }
  if (!act) return;
  const a = act; act = null;
  switch (a.kind) {
    case 'rot': rotating = false; persist(); draw(); break;
    case 'geo': if (!a.moved && a.tapTool) tapAction(a.tapTool, a.w); else { persist(); draw(); } break;
    case 'pan': persist(); break;
    case 'edge': case 'line':
      if (live && dist(live.a, live.b) >= 1) { S.objs.push({ t: 'seg', a: live.a, b: live.b, c: S.color, thick: S.thick, ds: S.dash }); nameDefPoints(live.a, live.b); record(); }
      live = null; draw(); break;
    case 'pen': if (live) { S.objs.push({ t: 'path', pts: simplify(live.pts), c: S.color, thick: S.thick, ds: S.dash }); record(); } live = null; draw(); break;
    case 'circle': if (live && live.r >= 1) { S.objs.push({ t: 'circ', m: live.m, r: live.r, c: S.color, thick: S.thick, ds: S.dash }); nameDefPoints(live.m); record(); } live = null; draw(); break;
    case 'erase': if (a.changed) record(); break;
    case 'tap': tapAction(a.tool, a.w); break;
    case 'arc1':
      if (live && live.r >= 1) { live.stage = 2; live.sw = 0; live.th0 = live.prev = live.a0; hint('Jetzt den Bogen aufziehen, auch hin und her – mit der Maus bewegen und klicken, am Tablet ziehen', true); }
      else live = null;
      draw(); break;
    case 'arc2': if (a.kind === 'arc2' && live && Math.abs(live.sw) > 0.01) finishArc(); break;
    case 'frame': if (S.frame && (S.frame.w < 5 || S.frame.h < 5)) S.frame = null; persist(); draw(); break;
    case 'trimtap': trimAt(a.w); break;
    case 'seltap': selectAt(a.w); break;
    case 'intertap': interAt(a.w); break;
    case 'ptmove': if (a.moved) { record(); hint(toolHints.select, true); } draw(); break;
    case 'lassodraw': case 'lassoxf': case 'lassobtn': endLasso(a); break;
  }
}
board.addEventListener('pointerup', endPtr);
board.addEventListener('contextmenu', (e) => e.preventDefault());
board.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });
board.addEventListener('pointercancel', (e) => { if (act && ['lassoxf', 'ptmove', 'erase'].includes(act.kind)) S.objs = fromSnapshot(hist[hidx]); rev++; live = null; act = null; rotating = false; ptrs.delete(e.pointerId); draw(); });

function hover(sp, type) {
  if (type !== 'mouse') return;
  const w = toWorld(sp.x, sp.y);
  if (live && live.t === 'arc' && live.stage === 2) { arcSweepMove(w, true); }
  showSnap(w);
  const he = S.tool === 'line' && S.snap ? nearEdge(w, 22) : null;
  const lh = S.tool === 'lasso' && lasso ? lassoHit(sp) : null;
  const cursor = lh ? ({ move: 'move', rot: 'grab', btn: 'pointer' }[lh.mode] || (lh.ci % 2 ? 'nesw-resize' : 'nwse-resize')) : onHandle(w) ? 'grab' : he ? 'crosshair' : inGeo(w) ? 'move' : S.tool === 'move' ? 'grab' : 'crosshair';
  board.style.cursor = cursor;
  if (he !== hoverEdge) { hoverEdge = he; draw(); }
}

/* Linie am Geodreieck: rastet auf der Kante ein, Länge auf ganze mm */
function startEdgeLine(edge, w) {
  const e = { a: { ...edge.a }, b: { ...edge.b }, mm: edge.mm, id: edge.id };
  let { t, L } = projParam(w, e.a, e.b);
  const np = nearestPoint(w, 22);
  if (np && segDist(np.p, e.a, e.b) * S.view.k < 6) t = projParam(np.p, e.a, e.b).t;
  else if (e.mm) t = Math.round(t);
  t = Math.max(0, Math.min(L, t));
  act = { kind: 'edge', e, t0: t, L }; hoverEdge = edge;
  live = { t: 'seg', a: along(e, t), b: along(e, t), snapAt: null }; draw();
}
function moveEdgeLine(w) {
  const { e, t0, L } = act;
  let t = projParam(w, e.a, e.b).t;
  const np = nearestPoint(w, 18);
  if (np && segDist(np.p, e.a, e.b) * S.view.k < 6) t = projParam(np.p, e.a, e.b).t;
  else t = t0 + Math.round(t - t0);
  t = Math.max(0, Math.min(L, t));
  live.b = along(e, t); live.snapAt = np ? live.b : null; draw();
}
/* Zirkel */
function startCircle(w) { const s = snap(w); act = { kind: 'circle' }; live = { t: 'circ', m: s.p, r: 0, e: s.p, snapAt: s.pt ? s.p : null }; draw(); }
function moveCircle(w) {
  const np = nearestPoint(w);
  let r = np ? dist(live.m, np.p) : Math.round(dist(live.m, w));
  live.r = r; const d = dist(live.m, w) || 1;
  live.e = np ? np.p : { x: live.m.x + (w.x - live.m.x) * r / d, y: live.m.y + (w.y - live.m.y) * r / d };
  live.snapAt = np ? np.p : null; draw();
  hint(`Radius: ${fmtCm(r)}`);
}
/* Punkt und Winkel per Tippen */
function tapAction(tool, w) {
  if (tool === 'point') {
    const s = snap(w, { segs: true });
    if (s.pt && hiddenPts().has(s.pt)) { promotePt(s.pt); record(); draw(); return; }
    if (s.pt) { toast(`Punkt ${s.pt.label || ''} gibt es schon`); return; }
    S.objs.push({ t: 'pt', p: s.p, label: S.labels ? nextLabel() : '', c: S.color }); record(); draw();
  } else if (tool === 'angle') {
    const s = snap(w, { segs: true });
    if (!live || live.t !== 'angpick') live = { t: 'angpick', pts: [] };
    live.pts.push(s.p);
    if (live.pts.length === 3) {
      const [v, a, b] = live.pts; live = null;
      if (dist(v, a) > 0.5 && dist(v, b) > 0.5) { S.objs.push({ t: 'ang', v, a, b, c: S.color }); record(); toast('Winkel: ' + fmtDeg(angleValue(v, a, b))); }
    }
    angleHint(); draw();
  }
}
function angleHint() {
  if (S.tool !== 'angle') return;
  const n = live && live.t === 'angpick' ? live.pts.length : 0;
  hint(['Tippe auf den Scheitelpunkt des Winkels', 'Tippe auf einen Punkt des ersten Schenkels', 'Tippe auf einen Punkt des zweiten Schenkels'][n], true);
}
/* Radierer */
function hitTest(o, w, tol) {
  if (o.t === 'pt') return !o.off && dist(o.p, w) <= tol;
  if (o.t === 'seg') return segDist(w, o.a, o.b) <= tol;
  if (o.t === 'circ') return Math.abs(dist(o.m, w) - o.r) <= tol || dist(o.m, w) <= tol;
  if (o.t === 'arc') return (Math.abs(dist(o.m, w) - o.r) <= tol && arcParam(o, w) !== null) || dist(o.m, w) <= tol * 0.6;
  if (o.t === 'path') { for (let i = 1; i < o.pts.length; i++) if (segDist(w, o.pts[i - 1], o.pts[i]) <= tol) return true; return o.pts.length === 1 && dist(o.pts[0], w) <= tol; }
  if (o.t === 'ang') return dist(o.v, w) <= 40 / S.view.k;
  return false;
}
function hitIndex(w, px = 16, filter = null) {
  const tol = px / S.view.k; let best = -1, bd = Infinity;
  S.objs.forEach((o, i) => { if ((filter && !filter(o)) || !hitTest(o, w, tol)) return; const d = o.t === 'pt' ? dist(o.p, w) * 0.5 : o.t === 'seg' ? segDist(w, o.a, o.b) : (o.t === 'circ' || o.t === 'arc') ? Math.abs(dist(o.m, w) - o.r) : tol; if (d < bd) { bd = d; best = i; } });
  return best;
}
function eraseAt(w) {
  const tol = 14 / S.view.k; const before = S.objs.length;
  if (S.objs.some((o) => hitTest(o, w, tol))) removing(() => { S.objs = S.objs.filter((o) => !hitTest(o, w, tol)); });
  if (S.objs.length !== before) S.sel = -1;
  return S.objs.length !== before;
}
function simplify(pts) { // Punkte ausdünnen
  if (pts.length < 3) return pts; const out = [pts[0]]; const tol = 0.25;
  for (let i = 1; i < pts.length - 1; i++) if (dist(out[out.length - 1], pts[i]) > tol) out.push(pts[i]);
  out.push(pts[pts.length - 1]); return out.map((p) => ({ x: +p.x.toFixed(2), y: +p.y.toFixed(2) }));
}

/* Zwei Finger: auf dem Geodreieck drehen+verschieben, sonst Ansicht zoomen/verschieben */
function twoState() { const [a, b] = [...ptrs.values()]; return { m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, th: Math.atan2(b.y - a.y, b.x - a.x) }; }
function startTwo() {
  const onGeo = act && (act.kind === 'geo' || act.kind === 'rot') || (() => { const [a, b] = [...ptrs.values()]; return inGeo(toWorld(a.x, a.y)) && inGeo(toWorld(b.x, b.y)); })();
  if (act && act.kind === 'geo') { S.geo.x = act.g0.x; S.geo.y = act.g0.y; }
  live = null; rotating = !!onGeo;
  const st = twoState();
  act = { kind: 'two', geo: !!onGeo, st, view0: { ...S.view }, g0: { ...S.geo }, pivot0: toWorld(st.m.x, st.m.y) };
  draw();
}
function moveTwo() {
  const st = twoState(), a = act;
  if (a.geo) {
    let dth = st.th - a.st.th; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
    const deg = snapDeg(a.g0.deg - dth * 180 / Math.PI);
    let delta = deg - a.g0.deg; delta = ((delta + 540) % 360) - 180;
    const phi = -delta * Math.PI / 180, c = Math.cos(phi), s = Math.sin(phi);
    const rx = a.g0.x - a.pivot0.x, ry = a.g0.y - a.pivot0.y;
    S.geo.deg = deg;
    S.geo.x = a.pivot0.x + rx * c - ry * s + (st.m.x - a.st.m.x) / S.view.k;
    S.geo.y = a.pivot0.y + rx * s + ry * c + (st.m.y - a.st.m.y) / S.view.k;
  } else {
    const k = Math.max(0.6, Math.min(40, a.view0.k * st.d / a.st.d));
    S.view.k = k; S.view.ox = st.m.x - a.pivot0.x * k; S.view.oy = st.m.y - a.pivot0.y * k;
  }
  draw();
}
board.addEventListener('pointerup', () => { if (ptrs.size === 0) rotating = false; });
board.addEventListener('wheel', (e) => {
  e.preventDefault(); const sp = screenPt(e), w = toWorld(sp.x, sp.y);
  const dy = e.deltaY || e.deltaX;
  if (e.shiftKey && inGeo(w)) { S.geo.deg = norm360(Math.round(S.geo.deg) + (dy < 0 ? 1 : -1) * (e.altKey ? 15 : 1)); draw(); persist(); return; }
  const f = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015)); zoomAt(sp, f);
}, { passive: false });
function zoomAt(sp, f) {
  const w = toWorld(sp.x, sp.y); const k = Math.max(0.6, Math.min(40, S.view.k * f));
  S.view.k = k; S.view.ox = sp.x - w.x * k; S.view.oy = sp.y - w.y * k; draw(); persist();
}

/* ---------- Ansicht einpassen ---------- */
function fitView() {
  const k = Math.min(W() * 0.55 / (2 * HYP), (H() - 200) * 0.75 / (APEX + HANDLE_D + 10));
  S.view.k = Math.max(1, k); S.view.ox = W() / 2; S.view.oy = H() / 2 + (APEX * S.view.k) / 2;
  S.geo.x = 0; S.geo.y = 0;
}
function centerGeo() { const c = toWorld(W() / 2, H() / 2 + APEX * S.view.k / 2); S.geo.x = c.x; S.geo.y = c.y; draw(); persist(); }

/* ---------- Export ---------- */
function stamp() { const t = new Date(), z = (n) => String(n).padStart(2, '0'); return `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())}_${z(t.getHours())}-${z(t.getMinutes())}`; }
/** Druckbild: Druckbereich (falls gesetzt) oder sichtbarer Ausschnitt. transparent: ohne Hintergrund (zum Einfügen in GoodNotes) */
function renderExport({ transparent = false } = {}) {
  const r = S.frame || (() => { const a = toWorld(0, 0), b = toWorld(W(), H()); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; })();
  let k = S.view.k * 2; const maxSide = 4000;
  if (Math.max(r.w, r.h) * k > maxSide) k = maxSide / Math.max(r.w, r.h);
  if (Math.max(r.w, r.h) * k < 1600) k = 1600 / Math.max(r.w, r.h);
  const px = k / S.view.k, cw = Math.round(r.w * k), ch = Math.round(r.h * k);
  const v = { k, ox: -r.x * k, oy: -r.y * k };
  const c = document.createElement('canvas'); c.width = cw; c.height = ch;
  const x = c.getContext('2d');
  if (!transparent) {
    x.fillStyle = S.bg === 'board' ? '#1f2b25' : '#fff'; x.fillRect(0, 0, cw, ch);
    if (S.bg === 'camera' && cam.videoWidth) { // Kamerabild so platzieren, wie es auf dem Bildschirm liegt
      const s = Math.min(W() / cam.videoWidth, H() / cam.videoHeight), dw = cam.videoWidth * s, dh = cam.videoHeight * s;
      const tl = toWorld((W() - dw) / 2, (H() - dh) / 2);
      x.drawImage(cam, tl.x * k + v.ox, tl.y * k + v.oy, dw / S.view.k * k, dh / S.view.k * k);
    }
    if (S.bg === 'grid') drawGrid(x, cw, ch, v, px);
  }
  const savedHover = hoverEdge, savedRot = rotating; hoverEdge = null; rotating = false;
  render(x, cw, ch, v, { geo: S.geo.on && S.geoPdf, live: false, px, bgFill: false, clear: false, sel: -1 });
  hoverEdge = savedHover; rotating = savedRot;
  if (!transparent) { // Fußzeile mit Logo
    const f = Math.max(1, cw / 1400);
    x.font = `600 ${12 * f}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; x.fillStyle = S.bg === 'board' ? '#cfd3d8' : '#6d7178'; x.textAlign = 'left'; x.textBaseline = 'bottom';
    const d = new Date();
    x.fillText(`MatheVisu · Schülerfirma Dispektrum · ${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`, 14 * f, ch - 10 * f);
    if (logoImg.complete) x.drawImage(logoImg, cw - 54 * f, ch - 54 * f, 42 * f, 42 * f);
  }
  return c;
}
/** In die Zwischenablage kopieren (z. B. direkt in GoodNotes einfügen) */
async function copyImage() {
  if (!navigator.clipboard || !window.ClipboardItem) { toast('Kopieren wird von diesem Browser nicht unterstützt – nutze „PNG speichern“'); return; }
  try {
    const c = renderExport({ transparent: S.copyTransparent });
    const png = new Promise((res) => c.toBlob(res, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    toast(S.frame ? 'Druckbereich kopiert – jetzt in GoodNotes einfügen' : 'Bild kopiert – jetzt in GoodNotes einfügen');
  } catch (e) { toast('Kopieren nicht erlaubt: ' + (e.message || e.name)); }
}
async function saveBlob(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPad|iPhone|Android|Macintosh/i.test(navigator.userAgent) && 'ontouchend' in document) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function exportPdf() {
  const c = renderExport();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95));
  const jpeg = new Uint8Array(await blob.arrayBuffer());
  const pdf = MiniPDF.fromJpeg(jpeg, c.width, c.height, { landscape: c.width >= c.height, title: 'MatheVisu Konstruktion ' + stamp() });
  await saveBlob(pdf, `MatheVisu_${stamp()}.pdf`); toast('PDF erstellt');
}
async function exportPng() { const c = renderExport(); const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await saveBlob(blob, `MatheVisu_${stamp()}.png`); }
function saveFile() {
  const data = JSON.stringify({ app: 'MatheVisu', version: 1, objs: S.objs, geo: S.geo, view: S.view, bg: S.bg === 'camera' ? 'white' : S.bg }, null, 1);
  saveBlob(new Blob([data], { type: 'application/json' }), `MatheVisu_${stamp()}.mathevisu`);
}
function openFile(f) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const o = JSON.parse(r.result); if (o.app !== 'MatheVisu' || !Array.isArray(o.objs)) throw 0;
      S.objs = o.objs; clearLasso(); if (o.geo) S.geo = { ...S.geo, ...o.geo }; if (o.view) S.view = o.view; if (o.bg) setBg(o.bg);
      record(); draw(); toast('Konstruktion geöffnet'); closeMenu();
    } catch (e) { toast('Diese Datei ist keine MatheVisu-Konstruktion'); }
  };
  r.readAsText(f);
}

/* ---------- Konstruktionsbeschreibung (Reihenfolge der Entstehung) ---------- */
let hidCache = { key: '', set: null };
function ptName(p) {
  const key = [rev, S.segEnds, S.arcEnds, S.arcNames].join(); if (hidCache.key !== key) hidCache = { key, set: new Set([...hiddenPts(), ...mutedPts()]) };
  const o = S.objs.find((q) => q.t === 'pt' && q.label && !q.off && dist(q.p, p) < 0.6 && !hidCache.set.has(q)); return o ? o.label : null;
}
/** „der Kreisbögen um A und B“ / „von Strecke [AB] und Kreis um C“ */
function parentsText(par, many) {
  const kind = (o) => (o.t === 'seg' ? 'Strecke' : o.t === 'circ' ? 'Kreis' : 'Kreisbogen');
  const plural = { Strecke: 'Strecken', Kreis: 'Kreise', Kreisbogen: 'Kreisbögen' };
  const nm = (o) => (o.t === 'seg' ? (ptName(o.a) && ptName(o.b) ? `[${ptName(o.a)}${ptName(o.b)}]` : '') : o.t === 'arc' && o.label ? o.label : ptName(o.m) ? 'um ' + ptName(o.m) : '');
  const [a, b] = par;
  if (kind(a) === kind(b)) {
    const ns = [nm(a), nm(b)];
    if (a.t === 'seg') return `von ${ns.every(Boolean) ? plural.Strecke + ' ' + ns.join(' und ') : 'zwei Strecken'}`;
    if (a.t === 'arc' && a.label && b.label) return `der Kreisbögen ${ns.join(' und ')}`;
    const um = ns.every((n) => n.startsWith('um '));
    return `${many ? 'der' : 'von zwei'} ${plural[kind(a)]}${um ? ' um ' + ns.map((n) => n.slice(3)).join(' und ') : ''}`;
  }
  return 'von ' + [a, b].map((o) => `${kind(o)}${nm(o) ? ' ' + nm(o) : ''}`).join(' und ');
}
function describe() {
  const sty = (o) => (o.ds === 1 ? ' (gestrichelt)' : o.ds === 2 ? ' (gepunktet)' : '');
  const out = [], seen = new Set();
  for (const o of S.objs) {
    if (o.t === 'seg') {
      const a = ptName(o.a), b = ptName(o.b), len = fmtCm(dist(o.a, o.b));
      out.push(a && b ? `Zeichne die Strecke [${a}${b}] mit der Länge ${len}${sty(o)}.`
        : a || b ? `Zeichne von ${a || b} aus eine Strecke der Länge ${len}${sty(o)}.` : `Zeichne eine Strecke der Länge ${len}${sty(o)}.`);
    } else if (o.t === 'pt') {
      if (o.def || o.off) continue;   // automatisch benannte Streckenenden/Mittelpunkte: stehen schon bei ihrem Objekt
      const host = S.objs.find((q) => q.t === 'seg' && segDist(o.p, q.a, q.b) < 0.6 && dist(o.p, q.a) > 0.6 && dist(o.p, q.b) > 0.6);
      const hn = host && ptName(host.a) && ptName(host.b) ? ` auf der Strecke [${ptName(host.a)}${ptName(host.b)}]` : host ? ' auf einer Strecke' : '';
      if (o.isx) {
        const par = o.src && o.src.map(byId);
        if (par && par.every(Boolean)) {   // Elternobjekte noch vorhanden: Schnittpunkte desselben Paares in einem Satz nennen
          const key = o.src.join('-'); if (seen.has(key)) continue; seen.add(key);
          const names = S.objs.filter((q) => q.t === 'pt' && q.isx && !q.off && q.src && q.src.join('-') === key).map((q) => q.label);
          out.push(`Markiere ${names.length > 1 ? 'die Schnittpunkte' : 'den Schnittpunkt'} ${names.join(' und ')} ${parentsText(par, names.length > 1)}.`);
        } else out.push(`Markiere den Schnittpunkt ${o.label}.`);
        continue;
      }
      out.push(o.label ? `Markiere den Punkt ${o.label}${hn}.` : `Markiere einen Punkt${hn}.`);
    } else if (o.t === 'circ') {
      const m = ptName(o.m);
      out.push(`Zeichne einen Kreis${m ? ' um ' + m : ''} mit dem Radius r = ${fmtCm(o.r)}${sty(o)}.`);
    } else if (o.t === 'arc') {
      const m = ptName(o.m), e0 = ptName(arcPt(o, 0)), e1 = ptName(arcPt(o, 1));
      out.push(`Zeichne ${o.label ? 'den Kreisbogen ' + o.label : 'einen Kreisbogen'}${m ? ' um ' + m : ''} mit dem Radius r = ${fmtCm(o.r)} und dem Öffnungswinkel ${fmtDeg(Math.abs(o.sw) * 180 / Math.PI)}${e0 && e1 ? ` von ${e0} nach ${e1}` : ''}${sty(o)}.`);
    } else if (o.t === 'ang') {
      const a = ptName(o.a), v = ptName(o.v), b = ptName(o.b), val = fmtDeg(angleValue(o.v, o.a, o.b));
      out.push(a && v && b ? `Markiere den Winkel ∠${a}${v}${b} = ${val}.` : v ? `Markiere den Winkel mit dem Scheitel ${v}: ${val}.` : `Markiere einen Winkel von ${val}.`);
    } else if (o.t === 'path') out.push(`Zeichne eine Freihandlinie${sty(o)}.`);
  }
  return out;
}
function renderDesc() {
  const box = $('descList'); if (!box || $('descPanel').hidden) return;
  const items = describe(); box.textContent = '';
  $('descEmpty').hidden = items.length > 0;
  items.forEach((t) => { const li = document.createElement('li'); li.textContent = t; box.appendChild(li); });
  if (docked() && box.lastChild) { box.lastChild.classList.add('last'); $('descPanel').scrollTop = $('descPanel').scrollHeight; }   // Seitenleiste: zum neuesten Schritt scrollen
}
/** Seitenleiste: fest 280 px rechts, die Zeichenfläche wird schmaler (unter 700 px Fensterbreite bleibt es beim schwebenden Fenster) */
const docked = () => S.descDock && !$('descPanel').hidden && window.innerWidth >= 700;
function applyDock(shift = true) {
  const d = docked(), was = app.classList.contains('docked');
  app.classList.toggle('docked', d); $('descPanel').classList.toggle('dock', d);
  $('btnDescDock').textContent = S.descDock ? 'Lösen' : 'Anheften';
  $('btnDescDock').title = S.descDock ? 'Als schwebendes Fenster anzeigen' : 'Als feste Seitenleiste rechts anheften';
  if (d !== was) { if (shift) S.view.ox += (d ? -DOCK_W : DOCK_W) / 2; resize(); }   // Bildmitte bleibt an ihrer Stelle
  renderDesc();
}
function descText() {
  const items = describe();
  return 'Konstruktionsbeschreibung\n\n' + (items.length ? items.map((t, i) => `${i + 1}. ${t}`).join('\n') : 'Noch nichts konstruiert.') + '\n\nErstellt mit MatheVisu · Schülerfirma Dispektrum\n';
}
function toggleDesc(on) {
  const p = $('descPanel'); p.hidden = on === undefined ? !p.hidden : !on; S.descOpen = !p.hidden;
  if (!p.hidden) closeMenu();
  applyDock(); persist();
}
function toggleDock() { S.descDock = !S.descDock; applyDock(); persist(); }
async function copyDesc() {
  try { await navigator.clipboard.writeText(descText()); toast('Beschreibung kopiert'); } catch (e) { toast('Kopieren nicht erlaubt – nutze „Als Textdatei speichern“'); }
}

/* ---------- Hintergrund & Kamera ---------- */
async function setBg(bg) {
  S.bg = bg; document.body.classList.toggle('dark', bg === 'board');
  document.querySelectorAll('#bgSeg button').forEach((b) => b.classList.toggle('on', b.dataset.bg === bg));
  app.style.background = bg === 'camera' ? '#000' : '';
  if (bg === 'camera') {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      cam.srcObject = st; cam.hidden = false; await cam.play().catch(() => { });
    } catch (e) { toast('Kamera nicht verfügbar'); setBg('grid'); return; }
  } else if (cam.srcObject) { cam.srcObject.getTracks().forEach((t) => t.stop()); cam.srcObject = null; cam.hidden = true; }
  persist(); draw();
}

/* ---------- Oberfläche ---------- */
let toastT, hintT;
function toast(m) { const t = $('toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2000); }
function hint(m, sticky) { const h = $('hint'); h.textContent = m; h.hidden = false; clearTimeout(hintT); if (!sticky) hintT = setTimeout(() => (h.hidden = true), 1600); }
const toolHints = {
  move: 'Ziehen verschiebt die Ansicht, zwei Finger zoomen',
  line: 'Am Rand des Geodreiecks entlangziehen – oder frei von Punkt zu Punkt',
  pen: 'Freihand zeichnen',
  point: 'Tippen setzt einen Punkt – rastet an Linien, Punkten und der mm-Skala ein',
  circle: 'Mittelpunkt antippen und auf den Radius ziehen',
  erase: 'Über Linien, Punkte oder Kreise wischen, um sie zu löschen',
  arc: 'Mittelpunkt antippen und zum Startpunkt ziehen, dann den Bogen aufziehen (hin und her verlängert ihn nach beiden Seiten)',
  trim: 'Auf ein Linien- oder Bogenstück tippen – es wird bis zum nächsten Schnittpunkt weggeschnitten',
  select: 'Objekt antippen, dann Farbe, Strichstärke oder Linienart wählen · Punkte lassen sich ziehen (verschieben) · Entf löscht',
  inter: 'Zwei Linien, Kreise oder Bögen nacheinander antippen – der Schnittpunkt S1, S2 … wird angelegt',
  lasso: 'Lasso: Objekte frei umkreisen · dann innen ziehen = verschieben, Ecke = vergrößern/verkleinern, runder Griff = drehen · Farbe/Stärke wirken auf alle',
  frame: 'Rechteck aufziehen = Druckbereich für PDF, PNG und Kopieren · Ecken ziehen ändert die Größe',
};
function setTool(t) {
  S.tool = t; live = null; hoverSnap = null; if (t !== 'select') S.sel = -1; if (t !== 'lasso') clearLasso();
  document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  if (t === 'angle') angleHint(); else hint(toolHints[t], ['arc', 'trim', 'select', 'inter', 'frame', 'lasso'].includes(t));
  persist(); draw();
}
function setColor(c) { S.color = c; document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('active', b.dataset.c === c)); persist(); }
function setThick(v) { S.thick = v; $('btnWidth').textContent = v ? '━━' : '━'; $('btnWidth').classList.toggle('on', v); persist(); }
const DASH_TXT = ['━', '╌╌', '···'], DASH_NAME = ['durchgezogen', 'gestrichelt', 'gepunktet'];
function setDash(v, save = true) { S.dash = v; $('btnDash').textContent = DASH_TXT[v]; $('btnDash').classList.toggle('on', v > 0); $('btnDash').title = 'Linienart (X): ' + DASH_NAME[v]; if (save) persist(); }
function cycleDash() {
  if (S.tool === 'lasso' && lasso) { const n = (S.dash + 1) % 3; lassoStyle((o) => { if (['seg', 'path', 'circ', 'arc'].includes(o.t)) o.ds = n; }); setDash(n); toast('Linienart: ' + DASH_NAME[n]); return; }
  if (S.tool === 'select' && S.sel >= 0) { const o = S.objs[S.sel], n = ((o.ds || 0) + 1) % 3; o.ds = n; record(); draw(); setDash(n); }
  else setDash((S.dash + 1) % 3);
  toast('Linienart: ' + DASH_NAME[S.dash]);
}
function setMeasure(v) { S.measure = v; $('btnMeasure').classList.toggle('on', v); persist(); draw(); }
function setGeoOn(v) { S.geo.on = v; $('geoToggle').classList.toggle('on', v); persist(); draw(); }
function rotateGeo(d) { S.geo.deg = norm360(Math.round(S.geo.deg) + d); persist(); draw(); }
function closeMenu() { $('menu').hidden = true; }
function presenting(on) { app.classList.toggle('presenting', on); $('exitPresent').hidden = !on; closeMenu(); }
function isInstalledApp() { return navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches; }
function canFullscreen() { const el = document.documentElement; return !!(el.requestFullscreen || el.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled); }
async function toggleFullscreen() {
  const d = document, el = d.documentElement;
  try {
    if (d.fullscreenElement || d.webkitFullscreenElement) await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen());
    else await (el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen());
  } catch (e) { toast('Vollbild ist hier nicht möglich'); }
}

document.querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
document.querySelectorAll('.sw').forEach((b) => b.addEventListener('click', () => {
  if (S.tool === 'select' && S.sel >= 0) { S.objs[S.sel].c = b.dataset.c; record(); draw(); }
  if (S.tool === 'lasso') lassoStyle((o) => { o.c = b.dataset.c; });
  setColor(b.dataset.c);
}));
document.querySelectorAll('[data-rot]').forEach((b) => b.addEventListener('click', () => rotateGeo(+b.dataset.rot)));
document.querySelectorAll('#bgSeg button').forEach((b) => b.addEventListener('click', () => setBg(b.dataset.bg)));
$('btnWidth').onclick = () => { if (S.tool === 'lasso' && lasso) { const v = !S.thick; lassoStyle((o) => { o.thick = v; }); setThick(v); return; } if (S.tool === 'select' && S.sel >= 0) { const o = S.objs[S.sel]; o.thick = !o.thick; record(); draw(); setThick(o.thick); } else setThick(!S.thick); };
$('btnDash').onclick = cycleDash;
$('btnMeasure').onclick = () => setMeasure(!S.measure);
$('geoToggle').onclick = () => setGeoOn(!S.geo.on);
$('geoZero').onclick = () => { S.geo.deg = 0; persist(); draw(); };
$('geoCenter').onclick = () => { if (!S.geo.on) setGeoOn(true); centerGeo(); };
$('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
$('btnPdf').onclick = exportPdf; $('btnCopy').onclick = copyImage; $('btnFrameClear').onclick = () => { S.frame = null; persist(); draw(); closeMenu(); toast('Druckbereich entfernt'); }; $('btnPng').onclick = exportPng; $('btnSave').onclick = saveFile;
$('btnOpen').onclick = () => $('fileOpen').click();
$('fileOpen').onchange = (e) => { if (e.target.files[0]) openFile(e.target.files[0]); e.target.value = ''; };
$('btnNew').onclick = () => { if (S.objs.length && !confirm('Die ganze Konstruktion löschen?')) return; S.objs = []; clearLasso(); record(); draw(); closeMenu(); };
$('btnMenu').onclick = () => { $('menu').hidden = !$('menu').hidden; };
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeMenu));
$('optGeoPdf').onchange = (e) => { S.geoPdf = e.target.checked; persist(); };
$('optCompass').onchange = (e) => { S.compass = e.target.checked; persist(); draw(); };
for (const [id, key] of [['optSegEnds', 'segEnds'], ['optArcEnds', 'arcEnds'], ['optArcNames', 'arcNames']]) {
  $(id).onchange = (e) => { S[key] = e.target.checked; S.sel = -1; nameVisible(); rev++; hist[hidx] = snapshot(); persist(); renderDesc(); draw(); };
}
$('optSnap').onchange = (e) => { S.snap = e.target.checked; persist(); };
$('optLabels').onchange = (e) => { S.labels = e.target.checked; persist(); };
$('optCopyTransp').onchange = (e) => { S.copyTransparent = e.target.checked; persist(); };
$('btnDesc').onclick = () => toggleDesc(true);
$('btnDescSave').onclick = () => saveBlob(new Blob([descText()], { type: 'text/plain;charset=utf-8' }), `MatheVisu_Beschreibung_${stamp()}.txt`);
$('btnDescCopy').onclick = copyDesc;
$('btnDescClose').onclick = () => toggleDesc(false);
$('btnDescDock').onclick = toggleDock;
$('btnPresent').onclick = () => presenting(true);
$('exitPresent').onclick = () => presenting(false);
$('btnFull').onclick = toggleFullscreen;

document.addEventListener('keydown', (e) => {
  if (app.hidden || e.target.matches('input,select,textarea')) return;
  const k = e.key, ctrl = e.ctrlKey || e.metaKey; let used = true;
  if (ctrl && (k === 'z' || k === 'Z')) e.shiftKey ? redo() : undo();
  else if (ctrl && (k === 'y' || k === 'Y')) redo();
  else if (ctrl && (k === 'c' || k === 'C')) copyImage();
  else if (ctrl) used = false;
  else if (k === 'v' || k === 'V') setTool('move');
  else if (k === 'l' || k === 'L') setTool('line');
  else if (k === 's' || k === 'S') setTool('pen');
  else if (k === 'p' || k === 'P') setTool('point');
  else if (k === 'k' || k === 'K') setTool('circle');
  else if (k === 'w' || k === 'W') setTool('angle');
  else if (k === 'r' || k === 'R') setTool('erase');
  else if (k === 'b' || k === 'B') setTool('arc');
  else if (k === 't' || k === 'T') setTool('trim');
  else if (k === 'a' || k === 'A') setTool('select');
  else if (k === 'o' || k === 'O') setTool('lasso');
  else if (k === 'n' || k === 'N') setTool('inter');
  else if (k === 'd' || k === 'D') setTool('frame');
  else if ((k === 'Delete' || k === 'Backspace') && S.tool === 'lasso' && lasso) deleteLasso();
  else if ((k === 'Delete' || k === 'Backspace') && S.sel >= 0) deleteSelected();
  else if (k === 'g' || k === 'G') setGeoOn(!S.geo.on);
  else if (k === 'm' || k === 'M') setMeasure(!S.measure);
  else if (k === 'x' || k === 'X') cycleDash();
  else if (k === 'i' || k === 'I') toggleDesc();
  else if (k === 'q' || k === 'Q') rotateGeo(e.shiftKey ? 15 : 1);
  else if (k === 'e' || k === 'E') rotateGeo(e.shiftKey ? -15 : -1);
  else if (k.startsWith('Arrow')) { const st = e.shiftKey ? 10 : 1; if (k === 'ArrowLeft') S.geo.x -= st; if (k === 'ArrowRight') S.geo.x += st; if (k === 'ArrowUp') S.geo.y -= st; if (k === 'ArrowDown') S.geo.y += st; persist(); draw(); }
  else if (k === 'Escape') { live = null; S.sel = -1; clearLasso(); $('hint').hidden = true; closeMenu(); if (!docked()) toggleDesc(false); presenting(false); draw(); }   // die angeheftete Seitenleiste bleibt; <I> blendet sie aus
  else used = false;
  if (used) e.preventDefault();
});

/* ---------- Start ---------- */
$('btnStart').addEventListener('click', () => {
  $('splash').hidden = true; app.hidden = false;
  const fresh = FRESH;
  if (S.descDock && S.descOpen) { $('descPanel').hidden = false; applyDock(false); }   // angeheftete Seitenleiste war beim letzten Mal offen
  resize(); if (fresh || !S.view.k || !S.view.ox) { fitView(); } draw();
  if (!fresh && S.objs.length) toast('Letzte Konstruktion wiederhergestellt');
  if (!isInstalledApp() && canFullscreen() && matchMedia('(pointer: coarse)').matches) toggleFullscreen();
});
let FRESH = true; try { FRESH = !localStorage.getItem(KEY); } catch (e) { }
try { restore(); } catch (e) { }
setTool(S.tool === 'angle' ? 'line' : S.tool); setColor(S.color); setThick(S.thick); setDash(S.dash || 0, false); setMeasure(S.measure); setGeoOn(S.geo.on);
$('optGeoPdf').checked = S.geoPdf; $('optCopyTransp').checked = S.copyTransparent; $('optCompass').checked = S.compass; $('optSegEnds').checked = S.segEnds; $('optArcEnds').checked = S.arcEnds; $('optArcNames').checked = S.arcNames; $('optSnap').checked = S.snap; $('optLabels').checked = S.labels;
setBg(S.bg === 'camera' ? 'grid' : S.bg);
hist = [snapshot()]; hidx = 0; updUndo();
$('hint').hidden = true; applyDock(false);
if (!canFullscreen() || isInstalledApp()) $('btnFull').hidden = true;
window.addEventListener('resize', () => { if (!app.hidden) { resize(); applyDock(); } });
logoImg.onload = () => { geoSprite = null; geoLayer.key = null; if (!app.hidden) draw(); };
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
