'use strict';
/**
 * pages.js - the engine gauges on the centre display (the kit's 1600 x 520 page: a record.js Recorder or a canvas.js
 * Canvas; the same calls). Five round sport dials in a row: the biggest in the middle, smaller ones beside it, the
 * smallest at the edges (config.layout says which gauge goes where); under them a row of tiles (config.tiles): engine
 * readiness (the oil's warm-up to full power), the turbo cool-down, power, the HV battery's temperature and charge (rpm
 * can go in instead), each with a flat scale.
 * Dial rings in BMW M's colours (M light blue -> M red along the scale), a red rim over the hot zone, a white marker.
 * Pure drawing: no I/O, Node 8.
 *
 *   TABS                 the page tabs (the kit's tab bar: G.frame)
 *   draw(i, cv, t, m)    m = { gauges: { <kind>: { v, src, peak } } (also power, rpm, soc, hvtemp for the tiles), cool: cooldown state, cfg, parked,
 *                              sweep: null or 0..1 (the needle check when the app opens: every dial's needle runs up
 *                              and back, the values wait), font: the number font (default 'dial') }
 */
const G = require('./kit/gauges');
const V = require('./vitals');

const TABS = ['Silnik'];
const W = 1600;
const C = { bg: '#000000', card: '#111113', text: '#f2f2f2', sub: '#9b9b9f', faint: '#5f5f63', track: '#242427',
    warn: '#e0a14b', crit: '#e7222e' };
// BMW M's colours along a scale: M light blue, M blue (lifted to read on black), into M red
const M_RAMP = ['#81c4ff', '#3f7fc8', '#2c5fa8', '#b03a5a', '#e7222e'];
const M_LIGHT = M_RAMP[0];
const LEVEL = { cold: M_LIGHT, ok: C.sub, high: C.crit, hot: C.warn, crit: C.crit, none: C.faint };
// each gauge: its name under the dial and its unit
const KINDS = {
    oil: { name: 'Olej', unit: '°C' }, coolant: { name: 'Płyn chł.', unit: '°C' }, boost: { name: 'Doładowanie', unit: 'bar' },
    torque: { name: 'Moment', unit: 'Nm' }, iat: { name: 'Dolot', unit: '°C' }, gearbox: { name: 'Skrzynia', unit: '°C' }, hpfp: { name: 'Wtrysk', unit: 'bar' }, timing: { name: 'Zapłon', unit: '°' },
};
// the five places: centre x, radius (biggest in the middle); all rings centred at DIAL_Y
const SLOTS = [{ x: 128, r: 74 }, { x: 452, r: 104 }, { x: 800, r: 138 }, { x: 1148, r: 104 }, { x: 1472, r: 74 }];
const DIAL_Y = 206;

const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const alpha = (hex, a) => hex + ('0' + Math.round(clamp(a, 0, 1) * 255).toString(16)).slice(-2);
function hexMix(a, b, k) {
    const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), A = p(a), B = p(b);
    return '#' + A.map((v, i) => ('0' + Math.round(v + (B[i] - v) * k).toString(16)).slice(-2)).join('');
}
function mAt(f) {
    const x = clamp(f, 0, 1) * (M_RAMP.length - 1), i = Math.min(M_RAMP.length - 2, Math.floor(x));
    return hexMix(M_RAMP[i], M_RAMP[i + 1], x - i);
}
/** n decimals with a Polish comma */
const dec = (x, n) => x.toFixed(n === undefined ? 1 : n).replace('.', ',');
const text = (cv, s, x, y, size, c, align, font, spacing) => cv.text(String(s), x, y, size, c, { align: align || 'left', font: font || 'label', spacing });
const caps = (cv, s, x, y, size, c, align) => text(cv, String(s).toUpperCase(), x, y, size, c || C.sub, align, 'bold', 1.5);

/**
 * The M stripes: three equal parallelograms, light blue, dark blue, red, leaning right and touching (the colours of
 * BMW M, drawn here, no artwork copied). x, y: the top left; h: the height. Returns the width.
 */
function stripe(cv, x, y, h) {
    const w = Math.round(h * 0.42), lean = Math.round(h * 0.36);
    ['#81c4ff', '#16588e', '#e7222e'].forEach((c, i) => {
        const x0 = x + i * w;
        cv.quad([[x0 + lean, y], [x0 + lean + w, y], [x0 + w, y + h], [x0, y + h]], c);
    });
    return 3 * w + lean;
}

/** A small segmented bar (the cool-down's heat): each segment in the M colour of its place. */
function segs(cv, x, y, w, h, n, f, gap) {
    const g = gap === undefined ? 5 : gap, sw = (w - g * (n - 1)) / n, sl = Math.min(8, h * 0.6), lit = clamp(f, 0, 1) * n;
    for (let i = 0; i < n; i++) {
        const x0 = x + i * (sw + g), k = clamp(lit - i, 0, 1), col = mAt(n > 1 ? i / (n - 1) : 0);
        const q = [[x0 + sl, y], [x0 + sw, y], [x0 + sw - sl, y + h], [x0, y + h]];
        cv.quad(q, C.track);
        if (k > 0) cv.quad(q, k >= 1 ? col : alpha(col, 0.25 + 0.75 * k));
    }
}

const A0 = -135, A1 = 135;
/** the ticks [value, label] and zones of a gauge's scale */
function scaleOf(kind, g) {
    if (kind === 'boost') return { red: g.high, ticks: [[g.bar[0], dec(g.bar[0])], [0, '0'], [g.high, dec(g.high)], [g.bar[1], dec(g.bar[1])]] };
    if (kind === 'timing') return { cold: g.low, ticks: [[g.bar[0], String(g.bar[0])], [0, '0'], [20, '20'], [g.bar[1], String(g.bar[1])]] };
    if (kind === 'hpfp') return { red: g.high, ticks: [[0, '0'], [g.bar[1] / 2, String(g.bar[1] / 2)], [g.bar[1], String(g.bar[1])]] };
    if (kind === 'torque') return { red: g.high, ticks: [[0, '0'], [g.bar[1] / 2, String(g.bar[1] / 2)], [g.bar[1], String(g.bar[1])]] };
    return { red: g.hot, cold: g.cold, ticks: [[g.bar[0], String(g.bar[0])], [g.hot, String(g.hot)], [g.bar[1], String(g.bar[1])]] };
}
function valueText(kind, v) {
    if (!isNum(v)) return '--';
    if (kind === 'boost') return (v < -0.05 ? '-' : '') + dec(Math.abs(v));
    if (kind === 'timing') return (v < -0.25 ? '-' : '') + dec(Math.abs(v));
    return String(Math.round(v));
}

/**
 * One round sport dial at (cx, cy), radius r: the scale as a ring of segments in M colours (lit up to the value), a
 * red rim over the hot zone (blue over the cold one), the limits' numbers outside, a white marker at the value, the
 * value big in the middle with its unit, and under the ring the gauge's name and what the value means.
 * sweep (0..1, the needle check) sets the needle instead of the value, and the value waits.
 */
function dial(cv, cx, cy, r, kind, e, cfg, sweep, font) {
    const g = cfg.gauges[kind], k = KINDS[kind] || { name: kind, unit: '' }, sc = scaleOf(kind, g);
    const v = sweep === null && e && isNum(e.v) ? e.v : null, st = V.gauge(kind, v, cfg);
    const fOf = (x) => clamp((x - g.bar[0]) / (g.bar[1] - g.bar[0]), 0, 1), at = (x) => A0 + (A1 - A0) * fOf(x);
    const f = sweep !== null ? sweep : v === null ? null : fOf(v);
    const n = Math.round(r / 4.2), step = (A1 - A0) / n, ring = Math.round(r * 0.19), gapDeg = 1.2 * 104 / r;
    for (let i = 0; i < n; i++) {
        const a = A0 + i * step, lit = f !== null && (i + 0.5) / n <= f;
        cv.arc(cx, cy, r - ring, r, a + gapDeg, a + step - gapDeg, lit ? mAt(i / (n - 1)) : C.track);
    }
    const rim0 = r + Math.max(4, r * 0.05), rim1 = rim0 + Math.max(3, r * 0.035);
    if (sc.red !== undefined) cv.arc(cx, cy, rim0, rim1, at(sc.red), A1, C.crit);
    if (sc.cold !== undefined) cv.arc(cx, cy, rim0, rim1, A0, at(sc.cold), alpha(M_LIGHT, 0.7));
    const ts = Math.max(15, Math.round(r * 0.15));
    sc.ticks.forEach((tk) => {
        const a = at(tk[0]) * Math.PI / 180, tr = rim1 + ts * 0.95;
        text(cv, tk[1], cx + Math.sin(a) * tr, cy - Math.cos(a) * tr + ts * 0.36, ts, C.faint, 'center', 'label');
    });
    if (f !== null) {
        const a = (A0 + (A1 - A0) * f) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a), o = r * 0.28;
        cv.line(cx + s * (r - o), cy - c * (r - o), cx + s * (rim1 + 2), cy - c * (rim1 + 2), Math.max(3, r * 0.045), '#ffffff');
    }
    // the value in the middle (nothing during the needle check), the unit under it
    const val = sweep !== null ? '' : valueText(kind, v), vs = Math.round(r * (val.length >= 4 ? 0.46 : 0.56));
    const col = v === null ? C.faint : st.level === 'crit' || st.level === 'high' ? LEVEL[st.level] : st.level === 'hot' ? C.warn : C.text;
    if (val) text(cv, val, cx, cy + vs * 0.36, vs, col, 'center', font);
    text(cv, k.unit, cx, cy + r * 0.47, Math.max(15, Math.round(r * 0.17)), C.sub, 'center', 'label');
    // under the ring: the name, then what the value means (or the drive's peak while it is fine), the source
    const ns = Math.max(15, Math.round(r * 0.135)), ny = cy + r * 0.86 + ns * 0.4;
    caps(cv, k.name, cx, ny, ns, C.text, 'center');
    if (sweep !== null) return;
    const note = v === null ? 'brak danych' : st.level !== 'ok' ? st.text : e && isNum(e.peak) ? 'maks. ' + valueText(kind, e.peak) + ' ' + k.unit : st.text;
    text(cv, note + (e && (e.src === 'dme' || e.src === 'egs') ? '  ·  ' + e.src.toUpperCase() : ''), cx, ny + ns + 10, ns, st.level === 'ok' || v === null ? C.faint : LEVEL[st.level], 'center', 'label');
}

/** What the cool-down says, in words. */
function coolWords(s) {
    if (!s || s.why === 'nodata') return { head: 'Turbo: brak danych o obciążeniu', sub: 'potrzebne doładowanie albo moment obrotowy silnika', c: C.faint };
    if (s.why === 'off') return { head: 'Silnik spalinowy zgaszony', sub: 'turbo jeszcze ciepłe (ok. ' + s.sec + ' s), pompa elektryczna dochładza', c: C.sub };
    if (s.sec > 0) {
        return { head: 'Poczekaj ' + s.sec + ' s przed wyłączeniem', c: C.warn,
            sub: s.why === 'hot' ? 'olej albo płyn gorący: niech silnik popracuje na wolnych obrotach' : 'po mocnej jeździe: wolne obroty albo spokojna jazda chłodzą turbo' };
    }
    return { head: 'Możesz wyłączyć silnik', sub: 'turbo nie potrzebuje dochładzania', c: C.text };
}

/** A straight scale of segments, as a dial's ring laid flat: lit up to f in the M colour of each place. */
function hbar(cv, x, y, w, h, n, f, colour) {
    const g = 4, sw = (w - g * (n - 1)) / n, lit = clamp(f, 0, 1) * n;
    for (let i = 0; i < n; i++) {
        const x0 = x + i * (sw + g), k = clamp(lit - i, 0, 1), col = colour || mAt(n > 1 ? i / (n - 1) : 0);
        cv.fillRect(x0, y, sw, h, C.track);
        if (k > 0) cv.fillRect(x0, y, sw, h, k >= 1 ? col : alpha(col, 0.25 + 0.75 * k));
    }
}

/** A tile of the bottom row: near-black with a hairline edge, the name in capitals, a detail on the right of it. */
function tile(cv, x, y, w, h, name, detail, mark) {
    cv.roundRect(x, y, w, h, 14, '#0c0c0e');
    cv.strokeRoundRect(x, y, w, h, 14, 1, '#1e1e21');
    let nx = x + 18;
    if (mark) nx += stripe(cv, x + 18, y + 15, 14) + 10;
    caps(cv, name, nx, y + 28, 14, C.sub);
    if (detail) text(cv, detail, x + w - 18, y + 28, 15, C.faint, 'right', 'label');
}
/** A number in the dials' figures with its unit after it, at baseline b; returns the right end. */
function figure(cv, s, unit, x, b, size, col, font) {
    text(cv, s, x, b, size, col, 'left', font);
    const nw = cv.textWidth(s, size, { font });
    if (unit) text(cv, unit, x + nw + 6, b, Math.round(size * 0.42), col === C.text ? C.sub : col, 'left', 'bold');
    return x + nw + 6 + (unit ? cv.textWidth(unit, Math.round(size * 0.42), { font: 'bold' }) : 0);
}

const TILE = { y: 392, h: 116, gap: 12 };
const TILE_V = 80;           // the value's baseline in a tile
/** The bottom row of tiles (config.tiles: [kind, width units]); each tile: name, value, a flat segment scale. */
function tiles(cv, m, font) {
    const list = m.cfg.tiles || [], units = list.reduce((a, t) => a + t[1], 0), x0 = 24, room = W - 48 - TILE.gap * (list.length - 1);
    let x = x0;
    list.forEach((t) => {
        const w = room * t[1] / units, fn = TILES[t[0]];
        if (fn) fn(cv, x, TILE.y, w, TILE.h, m, font);
        x += w + TILE.gap;
    });
}
const bar = (cv, x, y, w, h, f, colour) => hbar(cv, x + 18, y + h - 22, w - 36, 7, Math.max(8, Math.round((w - 36) / 18)), f, colour);

const TILES = {
    /** the oil's warm-up to full power */
    ready(cv, x, y, w, h, m, font) {
        const gs = m.gauges || {}, oil = gs.oil && gs.oil.v, rd = V.readiness(isNum(oil) ? oil : null, m.cfg), full = m.cfg.gauges.oil.cold;
        tile(cv, x, y, w, h, 'Gotowość', rd && rd.ready ? 'pełna moc' : 'do ' + full + ' °C');
        if (!rd) figure(cv, '--', '', x + 18, y + TILE_V, 44, C.faint, font);
        else if (!rd.ready) figure(cv, '-' + rd.left, '°C', x + 18, y + TILE_V, 44, M_LIGHT, font);
        else text(cv, 'Gotowy', x + 18, y + TILE_V - 4, 30, C.text, 'left', 'bold');
        bar(cv, x, y, w, h, rd ? rd.f : 0);
    },
    /** the turbo cool-down: the seconds big while it waits */
    cool(cv, x, y, w, h, m, font) {
        const s = m.cool, wd = coolWords(s), wait = s && s.sec > 0 && s.why !== 'off';
        tile(cv, x, y, w, h, 'Dochładzanie turbo', s && isNum(s.load) ? 'obciążenie ' + Math.round(s.load * 100) + ' %' : '', true);
        if (wait) {
            const r = figure(cv, String(s.sec), 's', x + 18, y + TILE_V, 44, C.warn, font);
            text(cv, s.why === 'hot' ? 'gorący silnik: poczekaj' : 'poczekaj przed wyłączeniem', r + 18, y + TILE_V - 4, 22, C.text, 'left', 'bold');
        } else text(cv, wd.head, x + 18, y + TILE_V - 4, 26, wd.c, 'left', 'bold');
        bar(cv, x, y, w, h, s ? s.heat : 0);
    },
    /** the engine's power, from its torque and rpm */
    power(cv, x, y, w, h, m, font) {
        const e = (m.gauges || {}).power, v = e && isNum(e.v) ? e.v : null, T = m.cfg.tileScale;
        tile(cv, x, y, w, h, 'Moc', e && isNum(e.peak) ? 'maks. ' + Math.round(e.peak) : '');
        figure(cv, v === null ? '--' : String(Math.round(v)), 'kW', x + 18, y + TILE_V, 44, v === null ? C.faint : C.text, font);
        bar(cv, x, y, w, h, v === null ? 0 : v / T.powerKw);
    },
    rpm(cv, x, y, w, h, m, font) {
        const e = (m.gauges || {}).rpm, v = e && isNum(e.v) ? e.v : null, T = m.cfg.tileScale;
        tile(cv, x, y, w, h, 'Obroty', e && isNum(e.peak) ? 'maks. ' + Math.round(e.peak / 100) * 100 : '');
        figure(cv, v === null ? '--' : String(Math.round(v / 10) * 10), 'obr.', x + 18, y + TILE_V, 44, v === null ? C.faint : v >= T.rpmRed ? C.crit : C.text, font);
        bar(cv, x, y, w, h, v === null ? 0 : v / T.rpm);
    },
    /** the HV battery's temperature: cold or warm, the electric drive gives less */
    hvtemp(cv, x, y, w, h, m, font) {
        const e = (m.gauges || {}).hvtemp, v = e && isNum(e.v) ? e.v : null, T = m.cfg.hvTemp;
        const note = v === null ? '' : v < T.cold ? 'zimna' : v > T.warm ? 'ciepła' : 'w normie';
        tile(cv, x, y, w, h, 'Temp. baterii', note);
        const col = v === null ? C.faint : v < T.cold ? M_LIGHT : v > T.warm ? C.warn : C.text;
        figure(cv, v === null ? '--' : String(Math.round(v)), '°C', x + 18, y + TILE_V, 44, col, font);
        bar(cv, x, y, w, h, v === null ? 0 : (v - T.bar[0]) / (T.bar[1] - T.bar[0]));
    },
    /** the HV battery's charge (what the electric motor can still add) */
    soc(cv, x, y, w, h, m, font) {
        const e = (m.gauges || {}).soc, v = e && isNum(e.v) ? e.v : null;
        tile(cv, x, y, w, h, 'Bateria HV', '');
        figure(cv, v === null ? '--' : String(Math.round(v)), '%', x + 18, y + TILE_V, 44, v === null ? C.faint : C.text, font);
        bar(cv, x, y, w, h, v === null ? 0 : v / 100, M_LIGHT);     // one colour: a full battery is not a red zone
    },
};

function engine(cv, t, m) {
    const gs = m.gauges || {}, layout = (m.cfg.layout || []).slice(0, SLOTS.length), sweep = isNum(m.sweep) ? m.sweep : null;
    const font = m.font || 'dial';
    layout.forEach((kind, i) => {
        // a gauge the car does not send gives its place to its fallback (the gearbox oil -> the ignition timing)
        const fb = m.cfg.fallback && m.cfg.fallback[kind], has = gs[kind] && isNum(gs[kind].v);
        const k = fb && !has && sweep === null ? fb : kind;
        dial(cv, SLOTS[i].x, DIAL_Y, SLOTS[i].r, k, gs[k], m.cfg, sweep, font);
    });
    tiles(cv, m, font);
}

/** The needle check: where the needles stand at phase p (0..1 of sweepMs): up to full and back, eased; null after. */
function sweepAt(p) {
    if (!isNum(p) || p < 0 || p >= 1) return null;
    const q = p < 0.5 ? p * 2 : (1 - p) * 2;
    return q * q * (3 - 2 * q);
}

const PAGES = [engine];
function draw(i, cv, t, m) {
    cv.fillRect(0, 0, W, 520, C.bg);
    (PAGES[clamp(i | 0, 0, PAGES.length - 1)])(cv, t, m);
    const cool = m.cool && m.cool.sec > 0 && m.cool.why !== 'off';
    G.frame(cv, Object.assign({}, t, { bg: C.bg, sel: M_LIGHT, selText: C.text, dim: C.sub }), TABS, i, [cool && { text: 'TURBO ' + m.cool.sec + ' s', color: C.warn }]);
}

module.exports = { TABS, draw, coolWords, sweepAt, mAt, stripe, COLORS: C, KINDS };
