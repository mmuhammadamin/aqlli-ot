// QURILGAN FAYL — tahrirlamang (server/src/worker.js + src/engine.js)
var module;
/* Aqlli Ot — shaxmat qoidalari va oddiy dvijok (0x88). Tashqi kutubxonasiz. */
const FILES = 'abcdefgh';
const sqName = s => FILES[s & 7] + ((s >> 4) + 1);
const sqIdx = n => (n.charCodeAt(1) - 49) * 16 + (n.charCodeAt(0) - 97);
const colorOf = p => (p === p.toUpperCase() ? 'w' : 'b');
const KN = [33, 31, 18, 14, -33, -31, -18, -14];
const KG = [1, -1, 16, -16, 17, 15, -17, -15];
const DIAG = [17, 15, -17, -15];
const ORTH = [1, -1, 16, -16];
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

class Chess {
  constructor(fen = START) { this.load(fen); }
  load(fen) {
    const [pl, turn, cas, ep, hm, fm] = fen.trim().split(/\s+/);
    this.b = new Array(128).fill(null);
    let r = 7, f = 0;
    for (const c of pl) {
      if (c === '/') { r--; f = 0; }
      else if (/\d/.test(c)) f += +c;
      else { this.b[r * 16 + f] = c; f++; }
    }
    this.turn = turn || 'w';
    this.cas = cas && cas !== '-' ? cas : '';
    this.ep = ep && ep !== '-' ? sqIdx(ep) : -1;
    this.hm = +(hm || 0); this.fm = +(fm || 1);
    this.hist = [];
    return this;
  }
  fen() {
    let s = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) e++; else { if (e) { s += e; e = 0; } s += p; }
      }
      if (e) s += e;
      if (r) s += '/';
    }
    return `${s} ${this.turn} ${this.cas || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.hm} ${this.fm}`;
  }
  get(n) { return this.b[sqIdx(n)]; }
  king(c) { const k = c === 'w' ? 'K' : 'k'; for (let s = 0; s < 120; s++) if (!(s & 0x88) && this.b[s] === k) return s; return -1; }
  attacked(s, by) {
    const b = this.b;
    const pd = by === 'w' ? -16 : 16, P = by === 'w' ? 'P' : 'p';
    for (const d of [pd - 1, pd + 1]) { const t = s + d; if (!(t & 0x88) && b[t] === P) return true; }
    const N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k';
    for (const d of KN) { const t = s + d; if (!(t & 0x88) && b[t] === N) return true; }
    for (const d of KG) { const t = s + d; if (!(t & 0x88) && b[t] === K) return true; }
    const BQ = by === 'w' ? 'BQ' : 'bq', RQ = by === 'w' ? 'RQ' : 'rq';
    for (const d of DIAG) { let t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (BQ.includes(p)) return true; break; } t += d; } }
    for (const d of ORTH) { let t = s + d; while (!(t & 0x88)) { const p = b[t]; if (p) { if (RQ.includes(p)) return true; break; } t += d; } }
    return false;
  }
  inCheck(c = this.turn) { const k = this.king(c); return k >= 0 && this.attacked(k, c === 'w' ? 'b' : 'w'); }
  pseudo(onlyCaps = false) {
    const b = this.b, us = this.turn, them = us === 'w' ? 'b' : 'w', out = [];
    const add = (from, to, flag, promo) => {
      const piece = b[from], cap = flag === 'e' ? (us === 'w' ? 'p' : 'P') : b[to];
      if (promo) for (const q of 'qrbn') out.push({ from, to, piece, captured: cap, promo: us === 'w' ? q.toUpperCase() : q, flag });
      else out.push({ from, to, piece, captured: cap, flag });
    };
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) continue;
      const p = b[s]; if (!p || colorOf(p) !== us) continue;
      const t = p.toLowerCase();
      if (t === 'p') {
        const d = us === 'w' ? 16 : -16, startR = us === 'w' ? 1 : 6, lastR = us === 'w' ? 7 : 0;
        const one = s + d;
        if (!onlyCaps && !(one & 0x88) && !b[one]) {
          add(s, one, 'n', (one >> 4) === lastR);
          const two = one + d;
          if ((s >> 4) === startR && !b[two]) add(s, two, 'b');
        }
        for (const c of [d - 1, d + 1]) {
          const to = s + c; if (to & 0x88) continue;
          if (b[to] && colorOf(b[to]) === them) add(s, to, 'c', (to >> 4) === lastR);
          else if (to === this.ep) add(s, to, 'e');
        }
      } else if (t === 'n' || t === 'k') {
        for (const d of (t === 'n' ? KN : KG)) {
          const to = s + d; if (to & 0x88) continue;
          const q = b[to];
          if (!q) { if (!onlyCaps) add(s, to, 'n'); } else if (colorOf(q) === them) add(s, to, 'c');
        }
        if (t === 'k' && !onlyCaps) {
          const home = us === 'w' ? 4 : 116;
          if (s === home && !this.attacked(s, them)) {
            const K = us === 'w' ? 'K' : 'k', Q = us === 'w' ? 'Q' : 'q', R = us === 'w' ? 'R' : 'r';
            if (this.cas.includes(K) && b[s + 3] === R && !b[s + 1] && !b[s + 2] && !this.attacked(s + 1, them) && !this.attacked(s + 2, them)) add(s, s + 2, 'k');
            if (this.cas.includes(Q) && b[s - 4] === R && !b[s - 1] && !b[s - 2] && !b[s - 3] && !this.attacked(s - 1, them) && !this.attacked(s - 2, them)) add(s, s - 2, 'q');
          }
        }
      } else {
        const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : KG;
        for (const d of dirs) {
          let to = s + d;
          while (!(to & 0x88)) {
            const q = b[to];
            if (!q) { if (!onlyCaps) add(s, to, 'n'); }
            else { if (colorOf(q) === them) add(s, to, 'c'); break; }
            to += d;
          }
        }
      }
    }
    return out;
  }
  make(m) {
    const b = this.b, us = this.turn;
    this.hist.push({ m, cas: this.cas, ep: this.ep, hm: this.hm, fm: this.fm });
    b[m.to] = m.promo || m.piece; b[m.from] = null;
    if (m.flag === 'e') b[m.to + (us === 'w' ? -16 : 16)] = null;
    if (m.flag === 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; }
    if (m.flag === 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; }
    this.ep = m.flag === 'b' ? (m.from + m.to) >> 1 : -1;
    const strip = ch => { this.cas = this.cas.replace(ch, ''); };
    if (m.piece === 'K') { strip('K'); strip('Q'); }
    if (m.piece === 'k') { strip('k'); strip('q'); }
    for (const s of [m.from, m.to]) { if (s === 0) strip('Q'); if (s === 7) strip('K'); if (s === 112) strip('q'); if (s === 119) strip('k'); }
    this.hm = m.piece.toLowerCase() === 'p' || m.captured ? 0 : this.hm + 1;
    if (us === 'b') this.fm++;
    this.turn = us === 'w' ? 'b' : 'w';
  }
  undo() {
    const h = this.hist.pop(); if (!h) return null;
    const { m } = h, b = this.b;
    this.turn = this.turn === 'w' ? 'b' : 'w';
    const us = this.turn;
    b[m.from] = m.piece;
    b[m.to] = m.flag === 'e' ? null : (m.captured || null);
    if (m.flag === 'e') b[m.to + (us === 'w' ? -16 : 16)] = m.captured;
    if (m.flag === 'k') { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = null; }
    if (m.flag === 'q') { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = null; }
    this.cas = h.cas; this.ep = h.ep; this.hm = h.hm; this.fm = h.fm;
    return m;
  }
  legal(onlyCaps = false) {
    const us = this.turn, out = [];
    for (const m of this.pseudo(onlyCaps)) { this.make(m); if (!this.inCheck(us)) out.push(m); this.undo(); }
    return out;
  }
  san(m, all) {
    let s;
    if (m.flag === 'k') s = 'O-O';
    else if (m.flag === 'q') s = 'O-O-O';
    else {
      const t = m.piece.toUpperCase();
      s = t === 'P' ? '' : t;
      if (t !== 'P') {
        const amb = (all || this.legal()).filter(o => o.piece === m.piece && o.to === m.to && o.from !== m.from);
        if (amb.length) {
          const sf = amb.some(o => (o.from & 7) === (m.from & 7)), sr = amb.some(o => (o.from >> 4) === (m.from >> 4));
          s += !sf ? FILES[m.from & 7] : !sr ? (m.from >> 4) + 1 : sqName(m.from);
        }
      }
      if (m.captured) s += (t === 'P' ? FILES[m.from & 7] : '') + 'x';
      s += sqName(m.to);
      if (m.promo) s += '=' + m.promo.toUpperCase();
    }
    this.make(m);
    if (this.inCheck()) s += this.legal().length ? '+' : '#';
    this.undo();
    return s;
  }
  /* Tashqi qulay API: {from:'e2',to:'e4',promo:'q'} */
  find(from, to, promo) {
    const f = sqIdx(from), t = sqIdx(to);
    const ms = this.legal().filter(m => m.from === f && m.to === t);
    if (!ms.length) return null;
    if (ms.length > 1) return ms.find(m => m.promo && m.promo.toLowerCase() === (promo || 'q')) || ms[0];
    return ms[0];
  }
  move(from, to, promo) { const m = this.find(from, to, promo); if (!m) return null; const s = this.san(m); this.make(m); return { ...m, san: s }; }
  moveSan(san) {
    const all = this.legal();
    const clean = x => x.replace(/[+#!?]/g, '');
    const m = all.find(o => clean(this.san(o, all)) === clean(san));
    if (!m) return null; const s = this.san(m, all); this.make(m); return { ...m, san: s };
  }
  movesFrom(name) { const s = sqIdx(name); return this.legal().filter(m => m.from === s); }
  isMate() { return this.inCheck() && !this.legal().length; }
  isStalemate() { return !this.inCheck() && !this.legal().length; }
  insufficient() {
    const ps = this.b.filter(Boolean).map(p => p.toLowerCase()).filter(p => p !== 'k');
    return ps.length === 0 || (ps.length === 1 && 'bn'.includes(ps[0]));
  }
  over() { return !this.legal().length || this.insufficient() || this.hm >= 100; }
  clone() { const c = new Chess(this.fen()); return c; }
}

/* ---------- Baholash va qidiruv ---------- */
const PST_N = [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,5,5,0,-20,-40,-30,5,10,15,15,10,5,-30,-30,0,15,20,20,15,0,-30,-30,5,15,20,20,15,5,-30,-30,0,10,15,15,10,0,-30,-40,-20,0,0,0,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50];
const PST_P = [0,0,0,0,0,0,0,0,5,10,10,-20,-20,10,10,5,5,-5,-10,0,0,-10,-5,5,0,0,0,20,20,0,0,0,5,5,10,25,25,10,5,5,10,10,20,30,30,20,10,10,50,50,50,50,50,50,50,50,0,0,0,0,0,0,0,0];
const PST_B = [-20,-10,-10,-10,-10,-10,-10,-20,-10,5,0,0,0,0,5,-10,-10,10,10,10,10,10,10,-10,-10,0,10,10,10,10,0,-10,-10,5,5,10,10,5,5,-10,-10,0,5,10,10,5,0,-10,-10,0,0,0,0,0,0,-10,-20,-10,-10,-10,-10,-10,-10,-20];
const PST_K = [20,30,10,0,0,10,30,20,20,20,0,0,0,0,20,20,-10,-20,-20,-20,-20,-20,-20,-10,-20,-30,-30,-40,-40,-30,-30,-20,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30];
function pst(p, s) {
  const t = p.toLowerCase(), w = p !== t;
  const f = s & 7, r = s >> 4, i = (w ? r : 7 - r) * 8 + f;
  return t === 'n' ? PST_N[i] : t === 'p' ? PST_P[i] : t === 'b' ? PST_B[i] : t === 'k' ? PST_K[i] : 0;
}
function evaluate(c) { // oq nuqtai nazaridan, santipiyodada
  let s = 0;
  for (let q = 0; q < 120; q++) {
    if (q & 0x88) continue; const p = c.b[q]; if (!p) continue;
    const v = VAL[p.toLowerCase()] + pst(p, q);
    s += colorOf(p) === 'w' ? v : -v;
  }
  return s;
}
const MATE = 100000;
function order(ms) { return ms.sort((a, b) => ((b.captured ? VAL[b.captured.toLowerCase()] * 10 - VAL[b.piece.toLowerCase()] : 0) + (b.promo ? 800 : 0)) - ((a.captured ? VAL[a.captured.toLowerCase()] * 10 - VAL[a.piece.toLowerCase()] : 0) + (a.promo ? 800 : 0))); }
function quiesce(c, alpha, beta, st) {
  st.n++;
  const sign = c.turn === 'w' ? 1 : -1;
  const stand = sign * evaluate(c);
  if (st.noQ) return stand;
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (st.n > st.max) return alpha;
  for (const m of order(c.legal(true))) {
    c.make(m); const v = -quiesce(c, -beta, -alpha, st); c.undo();
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
function negamax(c, depth, alpha, beta, ply, st) {
  const ms = c.legal();
  if (!ms.length) return c.inCheck() ? -MATE + ply : 0;
  if (c.hm >= 100 || c.insufficient()) return 0;
  if (depth <= 0) return quiesce(c, alpha, beta, st);
  st.n++;
  let best = -Infinity;
  for (const m of order(ms)) {
    c.make(m); const v = -negamax(c, depth - 1, -beta, -alpha, ply + 1, st); c.undo();
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
/* Har bir yurishni baholash: [{m, score}] — score yuruvchi tomon nuqtai nazaridan */
function scoreMoves(c, depth = 2, max = 60000, noQ = false) {
  const st = { n: 0, max, noQ };
  const ms = c.legal(), out = [];
  for (const m of order(ms)) {
    c.make(m); const v = -negamax(c, depth - 1, -Infinity, Infinity, 1, st); c.undo();
    out.push({ m, score: v });
  }
  return out.sort((a, b) => b.score - a.score);
}
function bestMove(c, depth = 3, max = 80000) { const s = scoreMoves(c, depth, max); return s[0] || null; }
/* Pozitsiya bahosi yuruvchi tomon uchun */
function evalPos(c, depth = 2) {
  if (!c.legal().length) return c.inCheck() ? -MATE : 0;
  const s = scoreMoves(c, depth); return s[0].score;
}


/* ---------- Dars yordamchilari ---------- */
/* Erkin rejim: shohsiz taxtada bitta donaning yurishlari (oq donalar katta harf) */
function freeMoves(pieces, sq) {
  const p = pieces[sq]; if (!p) return [];
  const t = p.toLowerCase(), white = p !== t, out = [];
  const f0 = FILES.indexOf(sq[0]), r0 = +sq[1] - 1;
  const at = (f, r) => (f < 0 || f > 7 || r < 0 || r > 7) ? undefined : (pieces[FILES[f] + (r + 1)] || null);
  const enemy = q => q && (q === q.toUpperCase()) !== white;
  const push = (f, r) => out.push(FILES[f] + (r + 1));
  if (t === 'p') {
    const d = white ? 1 : -1;
    if (at(f0, r0 + d) === null) { push(f0, r0 + d); if (r0 === (white ? 1 : 6) && at(f0, r0 + 2 * d) === null) push(f0, r0 + 2 * d); }
    for (const df of [-1, 1]) { const q = at(f0 + df, r0 + d); if (enemy(q)) push(f0 + df, r0 + d); }
    return out;
  }
  const jumps = t === 'n' ? [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]] : t === 'k' ? [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]] : null;
  if (jumps) { for (const [a, b] of jumps) { const q = at(f0 + a, r0 + b); if (q === null || enemy(q)) push(f0 + a, r0 + b); } return out; }
  const dirs = t === 'r' ? [[1,0],[-1,0],[0,1],[0,-1]] : t === 'b' ? [[1,1],[1,-1],[-1,1],[-1,-1]] : [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  for (const [a, b] of dirs) { let f = f0 + a, r = r0 + b; while (true) { const q = at(f, r); if (q === undefined) break; if (q === null) { push(f, r); } else { if (enemy(q)) push(f, r); break; } f += a; r += b; } }
  return out;
}
const stripSan = x => x.replace(/[+#!?]/g, '');
/* move: {san, captured, flag, promo, piece}; scores: oldindan hisoblangan scoreMoves natijasi (good uchun) */
function goalMet(goal, mv, scores) {
  if (!goal || goal.any) return true;
  if (goal.san) return goal.san.map(stripSan).includes(stripSan(mv.san));
  if (goal.mate) return mv.san.endsWith('#');
  if (goal.check) return /[+#]$/.test(mv.san);
  if (goal.capture) return !!mv.captured;
  if (goal.castle) return mv.flag === 'k' || mv.flag === 'q';
  if (goal.promo) return !!mv.promo;
  if (goal.ep) return mv.flag === 'e';
  if (goal.good != null) {
    if (goal.piece && mv.piece.toUpperCase() !== goal.piece) return false;
    const best = scores[0].score, me = scores.find(x => x.m.from === mv.from && x.m.to === mv.to && (x.m.promo || '') === (mv.promo || ''));
    return !!me && me.score >= best - goal.good;
  }
  return false;
}

function perft(c, d) { if (!d) return 1; let n = 0; for (const m of c.legal()) { c.make(m); n += perft(c, d - 1); c.undo(); } return n; }

const ENGINE = { freeMoves, goalMet, stripSan, Chess, START, sqName, sqIdx, colorOf, VAL, MATE, evaluate, scoreMoves, bestMove, evalPos, perft };
if (typeof module !== 'undefined') module.exports = ENGINE;

/* Aqlli Ot — online server (Cloudflare Worker + D1).
 * Bu fayl qurishda ../src/engine.js bilan birlashtiriladi (ENGINE global).
 *
 * Xavfsizlik tamoyillari:
 *  - Har bir so'rov Telegram initData imzosi bilan tekshiriladi (bot tokeni orqali).
 *  - Ism-familiya serverga kelmaydi; raqib faqat nik, avatar va darajani ko'radi.
 *  - Bolalar o'rtasida erkin yozishma YO'Q: bot faqat tayyor xabarlar va tugmalar yuboradi.
 *  - Yurishlar serverda qoidalar bo'yicha tekshiriladi.
 */
const CLOCK_MS = 15 * 60 * 1000, INC_MS = 5000;
const JOIN_BEFORE = 10 * 60 * 1000, NOSHOW_AFTER = 10 * 60 * 1000;
const MAX_PENDING_OUT = 5, MAX_DAYS_AHEAD = 14, MIN_LEAD = 10 * 60 * 1000;
const NICK_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;
const AVATARS = ['🦊', '🐼', '🐯', '🐰', '🦁', '🐸', '🐻', '🐨', '🐵', '🦉', '🐧', '🐢'];

const now = () => Date.now();
const rid = () => { const a = new Uint8Array(9); crypto.getRandomValues(a); return [...a].map(x => x.toString(36).padStart(2, '0')).join('').slice(0, 14); };

/* ---------------- HTTP yordamchilari ---------------- */
function cors(env, req) {
  const o = req.headers.get('Origin') || '';
  const allow = (env.ALLOW_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const ok = allow.includes(o) || allow.includes('*');
  return { 'Access-Control-Allow-Origin': ok ? o || '*' : allow[0] || '', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Init-Data', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
const J = (obj, status = 200, h = {}) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...h } });
class HttpErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (msg, code = 400) => { throw new HttpErr(code, msg); };

/* ---------------- Telegram initData tekshiruvi ---------------- */
async function hmac(keyBytes, data) {
  const k = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, typeof data === 'string' ? new TextEncoder().encode(data) : data));
}
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
async function verifyInitData(initData, botToken) {
  if (!initData) bad("Telegram ichida oching", 401);
  const p = new URLSearchParams(initData), hash = p.get('hash'); if (!hash) bad('imzo yo\'q', 401);
  p.delete('hash');
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => k + '=' + v).join('\n');
  const secret = await hmac(new TextEncoder().encode('WebAppData'), botToken);
  const calc = hex(await hmac(secret, dcs));
  if (calc !== hash) bad('imzo noto\'g\'ri', 401);
  const auth = +p.get('auth_date') || 0;
  if (now() / 1000 - auth > 7 * 86400) bad('sessiya eskirgan, ilovani qayta oching', 401);
  let user = null; try { user = JSON.parse(p.get('user') || 'null'); } catch (e) {}
  if (!user || !user.id) bad('foydalanuvchi yo\'q', 401);
  return user;
}

/* ---------------- Telegram Bot API ---------------- */
async function tgCall(env, method, body) {
  try {
    const r = await fetch(`${env.TG_API || 'https://api.telegram.org'}/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return await r.json();
  } catch (e) { return { ok: false, error: String(e) }; }
}
const appBtn = (env, text, q) => ({ text, web_app: { url: env.SITE_URL + (q ? (env.SITE_URL.includes('?') ? '&' : '?') + q : '') } });
async function notify(env, tgUser, text, buttons) {
  const body = { chat_id: tgUser, text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (buttons && buttons.length) body.reply_markup = { inline_keyboard: buttons };
  return tgCall(env, 'sendMessage', body);
}
const H = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const OYLAR = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
function fmtTime(ms, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'Asia/Tashkent', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    const parts = Object.fromEntries(f.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
    return `${parts.day}-${OYLAR[+parts.month - 1]}, ${parts.hour}:${parts.minute}`;
  } catch (e) { return new Date(ms).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; }
}
const who = p => `${p.avatar} <b>${H(p.nick)}</b> (${p.level}-daraja, reyting ${p.rating})`;

/* ---------------- Ma'lumotlar ---------------- */
const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];
const run = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).run();
async function myPlayer(env, user, pid, needEnabled = true) {
  const p = await one(env, 'SELECT * FROM players WHERE tg_user=? AND local_pid=?', user.id, String(pid || ''));
  if (!p) bad('profil online yoqilmagan', 403);
  if (needEnabled && !p.enabled) bad('online o\'yin o\'chirilgan', 403);
  await run(env, 'UPDATE players SET seen=? WHERE id=?', now(), p.id);
  return p;
}
const getP = (env, id) => one(env, 'SELECT * FROM players WHERE id=?', id);
const pub = p => p && ({ id: p.id, nick: p.nick, avatar: p.avatar, level: p.level, rating: p.rating, games: p.games, age: p.age || null });
async function blocked(env, p1, p2) {
  const r = await one(env, 'SELECT 1 x FROM blocks WHERE (tg_user=? AND player=?) OR (tg_user=? AND player=?)', p1.tg_user, p2.id, p2.tg_user, p1.id);
  return !!r;
}

/* ---------------- Band qilish ---------------- */
function checkTime(t) {
  t = +t; if (!Number.isFinite(t)) bad('vaqt noto\'g\'ri');
  if (t < now() + MIN_LEAD) bad('vaqt kamida 10 daqiqa keyin bo\'lishi kerak');
  if (t > now() + MAX_DAYS_AHEAD * 86400000) bad('vaqt 14 kundan oshmasin');
  return Math.round(t / 60000) * 60000;
}
function bookingButtons(env, bk) {
  return [[{ text: '✅ Tasdiqlash', callback_data: 'ok:' + bk.id }, { text: '❌ Rad etish', callback_data: 'no:' + bk.id }],
          [appBtn(env, '🕒 Boshqa vaqt taklif qilish', 'b=' + bk.id)]];
}
async function sendInvite(env, bk, from, to, isCounter) {
  const t = fmtTime(bk.time, to.tz);
  const head = isCounter ? '🕒 <b>Yangi vaqt taklif qilindi</b>' : '🔔 <b>Shaxmat o\'yiniga taklif</b>';
  const text = `${head}\n\n${who(from)} sizning ${to.avatar} <b>${H(to.nick)}</b> profilingiz bilan\n📅 <b>${t}</b> da o'ynashni taklif qilyapti.\n\nTasdiqlaysizmi?`;
  return notify(env, to.tg_user, text, bookingButtons(env, bk));
}
async function respond(env, bk, me, action, time) {
  if (bk.status !== 'pending') bad('bu taklif endi faol emas');
  if (bk.waiting_for !== me.id) bad('javob sizdan kutilmayapti');
  const otherId = bk.a === me.id ? bk.b : bk.a, other = await getP(env, otherId);
  if (action === 'ok') {
    if (bk.time < now()) bad('taklif vaqti o\'tib ketgan');
    const white = Math.random() < 0.5 ? bk.a : bk.b;
    await run(env, "UPDATE bookings SET status='confirmed', waiting_for=NULL, white=?, updated=? WHERE id=?", white, now(), bk.id);
    for (const [p, o] of [[me, other], [other, me]]) {
      const col = white === p.id ? 'oq ⚪' : 'qora ⚫';
      await notify(env, p.tg_user, `✅ <b>O'yin tasdiqlandi!</b>\n\n${p.avatar} <b>${H(p.nick)}</b> — ${who(o)}\n📅 <b>${fmtTime(bk.time, p.tz)}</b>\nSiz ${col} donalar bilan o'ynaysiz.\n\nO'yindan 1 soat va 10 daqiqa oldin eslatma yuboraman.`);
    }
    return 'confirmed';
  }
  if (action === 'no') {
    await run(env, "UPDATE bookings SET status='declined', waiting_for=NULL, updated=? WHERE id=?", now(), bk.id);
    await notify(env, other.tg_user, `❌ ${who(me)} ${fmtTime(bk.time, other.tz)} dagi o'yinni rad etdi.\nBoshqa vaqt yoki boshqa raqib tanlashingiz mumkin.`, [[appBtn(env, '♟ Raqib tanlash', 'o=1')]]);
    return 'declined';
  }
  if (action === 'time') {
    const t = checkTime(time);
    await run(env, 'UPDATE bookings SET time=?, waiting_for=?, reminded=0, updated=? WHERE id=?', t, other.id, now(), bk.id);
    await sendInvite(env, { ...bk, time: t }, me, other, true);
    return 'pending';
  }
  bad('noma\'lum amal');
}

/* ---------------- O'yin ---------------- */
function liveClock(g, t = now()) {
  let wt = g.wt, bt = g.bt;
  if (g.status === 'active' && g.last_ts) {
    const turn = (g.fen.split(' ')[1] || 'w'), el = t - g.last_ts;
    if (turn === 'w') wt -= el; else bt -= el;
  }
  return { wt: Math.max(0, wt), bt: Math.max(0, bt) };
}
function eloDelta(ra, rb, score, ga) { const k = ga < 10 ? 40 : 24; return Math.round(k * (score - 1 / (1 + Math.pow(10, (rb - ra) / 400)))); }
async function finishGame(env, g, result, reason, rated = true) {
  if (g.status === 'finished') return g;
  const W = await getP(env, g.white), B = await getP(env, g.black);
  const sw = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  let dw = 0, db = 0;
  if (rated && W && B) { dw = eloDelta(W.rating, B.rating, sw, W.games); db = eloDelta(B.rating, W.rating, 1 - sw, B.games); }
  const clk = liveClock(g), t = now();
  const r = await run(env, "UPDATE games SET status='finished', result=?, reason=?, wt=?, bt=?, rdelta=?, finished=?, ver=ver+1 WHERE id=? AND status!='finished'", result, reason, clk.wt, clk.bt, dw, t, g.id);
  if (!r.meta || !r.meta.changes) return await one(env, 'SELECT * FROM games WHERE id=?', g.id); // allaqachon tugagan
  if (W) await run(env, 'UPDATE players SET rating=MAX(100, rating+?), games=games+?, wins=wins+? WHERE id=?', dw, rated ? 1 : 0, sw === 1 ? 1 : 0, W.id);
  if (B) await run(env, 'UPDATE players SET rating=MAX(100, rating+?), games=games+?, wins=wins+? WHERE id=?', db, rated ? 1 : 0, sw === 0 ? 1 : 0, B.id);
  await run(env, "UPDATE bookings SET status='done', updated=? WHERE id=?", t, g.id);
  const SAB = { mate: 'mot', stalemate: 'pat (durang)', draw: 'durang', resign: 'taslim bo\'lish', time: 'vaqt tugashi', noshow: 'raqib kelmadi', agreed: 'kelishilgan durang' };
  for (const [p, o, col, d] of [[W, B, 'w', dw], [B, W, 'b', db]]) {
    if (!p) continue;
    const won = (col === 'w' && sw === 1) || (col === 'b' && sw === 0), draw = sw === 0.5;
    const res = draw ? '🤝 Durang' : won ? '🏆 G\'alaba!' : '🙂 Bu safar raqib yutdi';
    const dl = rated ? `\nReyting: ${p.rating + d} (${d >= 0 ? '+' : ''}${d})` : '';
    await notify(env, p.tg_user, `♟ <b>O'yin tugadi</b> — ${p.avatar} <b>${H(p.nick)}</b> va ${o ? o.avatar + ' <b>' + H(o.nick) + '</b>' : ''}\n${res} (${SAB[reason] || reason})${dl}\n\nIkkala tomonning kuchli va zaif yurishlari tahlilini ko'ring:`, [[appBtn(env, '🔍 Tahlilni ko\'rish', 'r=' + g.id)]]);
  }
  return await one(env, 'SELECT * FROM games WHERE id=?', g.id);
}
async function gameView(env, g, me) {
  const clk = liveClock(g);
  if (g.status === 'active' && (clk.wt <= 0 || clk.bt <= 0)) {
    g = await finishGame(env, g, clk.wt <= 0 ? '0-1' : '1-0', 'time');
  }
  const you = me ? (g.white === me.id ? 'w' : g.black === me.id ? 'b' : null) : null;
  const oppId = you === 'w' ? g.black : g.white;
  const W = await getP(env, g.white), B = await getP(env, g.black), c2 = liveClock(g);
  const bk = await one(env, 'SELECT time FROM bookings WHERE id=?', g.id);
  return { id: g.id, fen: g.fen, moves: g.moves ? g.moves.split(' ') : [], status: g.status, result: g.result, reason: g.reason, wt: c2.wt, bt: c2.bt,
    turn: g.fen.split(' ')[1], you, joined: { w: !!g.jw, b: !!g.jb }, draw: g.draw, ver: g.ver, rdelta: g.rdelta, time: bk && bk.time,
    white: pub(W), black: pub(B), opp: pub(you === 'w' ? B : W), server: now(), oppId };
}

/* ---------------- API ---------------- */
const API = {
  async me(env, user) {
    const ps = await all(env, 'SELECT * FROM players WHERE tg_user=?', user.id);
    return { user: { id: user.id, first_name: user.first_name }, players: ps.map(p => ({ ...pub(p), pid: p.local_pid, enabled: !!p.enabled })) };
  },
  async register(env, user, b) {
    const nick = String(b.nick || '').trim();
    if (!NICK_RE.test(nick)) bad('nik 3–16 ta lotin harfi, raqam yoki _ bo\'lsin va harf bilan boshlansin');
    const avatar = AVATARS.includes(b.avatar) ? b.avatar : AVATARS[0];
    const age = b.age == null || b.age === '' ? null : Math.max(4, Math.min(18, Math.round(+b.age) || 0)) || null;
    const level = Math.max(0, Math.min(6, +b.level || 0)), tz = String(b.tz || 'Asia/Tashkent').slice(0, 40), pid = String(b.pid || '').slice(0, 40);
    if (!pid) bad('profil yo\'q');
    const taken = await one(env, 'SELECT id, tg_user, local_pid FROM players WHERE nick=? COLLATE NOCASE', nick);
    if (taken && !(taken.tg_user === user.id && taken.local_pid === pid)) bad('bu nik band, boshqasini tanlang', 409);
    const ex = await one(env, 'SELECT * FROM players WHERE tg_user=? AND local_pid=?', user.id, pid);
    if (ex) await run(env, 'UPDATE players SET nick=?, avatar=?, level=MAX(level, ?), tz=?, age=?, enabled=1, seen=? WHERE id=?', nick, avatar, level, tz, age, now(), ex.id);
    else {
      const cnt = await one(env, 'SELECT COUNT(*) n FROM players WHERE tg_user=?', user.id);
      if (cnt.n >= 8) bad('bitta hisobga ko\'pi bilan 8 ta profil');
      await run(env, 'INSERT INTO players (id,tg_user,local_pid,nick,avatar,level,rating,tz,age,enabled,created,seen) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)', rid(), user.id, pid, nick, avatar, level, 400 + level * 100, tz, age, now(), now());
    }
    return { player: pub(await one(env, 'SELECT * FROM players WHERE tg_user=? AND local_pid=?', user.id, pid)) };
  },
  async disable(env, user, b) {
    const p = await myPlayer(env, user, b.pid, false);
    await run(env, 'UPDATE players SET enabled=0 WHERE id=?', p.id);
    const bks = await all(env, "SELECT * FROM bookings WHERE (a=? OR b=?) AND status IN ('pending','confirmed')", p.id, p.id);
    for (const bk of bks) await cancelBooking(env, bk, p, 'online o\'yin o\'chirildi');
    return { ok: true };
  },
  async lookup(env, user, b) {
    // bot tugmasidan kelgan taklif/o'yin qaysi profilga tegishli ekanini topish
    const bk = await one(env, 'SELECT a, b FROM bookings WHERE id=?', String(b.id || ''));
    if (!bk) bad('topilmadi', 404);
    const p = await one(env, 'SELECT local_pid FROM players WHERE tg_user=? AND id IN (?, ?)', user.id, bk.a, bk.b);
    if (!p) bad('bu taklif boshqa hisobga tegishli', 404);
    return { pid: p.local_pid };
  },
  async opponents(env, user, b) {
    const me = await myPlayer(env, user, b.pid);
    const rows = await all(env, `SELECT * FROM players WHERE enabled=1 AND tg_user!=? AND id NOT IN (SELECT player FROM blocks WHERE tg_user=?)
      AND ? NOT IN (SELECT player FROM blocks WHERE tg_user=players.tg_user)
      ORDER BY ABS(rating-?) + (CASE WHEN age IS NULL OR ? IS NULL THEN 150 ELSE ABS(age-?)*80 END) ASC, seen DESC LIMIT 40`, user.id, user.id, me.id, me.rating, me.age, me.age);
    const ageOk = p => p.age == null || me.age == null || Math.abs(p.age - me.age) <= 2;
    return { me: pub(me), list: rows.map(p => ({ ...pub(p), near: Math.abs(p.rating - me.rating) <= 200 && ageOk(p) })) };
  },
  async book(env, user, b) {
    const me = await myPlayer(env, user, b.pid), opp = await getP(env, String(b.opp || ''));
    if (!opp || !opp.enabled) bad('raqib topilmadi');
    if (opp.tg_user === user.id) bad('o\'z hisobingizdagi profil bilan online o\'ynab bo\'lmaydi');
    if (await blocked(env, me, opp)) bad('bu o\'yinchi bilan o\'ynab bo\'lmaydi');
    const t = checkTime(b.time);
    const pend = await one(env, "SELECT COUNT(*) n FROM bookings WHERE a=? AND status='pending'", me.id);
    if (pend.n >= MAX_PENDING_OUT) bad('javob kutilayotgan takliflar juda ko\'p (5 ta)');
    const clash = await one(env, "SELECT id FROM bookings WHERE status IN ('pending','confirmed') AND ABS(time-?)<2400000 AND (a IN (?,?) OR b IN (?,?))", t, me.id, opp.id, me.id, opp.id);
    if (clash) bad('shu vaqtga yaqin boshqa o\'yin bor, boshqa vaqt tanlang');
    const bk = { id: rid(), a: me.id, b: opp.id, time: t };
    await run(env, "INSERT INTO bookings (id,a,b,time,status,waiting_for,created,updated) VALUES (?,?,?,?,'pending',?,?,?)", bk.id, me.id, opp.id, t, opp.id, now(), now());
    const sent = await sendInvite(env, bk, me, opp, false);
    return { booking: bk.id, notified: !!(sent && sent.ok) };
  },
  async respond(env, user, b) {
    const me = await myPlayer(env, user, b.pid), bk = await one(env, 'SELECT * FROM bookings WHERE id=?', String(b.booking || ''));
    if (!bk || (bk.a !== me.id && bk.b !== me.id)) bad('taklif topilmadi', 404);
    return { status: await respond(env, bk, me, b.action, b.time) };
  },
  async cancel(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false), bk = await one(env, 'SELECT * FROM bookings WHERE id=?', String(b.booking || ''));
    if (!bk || (bk.a !== me.id && bk.b !== me.id)) bad('taklif topilmadi', 404);
    if (!['pending', 'confirmed'].includes(bk.status)) bad('bekor qilib bo\'lmaydi');
    const g = await one(env, 'SELECT status FROM games WHERE id=?', bk.id);
    if (g && g.status === 'active') bad('o\'yin boshlangan — taslim bo\'lishingiz mumkin');
    await cancelBooking(env, bk, me, null);
    return { ok: true };
  },
  async block(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false), p = await getP(env, String(b.player || ''));
    if (!p) bad('o\'yinchi topilmadi');
    await run(env, 'INSERT OR IGNORE INTO blocks (tg_user, player, created) VALUES (?,?,?)', user.id, p.id, now());
    const bks = await all(env, "SELECT * FROM bookings WHERE status IN ('pending','confirmed') AND ((a=? AND b=?) OR (a=? AND b=?))", me.id, p.id, p.id, me.id);
    for (const bk of bks) await cancelBooking(env, bk, me, null);
    return { ok: true };
  },
  async bookings(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false), t = now();
    const rows = await all(env, `SELECT * FROM bookings WHERE (a=? OR b=?) AND (status IN ('pending','confirmed') OR (status='done' AND updated>?)) ORDER BY time ASC LIMIT 40`, me.id, me.id, t - 7 * 86400000);
    const out = [];
    for (const bk of rows) {
      const o = await getP(env, bk.a === me.id ? bk.b : bk.a), g = await one(env, 'SELECT status, result, white FROM games WHERE id=?', bk.id);
      out.push({ id: bk.id, time: bk.time, status: bk.status, mine: bk.a === me.id, waitingMe: bk.waiting_for === me.id, opp: pub(o),
        color: bk.white ? (bk.white === me.id ? 'w' : 'b') : null, canJoin: bk.status === 'confirmed' && t >= bk.time - JOIN_BEFORE && t <= bk.time + NOSHOW_AFTER,
        game: g ? { status: g.status, result: g.result } : null });
    }
    return { me: pub(me), list: out, server: t };
  },
  async join(env, user, b) {
    const me = await myPlayer(env, user, b.pid), bk = await one(env, 'SELECT * FROM bookings WHERE id=?', String(b.booking || ''));
    if (!bk || (bk.a !== me.id && bk.b !== me.id)) bad('o\'yin topilmadi', 404);
    let g = await one(env, 'SELECT * FROM games WHERE id=?', bk.id);
    if (!g) {
      if (bk.status !== 'confirmed') bad('o\'yin tasdiqlanmagan');
      const t = now();
      if (t < bk.time - JOIN_BEFORE) bad('o\'yinga ' + Math.ceil((bk.time - JOIN_BEFORE - t) / 60000) + ' daqiqadan keyin kirish mumkin');
      if (t > bk.time + NOSHOW_AFTER) bad('o\'yin vaqti o\'tib ketdi');
      const white = bk.white || bk.a, black = white === bk.a ? bk.b : bk.a;
      await run(env, "INSERT OR IGNORE INTO games (id,white,black,fen,status,wt,bt,created) VALUES (?,?,?,?,'waiting',?,?,?)", bk.id, white, black, ENGINE.START, CLOCK_MS, CLOCK_MS, t);
      g = await one(env, 'SELECT * FROM games WHERE id=?', bk.id);
    }
    if (g.status === 'waiting') {
      const col = g.white === me.id ? 'jw' : 'jb';
      await run(env, `UPDATE games SET ${col}=1, ver=ver+1 WHERE id=?`, g.id);
      g = await one(env, 'SELECT * FROM games WHERE id=?', g.id);
      if (g.jw && g.jb) { await run(env, "UPDATE games SET status='active', last_ts=?, ver=ver+1 WHERE id=? AND status='waiting'", now(), g.id); g = await one(env, 'SELECT * FROM games WHERE id=?', g.id); }
    }
    return await gameView(env, g, me);
  },
  async state(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false), g = await one(env, 'SELECT * FROM games WHERE id=?', String(b.game || ''));
    if (!g || (g.white !== me.id && g.black !== me.id)) bad('o\'yin topilmadi', 404);
    return await gameView(env, g, me);
  },
  async move(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false);
    let g = await one(env, 'SELECT * FROM games WHERE id=?', String(b.game || ''));
    if (!g || (g.white !== me.id && g.black !== me.id)) bad('o\'yin topilmadi', 404);
    if (g.status !== 'active') bad('o\'yin faol emas');
    const you = g.white === me.id ? 'w' : 'b', moves = g.moves ? g.moves.split(' ') : [];
    if (+b.ply !== moves.length) return await gameView(env, g, me); // takroriy yoki eskirgan so'rov
    const c = new ENGINE.Chess(g.fen);
    if (c.turn !== you) bad('hozir sizning navbatingiz emas');
    const clk = liveClock(g); const mine = you === 'w' ? clk.wt : clk.bt;
    if (mine <= 0) { g = await finishGame(env, g, you === 'w' ? '0-1' : '1-0', 'time'); return await gameView(env, g, me); }
    const m = c.moveSan(String(b.san || ''));
    if (!m) bad('noto\'g\'ri yurish');
    moves.push(m.san || b.san);
    const wt = you === 'w' ? mine + INC_MS : clk.wt, bt = you === 'b' ? mine + INC_MS : clk.bt;
    const r = await run(env, "UPDATE games SET moves=?, fen=?, wt=?, bt=?, last_ts=?, draw=NULL, ver=ver+1 WHERE id=? AND ver=?", moves.join(' '), c.fen(), wt, bt, now(), g.id, g.ver);
    if (!r.meta || !r.meta.changes) { g = await one(env, 'SELECT * FROM games WHERE id=?', g.id); return await gameView(env, g, me); }
    g = await one(env, 'SELECT * FROM games WHERE id=?', g.id);
    if (c.isMate()) g = await finishGame(env, g, you === 'w' ? '1-0' : '0-1', 'mate');
    else if (c.isStalemate()) g = await finishGame(env, g, '1/2-1/2', 'stalemate');
    else if (c.insufficient() || c.hm >= 100) g = await finishGame(env, g, '1/2-1/2', 'draw');
    return await gameView(env, g, me);
  },
  async resign(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false); let g = await one(env, 'SELECT * FROM games WHERE id=?', String(b.game || ''));
    if (!g || (g.white !== me.id && g.black !== me.id)) bad('o\'yin topilmadi', 404);
    if (g.status === 'finished') return await gameView(env, g, me);
    if (g.status === 'waiting') bad('o\'yin hali boshlanmadi');
    g = await finishGame(env, g, g.white === me.id ? '0-1' : '1-0', 'resign');
    return await gameView(env, g, me);
  },
  async draw(env, user, b) {
    const me = await myPlayer(env, user, b.pid, false); let g = await one(env, 'SELECT * FROM games WHERE id=?', String(b.game || ''));
    if (!g || (g.white !== me.id && g.black !== me.id)) bad('o\'yin topilmadi', 404);
    if (g.status !== 'active') bad('o\'yin faol emas');
    const you = g.white === me.id ? 'w' : 'b';
    if (b.action === 'offer') { if (!g.draw) await run(env, 'UPDATE games SET draw=?, ver=ver+1 WHERE id=?', you, g.id); }
    else if (b.action === 'accept') { if (g.draw && g.draw !== you) g = await finishGame(env, g, '1/2-1/2', 'agreed'); }
    else if (b.action === 'decline') { if (g.draw && g.draw !== you) await run(env, 'UPDATE games SET draw=NULL, ver=ver+1 WHERE id=?', g.id); }
    g = await one(env, 'SELECT * FROM games WHERE id=?', g.id);
    return await gameView(env, g, me);
  },
};

async function cancelBooking(env, bk, by, why) {
  await run(env, "UPDATE bookings SET status='cancelled', waiting_for=NULL, updated=? WHERE id=?", now(), bk.id);
  const o = await getP(env, bk.a === by.id ? bk.b : bk.a);
  if (o) await notify(env, o.tg_user, `🚫 ${who(by)} ${fmtTime(bk.time, o.tz)} dagi o'yinni bekor qildi${why ? ' (' + why + ')' : ''}.`);
}

/* ---------------- Bot webhook ---------------- */
async function onUpdate(env, u) {
  if (u.callback_query) {
    const q = u.callback_query, [act, id] = String(q.data || '').split(':');
    let reply = 'Bajarildi';
    try {
      const bk = await one(env, 'SELECT * FROM bookings WHERE id=?', id || '');
      if (!bk) bad('taklif topilmadi');
      const me = await one(env, 'SELECT * FROM players WHERE id=? AND tg_user=?', bk.waiting_for || '', q.from.id);
      if (!me) bad(bk.status === 'pending' ? 'javob sizdan kutilmayapti' : 'bu taklif endi faol emas');
      if (act !== 'ok' && act !== 'no') bad('noma\'lum amal');
      const st = await respond(env, bk, me, act, null);
      reply = st === 'confirmed' ? 'Tasdiqlandi ✅' : 'Rad etildi';
      if (q.message) await tgCall(env, 'editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } });
    } catch (e) { reply = e instanceof HttpErr ? e.message : 'Xatolik yuz berdi'; }
    await tgCall(env, 'answerCallbackQuery', { callback_query_id: q.id, text: reply, show_alert: false });
    return;
  }
  const m = u.message; if (!m || !m.chat || m.chat.type !== 'private') return;
  const txt = String(m.text || '');
  if (txt.startsWith('/start')) {
    await notify(env, m.chat.id, "Assalomu alaykum! ♟ <b>Aqlli Ot</b> — bolalar va kattalar uchun shaxmatni noldan o'rgatadigan bepul ilova.\n\nPastdagi <b>«O'rganish»</b> tugmasini yoki shu tugmani bosing.\n\nOnline o'yinlar uchun taklif va eslatmalarni shu yerga yuboraman.", [[appBtn(env, '♟ Aqlli Otni ochish', '')]]);
  } else {
    await notify(env, m.chat.id, "Men xabarlarga javob bermayman — faqat o'yin takliflari va eslatmalarni yuboraman. Ilovani ochish uchun <b>«O'rganish»</b> tugmasini bosing.", [[appBtn(env, '♟ Aqlli Otni ochish', '')]]);
  }
}

/* ---------------- Rejalashtirilgan ishlar (har 5 daqiqada) ---------------- */
async function cron(env) {
  const t = now();
  // 1) muddati o'tgan takliflar
  for (const bk of await all(env, "SELECT * FROM bookings WHERE status='pending' AND time<?", t)) {
    await run(env, "UPDATE bookings SET status='expired', waiting_for=NULL, updated=? WHERE id=?", t, bk.id);
    const a = await getP(env, bk.a); if (a) await notify(env, a.tg_user, `⌛ ${fmtTime(bk.time, a.tz)} dagi taklifga javob kelmadi. Boshqa vaqt tanlashingiz mumkin.`, [[appBtn(env, '♟ Raqib tanlash', 'o=1')]]);
  }
  // 2) eslatmalar: 60 daqiqa (1), 10 daqiqa (2), boshlanish (4)
  for (const bk of await all(env, "SELECT * FROM bookings WHERE status='confirmed' AND time<?", t + 61 * 60000)) {
    const steps = [[1, 60, "⏰ <b>1 soatdan keyin</b> shaxmat o'yini bor"], [2, 10, "⏰ <b>10 daqiqadan keyin</b> o'yin boshlanadi — o'yinga kirishingiz mumkin"], [4, 0, "♟ <b>O'yin vaqti keldi!</b> Raqib kutyapti"]];
    let rem = bk.reminded;
    for (const [bit, mins, txt] of steps) {
      if (rem & bit || t < bk.time - mins * 60000) continue;
      if (bit === 1 && t > bk.time - 15 * 60000) { rem |= bit; continue; } // kechikkan bo'lsa, 1 soatlik eslatmani o'tkazamiz
      if (bit !== 4 && t > bk.time) { rem |= bit; continue; }
      rem |= bit;
      for (const pid of [bk.a, bk.b]) {
        const p = await getP(env, pid), o = await getP(env, pid === bk.a ? bk.b : bk.a); if (!p || !o) continue;
        await notify(env, p.tg_user, `${txt}\n\n${p.avatar} <b>${H(p.nick)}</b> — ${who(o)}\n📅 ${fmtTime(bk.time, p.tz)}`, bit === 1 ? [] : [[appBtn(env, '♟ O\'yinga kirish', 'g=' + bk.id)]]);
      }
    }
    if (rem !== bk.reminded) await run(env, 'UPDATE bookings SET reminded=? WHERE id=?', rem, bk.id);
  }
  // 3) kelmaganlar: vaqtdan 10 daqiqa o'tdi
  for (const bk of await all(env, "SELECT * FROM bookings WHERE status='confirmed' AND time<?", t - NOSHOW_AFTER)) {
    const g = await one(env, 'SELECT * FROM games WHERE id=?', bk.id);
    if (g && g.status === 'active') continue;
    if (g && g.status === 'waiting' && (g.jw || g.jb)) { await finishGame(env, g, g.jw ? '1-0' : '0-1', 'noshow', false); continue; }
    await run(env, "UPDATE bookings SET status='expired', updated=? WHERE id=?", t, bk.id);
    if (g) await run(env, "UPDATE games SET status='finished', reason='noshow', finished=? WHERE id=?", t, g.id);
    for (const pid of [bk.a, bk.b]) { const p = await getP(env, pid); if (p) await notify(env, p.tg_user, `⌛ ${fmtTime(bk.time, p.tz)} dagi o'yin bo'lmadi — hech kim kirmadi.`, [[appBtn(env, '♟ Yangi o\'yin belgilash', 'o=1')]]); }
  }
  // 4) faol o'yinlarda vaqt tugashi (ikkalasi ham chiqib ketgan bo'lsa)
  for (const g of await all(env, "SELECT * FROM games WHERE status='active'")) {
    const clk = liveClock(g, t);
    if (clk.wt <= 0 || clk.bt <= 0) await finishGame(env, g, clk.wt <= 0 ? '0-1' : '1-0', 'time');
  }
}

/* ---------------- Kirish nuqtasi ---------------- */
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), h = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (url.pathname === '/' || url.pathname === '/health') return J({ ok: true, app: 'aqlli-ot' }, 200, h);
      if (url.pathname === '/tg/' + env.WEBHOOK_SECRET && req.method === 'POST') {
        if (req.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });
        const u = await req.json(); ctx.waitUntil(onUpdate(env, u)); return new Response('ok');
      }
      const m = url.pathname.match(/^\/api\/([a-z]+)$/);
      if (m && req.method === 'POST' && API[m[1]]) {
        const user = await verifyInitData(req.headers.get('X-Init-Data') || '', env.BOT_TOKEN);
        let body = {}; try { body = await req.json(); } catch (e) {}
        return J(await API[m[1]](env, user, body), 200, h);
      }
      return J({ error: 'topilmadi' }, 404, h);
    } catch (e) {
      if (e instanceof HttpErr) return J({ error: e.message }, e.code, h);
      console.error(e && e.stack || e);
      return J({ error: 'server xatosi' }, 500, h);
    }
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(cron(env)); },
};
export { cron as _cron };
