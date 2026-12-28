// Pure vision/ML helpers, shared by the app and the Node parity test (must match tools/synth.py).
export const FINGERS = [[1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20]];
export const COLORS = ['#ffb347','#4fd1ff','#5cf2a0','#a78bfa','#ff7ab6'];
export const PALM = [[0,1],[0,5],[5,9],[9,13],[13,17],[0,17]];

// wrist-centred, palm-scaled, roll-normalised (wrist->middle-MCP points up); AR = video width/height
export function feat(p, AR = 4/3) {
  const w = p[0], m = p[9], vx = (m.x-w.x)*AR, vy = m.y-w.y, s = Math.hypot(vx, vy) || 1;
  const a = Math.atan2(vx, -vy), c = Math.cos(a), sn = Math.sin(a), o = [];
  for (const q of p) { const x=(q.x-w.x)*AR, y=q.y-w.y, z=(q.z-w.z)*AR; o.push((x*c+y*sn)/s, (-x*sn+y*c)/s, z/s); }
  return o;
}
export function dist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const t = a[i]-b[i]; s += t*t; } return Math.sqrt(s); }

// few-shot k-NN; samples = [{l, f, s?}] (s = synthetic seed; your own samples count more)
export function knn(f, S, k = 5, thr = 3.2) {
  if (!S.length) return null;
  const n = S.map(x => ({ l: x.l, d: dist(x.f, f) * (x.s ? 1 : .7) })).sort((a, b) => a.d - b.d).slice(0, k);
  if (n[0].d > thr) return null;
  const v = {}; let tot = 0;
  for (const x of n) { const w = 1/(x.d+.05); v[x.l] = (v[x.l]||0)+w; tot += w; }
  const [l, sc] = Object.entries(v).sort((a, b) => b[1]-a[1])[0];
  return { l, conf: sc/tot, d: n[0].d };
}

// rule-based fallback from finger extension
export function rules(p, AR = 4/3) {
  const d2 = (a, b) => Math.hypot((p[a].x-p[b].x)*AR, p[a].y-p[b].y);
  const ext = [8,12,16,20].map(t => d2(t,0) > d2(t-2,0)*1.15), th = d2(4,17) > d2(3,17)*1.1;
  const [i,m,r,k] = ext, n = ext.filter(Boolean).length; let l = null;
  if (n === 4) l = 'Hello'; else if (n === 0) l = th ? 'Good' : 'Yes';
  else if (i && !m && !r && !k) l = 'I'; else if (i && m && !r && !k) l = 'Peace'; else if (i && m && r && !k) l = 'Please';
  if (i && !m && !r && k && th) l = 'I love you';
  return l ? { l, conf: .6 } : null;
}

// representative drawing of a gesture: the most central sample, flipped so the thumb base is on the left
export function medoid(arr) {
  const m = arr.slice(0, 40); let best = 0, bs = 1e18;
  m.forEach((a, i) => { let s = 0; m.forEach(b => s += dist(a, b)); if (s < bs) { bs = s; best = i; } });
  const f = m[best].slice(); if (f[3] > 0) for (let i = 0; i < 63; i += 3) f[i] = -f[i];
  return f;
}
export function fitPts(f, w, h, pad = .12) {
  const xs = [], ys = []; for (let i = 0; i < 21; i++) { xs.push(f[i*3]); ys.push(f[i*3+1]); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min(w*(1-2*pad)/(x1-x0||1), h*(1-2*pad)/(y1-y0||1)), cx = (x0+x1)/2, cy = (y0+y1)/2;
  return xs.map((x, i) => [w/2 + (x-cx)*s, h/2 + (ys[i]-cy)*s]);
}
export function drawHand(ctx, pts, { lw = 3, glow = 12, alpha = 1, dots = true } = {}) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.shadowBlur = glow; ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.shadowColor = '#8b9cff';
  for (const [a, b] of PALM) { ctx.beginPath(); ctx.moveTo(...pts[a]); ctx.lineTo(...pts[b]); ctx.stroke(); }
  FINGERS.forEach((ch, fi) => {
    ctx.strokeStyle = ctx.shadowColor = COLORS[fi]; ctx.beginPath();
    const path = fi === 0 ? [0, ...ch] : ch;
    ctx.moveTo(...pts[path[0]]); for (const i of path.slice(1)) ctx.lineTo(...pts[i]); ctx.stroke();
    if (dots) for (const i of ch) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], lw*1.1, 0, 7); ctx.fill(); }
  });
  ctx.restore();
}

// ---------- facial gesture recognition (MediaPipe FaceLandmarker blendshapes + head pose)
export const FACE_KEYS = [
  'browDownLeft', 'browDownRight', 'browInnerUp', 'browOuterUpLeft', 'browOuterUpRight',
  'cheekPuff', 'eyeBlinkLeft', 'eyeBlinkRight', 'eyeSquintLeft', 'eyeSquintRight',
  'jawOpen', 'mouthClose', 'mouthFrownLeft', 'mouthFrownRight', 'mouthFunnel',
  'mouthLeft', 'mouthPressLeft', 'mouthPressRight', 'mouthPucker',
  'mouthSmileLeft', 'mouthSmileRight', 'noseSneerLeft', 'noseSneerRight',
];

export const FACE_STARTERS = [
  { label: 'Water', cue: 'Open mouth wide' },
  { label: 'Lunch', cue: 'Puff cheeks or pucker lips' },
  { label: 'Washroom', cue: 'Wink one eye' },
  { label: 'Pain', cue: 'Furrow brow & squint' },
  { label: 'Help', cue: 'Raise eyebrows high' },
  { label: 'Yes', cue: 'Smile' },
  { label: 'No', cue: 'Turn head side to side' },
];

function blendMap(blendshapes) {
  const m = Object.create(null);
  const cats = Array.isArray(blendshapes) ? blendshapes : blendshapes?.categories;
  if (Array.isArray(cats)) {
    for (const c of cats) if (c && c.categoryName) m[c.categoryName] = Number(c.score) || 0;
  } else if (blendshapes && typeof blendshapes === 'object') {
    for (const [k, v] of Object.entries(blendshapes)) m[k] = Number(v) || 0;
  }
  return m;
}

function headPose(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 264) return { pitch: 0, yaw: 0 };
  const nose = landmarks[1], le = landmarks[33], re = landmarks[263], top = landmarks[10], chin = landmarks[152];
  if (!nose || !le || !re || !top || !chin) return { pitch: 0, yaw: 0 };
  const eyeX = (le.x + re.x) / 2, eyeY = (le.y + re.y) / 2;
  const h = Math.hypot(chin.x - top.x, chin.y - top.y) || 0.2;
  const clamp = v => Math.max(-1, Math.min(1, v));
  return {
    yaw: clamp((nose.x - eyeX) / h),
    pitch: clamp(((nose.y - eyeY) / h) - 0.35),
  };
}

export function faceFeat(blendshapes, landmarks = null) {
  const m = blendMap(blendshapes);
  const { pitch, yaw } = headPose(landmarks);
  const out = FACE_KEYS.map(k => +(m[k] || 0).toFixed(4));
  out.push(+pitch.toFixed(4), +yaw.toFixed(4));
  return out;
}

export function faceRules(blendshapes, landmarks = null) {
  const m = blendMap(blendshapes);
  const b = k => m[k] || 0;
  const { yaw } = headPose(landmarks);
  const smile = (b('mouthSmileLeft') + b('mouthSmileRight')) / 2;
  const browDown = (b('browDownLeft') + b('browDownRight')) / 2;
  const squint = (b('eyeSquintLeft') + b('eyeSquintRight')) / 2;
  const sneer = (b('noseSneerLeft') + b('noseSneerRight')) / 2;
  const winkDiff = Math.abs(b('eyeBlinkLeft') - b('eyeBlinkRight'));
  const winkMax = Math.max(b('eyeBlinkLeft'), b('eyeBlinkRight'));

  if (winkDiff > 0.5 && winkMax > 0.62) return { l: 'Washroom', conf: 0.78 };
  if (b('jawOpen') > 0.56 && smile < 0.35) return { l: 'Water', conf: 0.76 };
  if (b('cheekPuff') > 0.46 || b('mouthPucker') > 0.6) return { l: 'Lunch', conf: 0.74 };
  if (browDown > 0.44 && (squint > 0.35 || sneer > 0.35)) return { l: 'Pain', conf: 0.75 };
  if (b('browInnerUp') > 0.55 && b('jawOpen') < 0.35) return { l: 'Help', conf: 0.74 };
  if (smile > 0.56) return { l: 'Yes', conf: 0.76 };
  if (Math.abs(yaw) > 0.24) return { l: 'No', conf: 0.72 };
  return null;
}

const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109,10];
const FACE_LIPS = [61,146,91,181,84,17,314,405,321,375,291,409,270,269,267,0,37,39,40,185,61];
const FACE_BROW_L = [70,63,105,66,107];
const FACE_BROW_R = [336,296,334,293,300];
const FACE_EYE_L = [33,160,158,133,153,144,33];
const FACE_EYE_R = [362,385,387,263,373,380,362];

export function drawFace(ctx, landmarks, w, h, { glow = 8 } = {}) {
  if (!Array.isArray(landmarks) || landmarks.length < 410) return;
  const trace = (idx, color, lw = 1.8) => {
    ctx.strokeStyle = color; ctx.shadowColor = color; ctx.lineWidth = lw;
    ctx.beginPath();
    idx.forEach((id, k) => {
      const p = landmarks[id]; if (!p) return;
      const x = p.x * w, y = p.y * h;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowBlur = glow;
  trace(FACE_OVAL, 'rgba(79, 209, 255, 0.35)', 1.5);
  trace(FACE_BROW_L, '#a78bfa', 2);
  trace(FACE_BROW_R, '#a78bfa', 2);
  trace(FACE_EYE_L, '#4fd1ff', 1.8);
  trace(FACE_EYE_R, '#4fd1ff', 1.8);
  trace(FACE_LIPS, '#5cf2a0', 2);
  ctx.restore();
}

