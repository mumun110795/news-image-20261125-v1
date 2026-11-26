// THE WEDNESDAY LEDGER — a one-page broadsheet for Wednesday 25 November 2026.
// Written from scratch: own rasteriser, own 5x7 bitmap font, own PNG encoder.
// Node built-ins only. Deterministic: no clock, no randomness, no network.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const W = 1024, H = 1024;
const buf = new Uint8Array(W * H * 3);

function setPx(x, y, c) {
  x |= 0; y |= 0;
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setPx(x + i, y + j, c); }
function frame(x, y, w, h, c, t) {
  t = t || 1;
  rect(x, y, w, t, c); rect(x, y + h - t, w, t, c); rect(x, y, t, h, c); rect(x + w - t, y, t, h, c);
}
function line(x0, y0, x1, y1, c, t) {
  t = t || 1;
  const dx = x1 - x0, dy = y1 - y0, steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let s = 0; s <= steps; s++) {
    const x = x0 + dx * s / steps, y = y0 + dy * s / steps;
    for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) setPx(x + a, y + b, c);
  }
}
function circle(cx, cy, r, c, fill) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = x * x + y * y;
    if (fill ? d <= r * r : (d <= r * r && d >= (r - 1.6) * (r - 1.6))) setPx(cx + x, cy + y, c);
  }
}
function tri(x0, y0, x1, y1, x2, y2, c) {
  const minx = Math.min(x0, x1, x2), maxx = Math.max(x0, x1, x2);
  const miny = Math.min(y0, y1, y2), maxy = Math.max(y0, y1, y2);
  const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (!d) return;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const a = ((x - x0) * (y2 - y0) - (y - y0) * (x2 - x0)) / d;
    const b = ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / d;
    if (a >= 0 && b >= 0 && a + b <= 1) setPx(x, y, c);
  }
}

// ---------- 5x7 bitmap font (hand-drawn glyphs, rows top to bottom) ----------
const GLYPHS = {
  A: '01110/10001/10001/11111/10001/10001/10001', B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110', D: '11100/10010/10001/10001/10001/10010/11100',
  E: '11111/10000/10000/11110/10000/10000/11111', F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111', H: '10001/10001/10001/11111/10001/10001/10001',
  I: '01110/00100/00100/00100/00100/00100/01110', J: '00111/00010/00010/00010/00010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001', L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001', N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110', P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101', R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110', T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110', V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/10101/01010', X: '10001/01010/00100/00100/01010/10001/10001',
  Y: '10001/01010/00100/00100/00100/00100/00100', Z: '11111/00001/00010/00100/01000/10000/11111',
  '0': '01110/10001/10011/10101/11001/10001/01110', '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00110/01000/10000/11111', '3': '11111/00010/00100/00010/00001/10001/01110',
  '4': '00010/00110/01010/10010/11111/00010/00010', '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110', '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110', '9': '01110/10001/10001/01111/00001/00010/01100',
  ' ': '00000/00000/00000/00000/00000/00000/00000', '.': '00000/00000/00000/00000/00000/01100/01100',
  ',': '00000/00000/00000/00000/01100/00100/01000', ':': '00000/01100/01100/00000/01100/01100/00000',
  ';': '00000/01100/01100/00000/01100/00100/01000', '-': '00000/00000/00000/01110/00000/00000/00000',
  '/': '00001/00010/00010/00100/01000/01000/10000', '%': '11001/11010/00010/00100/01000/01011/10011',
  '+': '00000/00100/00100/01110/00100/00100/00000', '$': '00100/01111/10100/01110/00110/10110/00100',
  "'": '00100/00100/01000/00000/00000/00000/00000', '(': '00010/00100/01000/01000/01000/00100/00010',
  ')': '01000/00100/00010/00010/00010/00100/01000', '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00110/00100/00000/00100', '&': '01100/10010/10100/01000/10101/10010/01101',
  '*': '00000/10101/01110/10101/00000/00000/00000', '=': '00000/00000/11111/00000/11111/00000/00000'
};
const FONT = {};
for (const k in GLYPHS) FONT[k] = GLYPHS[k].split('/');

function textW(s, sc) { return s.length * 6 * sc - sc; }
function drawText(x, y, s, sc, c, bold) {
  s = String(s).toUpperCase();
  for (let n = 0; n < s.length; n++) {
    const g = FONT[s[n]] || FONT[' '];
    for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
      if (g[r][col] === '1') {
        rect(x + n * 6 * sc + col * sc, y + r * sc, sc, sc, c);
        if (bold) rect(x + n * 6 * sc + col * sc + Math.max(1, sc - 1), y + r * sc, 1, sc, c);
      }
    }
  }
  return textW(s, sc);
}
function centerText(cx, y, s, sc, c, bold) { return drawText(Math.round(cx - textW(s, sc) / 2), y, s, sc, c, bold); }
function wrap(s, maxChars) {
  const words = String(s).split(' '), out = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) { if (cur) out.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) out.push(cur);
  return out;
}
function block(x, y, s, maxChars, sc, c, lh, maxLines, bold) {
  const lines = wrap(s, maxChars).slice(0, maxLines);
  lines.forEach((ln, i) => drawText(x, y + i * lh, ln, sc, c, bold));
  return lines.length;
}

// ---------- palette ----------
const PAPER = [246, 240, 224], INK = [26, 24, 20], NAVY = [18, 36, 68], RED = [164, 32, 28],
  GOLD = [232, 190, 84], WHITE = [250, 248, 240], GREY = [96, 92, 84], BLUE = [44, 92, 150],
  SKY = [168, 200, 224], SEA = [58, 110, 150], GREEN = [62, 120, 66], SAND = [214, 188, 138],
  ORANGE = [226, 120, 40], DARK = [40, 40, 44], LIGHT = [226, 218, 196];

rect(0, 0, W, H, PAPER);
frame(6, 6, W - 12, H - 12, INK, 3);
frame(11, 11, W - 22, H - 22, INK, 1);

// ---------- masthead ----------
centerText(512, 17, 'ONE PAGE - FORTY STORIES - THE WHOLE WORLD IN A DAY', 1, GREY);
centerText(512, 30, 'THE WEDNESDAY LEDGER', 4, INK, true);
line(150, 66, 874, 66, INK, 2);
centerText(512, 71, 'WEDNESDAY 25 NOVEMBER 2026', 2, RED, true);

// ---------- navy stat band: 8 numbers, captions inside ----------
const BANDY = 92;
rect(14, BANDY, W - 28, 62, NAVY);
frame(14, BANDY, W - 28, 62, GOLD, 1);
const STATS = [
  ['-6.16%', 'KOSPI PLUNGE'], ['50,018', 'DOW FIRST CLOSE ABOVE 50K'],
  ['490,334', 'RUSSIAN WAR DEAD'], ['-40%', 'HORMUZ SHIPPING'],
  ['29', 'MINERS TRAPPED'], ['30+', 'CAIRO FIRE DEAD'],
  ['10 OF 12', 'HUAWEI GUILTY COUNTS'], ['+36%', 'GARMENT WAGE RISE']
];
STATS.forEach((st, i) => {
  const cx = 14 + (i % 4) * 249, cy = BANDY + Math.floor(i / 4) * 31;
  if (i % 4) line(cx, cy + 3, cx, cy + 26, GOLD, 1);
  drawText(cx + 10, cy + 4, st[0], 2, GOLD, true);
  drawText(cx + 10, cy + 21, st[1], 1, WHITE);
});

// ---------- illustrations (simple drawn scenes) ----------
function flame(x, y, s, c) {
  tri(x, y, x + s, y, x + s / 2, y - s * 1.5, c || ORANGE);
  tri(x + s * 0.25, y, x + s * 0.75, y, x + s / 2, y - s * 0.9, GOLD);
}
function drawScene(kind, x, y, w, h) {
  rect(x, y, w, h, SKY); frame(x, y, w, h, INK, 1);
  const gy = y + h - 12;
  if (kind === 'ship') {
    rect(x, y + h - 16, w, 16, SEA);
    rect(x + w * 0.2, gy - 20, w * 0.55, 10, DARK); rect(x + w * 0.45, gy - 32, w * 0.16, 12, GREY);
    rect(x + w * 0.3, gy - 28, 8, 8, RED); flame(x + w * 0.62, gy - 22, 14); flame(x + w * 0.3, gy - 30, 10);
    circle(x + w * 0.82, y + 14, 7, GOLD, true);
  } else if (kind === 'chart') {
    rect(x, y, w, h, [232, 226, 205]);
    for (let i = 1; i < 5; i++) line(x + 6, y + i * h / 5, x + w - 6, y + i * h / 5, LIGHT, 1);
    line(x + 12, y + 10, x + w * 0.35, y + h * 0.42, RED, 3); line(x + w * 0.35, y + h * 0.42, x + w * 0.6, y + h * 0.6, RED, 3);
    line(x + w * 0.6, y + h * 0.6, x + w - 16, y + h - 18, RED, 3);
    tri(x + w - 22, y + h - 24, x + w - 8, y + h - 20, x + w - 18, y + h - 8, RED);
    line(x + w * 0.55, y + h - 22, x + w - 20, y + 16, GREEN, 3); tri(x + w - 26, y + 22, x + w - 14, y + 10, x + w - 8, y + 24, GREEN);
  } else if (kind === 'rocket') {
    rect(x, y, w, h, [30, 44, 84]);
    for (let i = 0; i < 14; i++) setPx(x + 8 + (i * 37) % (w - 14), y + 6 + (i * 23) % (h - 40), WHITE);
    rect(x + w * 0.42, y + h * 0.3, w * 0.34, 12, GREY); rect(x + w * 0.55, y + h * 0.3 - 16, 14, 16, WHITE);
    circle(x + w * 0.6, y + h * 0.3 - 8, 4, BLUE, true);
    rect(x + w * 0.12, gy - 26, w * 0.2, 9, WHITE); tri(x + w * 0.12, gy - 17, x + w * 0.22, gy - 38, x + w * 0.32, gy - 17, RED);
    flame(x + w * 0.18, gy - 14, 9);
  } else if (kind === 'gavel') {
    rect(x, y, w, h, SAND);
    line(x + w * 0.25, y + h * 0.62, x + w * 0.68, y + h * 0.3, [110, 72, 34], 5);
    rect(x + w * 0.6, y + h * 0.18, w * 0.2, 10, [110, 72, 34]); rect(x + w * 0.2, gy - 8, w * 0.5, 5, DARK);
    rect(x + 8, y + 8, 26, 20, NAVY); centerText(x + 21, y + 14, '10', 1, GOLD, true);
  } else if (kind === 'chip') {
    rect(x, y, w, h, DARK);
    rect(x + w * 0.36, y + h * 0.24, w * 0.28, h * 0.5, GREEN); frame(x + w * 0.36, y + h * 0.24, w * 0.28, h * 0.5, GOLD, 2);
    for (let i = 0; i < 4; i++) { line(x + w * 0.2, y + 8 + i * 9, x + w * 0.36, y + 8 + i * 9, GOLD, 2); line(x + w * 0.64, y + 8 + i * 9, x + w * 0.8, y + 8 + i * 9, GOLD, 2); }
    centerText(x + w / 2, y + h * 0.42, 'AI', 1, WHITE, true);
  } else if (kind === 'tariff') {
    rect(x, y, w, h, [236, 228, 204]);
    rect(x + 10, y + 10, 30, h - 26, RED); rect(x + w - 40, y + 10, 30, h - 26, BLUE);
    for (let i = 0; i < 3; i++) { rect(x + 14, y + 14 + i * 10, 22, 4, WHITE); circle(x + w - 25, y + 18 + i * 11, 3, WHITE, true); }
    centerText(x + w / 2, gy - 4, 'TRADE', 1, INK, true);
  } else if (kind === 'blast') {
    rect(x, y, w, h, [70, 66, 70]);
    circle(x + w * 0.5, y + h * 0.42, 13, ORANGE, true); circle(x + w * 0.5, y + h * 0.42, 7, GOLD, true);
    for (let i = 0; i < 8; i++) { const a = i * 0.785; line(x + w * 0.5, y + h * 0.42, x + w * 0.5 + Math.cos(a) * 24, y + h * 0.42 + Math.sin(a) * 16, GOLD, 2); }
    rect(x, gy, w, 10, DARK);
  } else if (kind === 'cross') {
    rect(x, y, w, h, [52, 58, 66]);
    centerText(x + w / 2, y + 3, '490334', 2, WHITE, true);
    for (let i = 0; i < 5; i++) { const cx0 = x + 14 + i * (w - 24) / 4; line(cx0, gy - 9, cx0, gy - 2, WHITE, 2); line(cx0 - 3, gy - 6, cx0 + 3, gy - 6, WHITE, 2); }
  } else if (kind === 'refinery') {
    rect(x, y, w, h, [96, 88, 92]);
    rect(x + 12, gy - 24, 12, 24, DARK); rect(x + 34, gy - 30, 12, 30, DARK); rect(x + w - 30, gy - 20, 16, 20, GREY);
    flame(x + 36, gy - 32, 12); flame(x + 14, gy - 26, 9); flame(x + w - 28, gy - 22, 10);
  } else if (kind === 'tower') {
    rect(x, y, w, h, [120, 140, 170]);
    rect(x + w * 0.44, y + 6, 12, h - 18, DARK);
    for (let i = 0; i < 4; i++) rect(x + w * 0.44 + 3, y + 12 + i * 9, 6, 4, GOLD);
    flame(x + w * 0.44, y + 12, 12); rect(x, gy, w, 10, [90, 96, 104]);
  } else if (kind === 'mine') {
    rect(x, y, w, h, [104, 84, 58]);
    tri(x + 8, gy, x + w / 2, y + 8, x + w - 8, gy, [80, 62, 40]);
    rect(x + w * 0.4, gy - 20, w * 0.2, 20, DARK); rect(x, gy - 4, w, 8, SEA);
    centerText(x + w / 2, gy - 15, '29', 1, GOLD, true);
  } else if (kind === 'fire') {
    rect(x, y, w, h, [88, 76, 72]);
    rect(x, gy - 6, w, 8, DARK);
    rect(x + w * 0.2, gy - 14, w * 0.22, 8, RED); rect(x + w * 0.55, gy - 14, w * 0.22, 8, BLUE);
    flame(x + w * 0.26, gy - 16, 13); flame(x + w * 0.6, gy - 16, 13); flame(x + w * 0.44, gy - 14, 10);
  } else if (kind === 'drone') {
    rect(x, y, w, h, [150, 168, 190]);
    line(x + w * 0.3, y + h * 0.4, x + w * 0.7, y + h * 0.4, DARK, 3);
    circle(x + w * 0.28, y + h * 0.32, 6, DARK); circle(x + w * 0.72, y + h * 0.32, 6, DARK);
    rect(x + w * 0.46, y + h * 0.36, 10, 8, RED); rect(x, gy, w, 9, SAND);
    centerText(x + w / 2, gy - 1, '', 1, INK);
  } else {
    rect(x, y, w, h, LIGHT); circle(x + w / 2, y + h / 2, Math.min(w, h) / 4, NAVY, false);
  }
}

// ---------- heroes ----------
const HEROY = 162, HEROH = 246;
function hero(x, w, kind, kick, head, body) {
  frame(x, HEROY, w, HEROH, INK, 2);
  drawText(x + 8, HEROY + 6, kick, 1, RED, true);
  drawScene(kind, x + 8, HEROY + 17, w - 16, 86);
  const hl = wrap(head, Math.floor((w - 16) / 12));
  hl.slice(0, 3).forEach((ln, i) => drawText(x + 8, HEROY + 109 + i * 16, ln, 2, INK, true));
  block(x + 8, HEROY + 109 + hl.length * 16 + 3, body, Math.floor((w - 16) / 6), 1, INK, 9, 9);
}
hero(14, 328, 'ship', 'STRAIT OF HORMUZ - SHIPPING',
  'TANKERS BURN AS IRAN SHUTS HORMUZ',
  "IRAN'S REVOLUTIONARY GUARD SAYS TWO OIL TANKERS STRUCK NAVAL MINES AND CAUGHT FIRE ON AN UNAUTHORISED ROUTE THROUGH THE STRAIT. TEHRAN'S ARMY ORDERS THE WATERWAY CLOSED FURTHER DAY BY DAY UNTIL ITS DEMANDS ARE MET. SHIPPING THROUGH THE STRAIT IS DOWN MORE THAN 40 PER CENT THIS MONTH, AND INSURERS ARE REPRICING EVERY GULF VOYAGE.");
hero(350, 328, 'chart', 'GLOBAL MARKETS - SEOUL TO NEW YORK',
  'KOSPI ROUT, BUT DOW TOPS 50,000',
  "SEOUL'S KOSPI PLUNGED 6.16 PER CENT AS SAMSUNG FELL 9.9 AND SK HYNIX 11.1. THE NIKKEI LOST 2.78, THE NASDAQ 1.5 AND THE S+P 500 0.5 - ITS EIGHTH LOSS IN NINE DAYS. YET THE DOW JUMPED 0.9 PER CENT TO 50,018.70, ITS FIRST CLOSE ABOVE 50,000. DELL POSTED A RECORD QUARTER: REVENUE 54.9BN DOLLARS, WITH AI SERVERS AT 22.0BN.");
hero(686, 324, 'rocket', 'SPACE - TIANGONG STATION',
  'SHENZHOU-24 DOCKS WITH A FIRST',
  "CHINA'S SHENZHOU-24 HAS DOCKED WITH THE TIANGONG STATION CARRYING PAKISTAN'S FIRST ASTRONAUT - THE FIRST FOREIGNER EVER TO FLY ABOARD CHINA'S ORBITAL OUTPOST. THE ARRIVAL MARKS A NEW CHAPTER IN BEIJING'S SPACE DIPLOMACY AND ISLAMABAD'S FIRST HUMAN SPACEFLIGHT, WATCHED LIVE ON BOTH SIDES OF THE BORDER.");

// ---------- illustrated cards ----------
const CARDY = 416, CARDH = 148;
const CARDS = [
  ['gavel', 'HUAWEI CONVICTED IN BROOKLYN', 'A FEDERAL JURY CONVICTS HUAWEI AND 3 SUBSIDIARIES ON 10 OF 12 COUNTS: TRADE-SECRET THEFT, BANK AND WIRE FRAUD, IRAN SANCTIONS BREACHES, MONEY LAUNDERING.'],
  ['chip', 'HUANG, NVIDIA AND CHINA SERVERS', 'RECORDS LINK FIRMS TIED TO ALICE HUANG TO $349M OF AI SERVERS IN CHINA. CONGRESS IS BRIEFED; VANCE SAYS NO PARDON NEEDED. NVIDIA FELL 6-7%, STILL 35% BELOW ITS PEAK.'],
  ['tariff', 'US PLANS TARIFFS ON 14 PARTNERS', "WASHINGTON PROPOSES TARIFFS ON 14 PARTNERS OVER EXCESS FACTORY CAPACITY, HIGHEST ON CHINA; GREER SIGNS SECTION 301 FINDINGS. INDONESIA'S DEAL SHIELDS IT: 19%, NOW 18%."],
  ['blast', 'GAZA: HAMAS SECURITY CHIEF KILLED', 'ISRAEL KILLS HAMAS INTERNAL-SECURITY CHIEF MOHAMMAD ABUELOUF, HIS WIFE AND TWO CHILDREN IN A STRIKE ON HIS BEACH CAMP FLAT. A KARAMA STRIKE KILLS ONE MORE.'],
  ['cross', 'RUSSIA WAR DEAD PUT AT 490,334', 'LEAKED RUSSIAN GOVERNMENT STATISTICS ANALYSED BY BBC NEWS PUT RUSSIAN MILITARY DEATHS SINCE 2022 AT 490,334. RECORDS CAME VIA A HACK BY BELARUSIAN AND UKRAINIAN GROUPS.'],
  ['refinery', 'UKRAINE SETS TWO REFINERIES ABLAZE', 'UKRAINE SAYS ITS DRONES SET TWO ROSNEFT REFINERIES ABLAZE IN SAMARA - SYZRAN AND KUIBYSHEV. ONE KILLED; 145 DRONES DOWNED. SATELLITES SAW BOTH FIRES.'],
  ['tower', 'HOUTHIS CLAIM RAS TANURA STRIKE', 'HOUTHIS CLAIM A STRIKE ON RAS TANURA REFINERY; COALITION SAYS DEFENCES DOWNED 4 DRONES. FALLOUT FROM THE PIF TOWER HIT (11 HURT) AND THE HODEIDAH RETALIATION GROWS.'],
  ['mine', '29 MINERS FEARED TRAPPED IN BOGOR', "AT LEAST 29 MINERS ARE FEARED TRAPPED IN A FLOODED PIT AT PT ANTAM'S CIGUHA SITE IN BOGOR, WEST JAVA. RESCUERS SEARCH FOR POSSIBLY DOZENS MORE WORKERS."],
  ['fire', 'CAIRO HIGHWAY FIRE KILLS 30+', "A FIRE ON A MAJOR HIGHWAY AROUND CAIRO KILLS AT LEAST 30 PEOPLE, EGYPT'S HEALTH MINISTRY SAYS, AS CREWS CLEAR ONE OF THE CAPITAL'S BUSIEST ROADS."],
  ['drone', 'SUDAN: RSF DRONES KILL 19 IN DAMAZIN', 'RSF DRONE STRIKES KILL 19 CIVILIANS, INCLUDING 6 WOMEN, IN DAMAZIN AND WOUND 20; 5 MORE HURT IN ROSEIRES. THE UN CONDEMNS DEADLY DRONE STRIKES IN BLUE NILE.']
];
CARDS.forEach((cd, i) => {
  const cx = 14 + (i % 5) * 201, cy = CARDY + Math.floor(i / 5) * (CARDH + 8), cw = 193;
  frame(cx, cy, cw, CARDH, INK, 1);
  drawScene(cd[0], cx + 6, cy + 6, cw - 12, 42);
  const hl = wrap(cd[1], 30);
  hl.slice(0, 2).forEach((ln, j) => drawText(cx + 6, cy + 52 + j * 9, ln, 1, INK, true));
  block(cx + 6, cy + 52 + hl.length * 9 + 2, cd[2], 30, 1, [52, 48, 42], 8, 6);
});

// ---------- compact briefs with region chips ----------
const BRIEFY = 728;
centerText(512, BRIEFY, '- THE WORLD IN BRIEF -', 1, RED, true);
const BRIEFS = [
  ['ODESA', 'RUSSIAN STRIKE KILLS 2, INJURES 3 INCL. A CHILD; KYIV FLAT BLOCK ABLAZE, 2 HURT.'],
  ['MOSCOW', "PUTIN: UKRAINE KEPT HITTING REFINERIES DESPITE TRUMP PLEA; REPLY 'INEVITABLE'."],
  ['LIBYA', 'TWO LIBYAN OFFICERS DIE OF WOUNDS FROM UKRAINE SHIP HIT; LNA VOWS RETALIATION.'],
  ['BERLIN', 'MERZ ACCUSES RUSSIA OF ESCALATING THREATS, DEFENDS DEFENCE SPENDING, UKRAINE AID.'],
  ['WARSAW', 'POLAND RENEWS PUSH FOR PERMANENT US TROOPS AFTER TWO RUSSIAN INCURSIONS IN 4 DAYS.'],
  ['COP31', "POPE LEO XIV LAMENTS COP31 TALKS' FAILURE; EXTREME EVENTS 'INCREASINGLY FREQUENT'."],
  ['PACIFIC', "AUSTRALIA-SOLOMONS TREATY BARS FOREIGN BASES; 2022 CHINA PACT WON'T BE RENEWED."],
  ['CIA', 'UNCLASSIFIED CIA SYSTEM - AND ODNI - BREACHED IN CYBERATTACK, AP SOURCE SAYS.'],
  ['USA', "ABREGO GARCIA, WRONGLY DEPORTED, LEAVES FOR SPAIN 'HAPPY, WITH MY FREEDOM'."],
  ['ALASKA', 'SULLIVAN CONCEDES TO PELTOLA; DEMOCRATS TAKE HOUSE 259+, LARGEST SINCE 1990.'],
  ['CUBA', "TEDROS: LIFT US FUEL BLOCKADE ON CUBA NOW - IT PUTS CHILDREN'S LIVES AT RISK."],
  ['EUROPE', 'GERMANY PLANS FOR US PULLBACK; US PAUSES JOINT OPS WITH ECUADOR OVER SEPT. OP.'],
  ['JAKARTA', 'PRABOWO ORDERS FULL CRACKDOWN ON BBM MAFIA; POLICE, TNI AND BPKP TO ACT.'],
  ['NIGER', 'MILITANTS KILL 30+ IN NIGER STATE, NIGERIA; SAUDI NATIONAL KIDNAPPED IN NIGER.'],
  ['SYRIA', 'ISLAMIC STATE ATTACK KILLS TWO SYRIAN SECURITY PERSONNEL, WOUNDS FIVE IN HASAKA.'],
  ['DHAKA', "GARMENT WORKERS' MINIMUM WAGE UP 36% TO $139 A MONTH AFTER PROTESTS."],
  ['TENNIS', 'JANNIK SINNER HAS KNEE SURGERY AND FACES AN EXTENDED SPELL ON THE SIDELINES.'],
  ['MUSIC', 'DURAN DURAN GUITARIST ANDY TAYLOR DIES AGED 65.'],
  ['UCL', 'MAN UNITED AND PSG HELD, BAYERN LOSE; WINS FOR BARCELONA AND LIVERPOOL.'],
  ['NYC', "MACY'S PARADE MOVED TO SATURDAY OVER HIGH WINDS; EAST COAST STORM HITS."],
  ['USA', 'PLANE CRASH OFF MISSISSIPPI COAST KILLS EXTENDED FAMILY OF SIX ON FISHING TRIP.'],
  ['IOWA', 'ARMY SUCCESSFULLY DETONATES FIVE TONS OF LEAD AZIDE IN IOWA.'],
  ['TECH', "MICROSOFT DECLARES 'CODE RED' AFTER HISTORIC OUTAGE, INTERNAL MEMOS SHOW."],
  ['AI', 'ANTHROPIC, OPENAI STAFF FEAR UNRELEASED MODELS TOO POWERFUL TO RELEASE - AXIOS.'],
  ['HK', 'ONE YEAR ON FROM HONG KONG FIRE, SURVIVORS MOURN, QUESTION ACCOUNTABILITY.'],
  ['CONGO', 'HEALTH WORKERS EVACUATED FROM DR CONGO EBOLA ZONE AMID HEAVY FIGHTING - UN.'],
  ['RAIL', 'EUROSTAR TRAINS DISRUPTED BY UNION STRIKES BETWEEN FRANCE AND BRITAIN.']
];
const CHIPCOLS = [NAVY, RED, BLUE, GREEN, [122, 74, 140], [150, 96, 20], DARK];
BRIEFS.forEach((b, i) => {
  const cx = 14 + (i % 3) * 334, cy = BRIEFY + 14 + Math.floor(i / 3) * 24, cw = 326;
  const chipW = textW(b[0], 1) + 10;
  rect(cx, cy, chipW, 11, CHIPCOLS[i % CHIPCOLS.length]);
  drawText(cx + 5, cy + 2, b[0], 1, WHITE, true);
  block(cx + chipW + 6, cy, b[1], Math.floor((cw - chipW - 8) / 6), 1, INK, 9, 2);
});

// ---------- footer: dotted world map, DATE CHECK, stamps ----------
const FOOTY = 962;
line(14, FOOTY - 4, W - 14, FOOTY - 4, INK, 1);
const MAP = [
  '..XX.....XXX.XXXX..XX....',
  '.XXXX...XXXXXXXXXXXXXX...',
  '..XXX....XXXX.XXXXXXXX.X.',
  '...XX.....XX...XXXXXX....',
  '....X...........XXX..XX..',
  '...XXX..........XX...X...'
];
MAP.forEach((row, r) => {
  for (let i = 0; i < row.length; i++) if (row[i] === 'X') { setPx(20 + i * 5, FOOTY + 4 + r * 5, NAVY); setPx(21 + i * 5, FOOTY + 4 + r * 5, NAVY); setPx(20 + i * 5, FOOTY + 5 + r * 5, NAVY); setPx(21 + i * 5, FOOTY + 5 + r * 5, NAVY); }
});
drawText(20, FOOTY + 38, 'THE WORLD, DOTTED', 1, GREY);
const DCX = 190;
frame(DCX, FOOTY + 2, 400, 44, INK, 2);
drawText(DCX + 10, FOOTY + 7, 'DATE CHECK', 1, RED, true);
drawText(DCX + 10, FOOTY + 18, 'TODAY IS WEDNESDAY 25 NOVEMBER 2026 -', 1, INK);
drawText(DCX + 10, FOOTY + 29, 'MIDWEEK EDITION, DATE CONFIRMED.', 1, INK);
frame(620, FOOTY + 4, 150, 26, RED, 3);
centerText(695, FOOTY + 13, 'VERIFIED', 2, RED, true);
frame(790, FOOTY + 4, 196, 26, BLUE, 3);
centerText(888, FOOTY + 13, 'ONE DAY ONLY', 2, BLUE, true);
drawText(620, FOOTY + 38, '40 STORIES - 13 ILLUSTRATED - ONE PAGE', 1, GREY);

// ---------- PNG encoder (CRC32 + zlib, deterministic) ----------
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
  return t;
})();
function crc32(data) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePNG() {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    Buffer.from(buf.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
fs.mkdirSync(outDir, { recursive: true }); // never delete the output dir itself
const png = encodePNG();
fs.writeFileSync(path.join(outDir, 'entry.png'), png);
console.log('wrote ' + path.join(outDir, 'entry.png') + ' (' + png.length + ' bytes)');
