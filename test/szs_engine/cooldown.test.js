'use strict';
const assert = require('assert');
const cfg = require('../../apps/szs_engine/config');
const { createCooldown } = require('../../apps/szs_engine/cooldown');

/** Feed d for sec seconds at 10 Hz from t; returns the new t. */
function run(cd, t, sec, d) { for (let i = 0; i < sec * 10; i++) { t += 100; cd.sample(d, t); } return t; }
const HARD = { rpm: 5500, boost: 1.2, torque: 450, oil: 110, coolant: 100 };
const IDLE = { rpm: 800, boost: -0.5, torque: 20, oil: 110, coolant: 100 };
const C = cfg.cooldown;

module.exports = [
    ['cooldown: nothing before any sample', () => {
        const s = createCooldown(C).state(0);
        assert.strictEqual(s.why, 'nodata'); assert.strictEqual(s.sec, 0);
    }],
    ['cooldown: gentle driving never asks to wait', () => {
        const cd = createCooldown(C);
        const t = run(cd, 0, 600, { rpm: 1800, boost: 0.15, torque: 100, oil: 100, coolant: 95 });
        const s = cd.state(t);
        assert.strictEqual(s.sec, 0); assert.strictEqual(s.why, 'ok');
    }],
    ['cooldown: a long full-load pull asks for most of maxSec, idling counts it down a second a second', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 120, HARD);
        const s0 = cd.state(t);
        assert.strictEqual(s0.why, 'load');
        assert.ok(s0.sec >= C.maxSec * 0.9 && s0.sec <= C.maxSec, 'after 2 min full load: ' + s0.sec);
        t = run(cd, t, 30, IDLE);
        const s1 = cd.state(t);
        assert.ok(Math.abs(s0.sec - 30 - s1.sec) <= 1, s0.sec + ' -> ' + s1.sec);
        t = run(cd, t, C.maxSec, IDLE);
        assert.strictEqual(cd.state(t).sec, 0);
        assert.strictEqual(cd.state(t).why, 'ok');
    }],
    ['cooldown: a short overtake asks for less than a long pull', () => {
        const a = createCooldown(C), b = createCooldown(C);
        const ta = run(a, 0, 8, HARD), tb = run(b, 0, 90, HARD);
        assert.ok(a.state(ta).sec < b.state(tb).sec, a.state(ta).sec + ' vs ' + b.state(tb).sec);
        assert.ok(a.state(ta).sec > 0, 'an 8 s full-load overtake still shows a wait: ' + a.state(ta).sec);
    }],
    ['cooldown: cruising at medium load cools it only down to the cruise level', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 120, HARD);
        t = run(cd, t, 600, { rpm: 2500, boost: 0.55, torque: 220, oil: 105, coolant: 98 });
        const s = cd.state(t);
        assert.ok(Math.abs(s.heat - 0.5) < 0.02, 'heat at the cruise load: ' + s.heat);
    }],
    ['cooldown: hot oil asks for hotMinSec while the engine runs', () => {
        const cd = createCooldown(C);
        const t = run(cd, 0, 20, { rpm: 900, boost: -0.5, torque: 20, oil: C.hotOil + 2, coolant: 100 });
        const s = cd.state(t);
        assert.strictEqual(s.sec, C.hotMinSec); assert.strictEqual(s.why, 'hot');
    }],
    ['cooldown: engine off cools slower and says so; the hot rule stops', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 120, Object.assign({}, HARD, { oil: 130 }));
        const s0 = cd.state(t);
        t = run(cd, t, 20, { rpm: 0, oil: 130, coolant: 105 });
        const s1 = cd.state(t);
        assert.strictEqual(s1.why, 'off'); assert.strictEqual(s1.engineOn, false);
        assert.ok(Math.abs((s0.sec - s1.sec) - 20 * C.offFactor) <= 1, s0.sec + ' -> ' + s1.sec);
        assert.strictEqual(s1.hot, false);
    }],
    ['cooldown: torque alone is enough; no load at all holds the heat and says nodata when it was ok', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 60, { rpm: 5000, torque: 450 });
        const s0 = cd.state(t);
        assert.ok(s0.sec > 30, 'torque only: ' + s0.sec);
        t = run(cd, t, 30, { rpm: 900 });
        assert.strictEqual(cd.state(t).heat, s0.heat, 'unknown load holds');
        const fresh = createCooldown(C);
        const tf = run(fresh, 0, 10, { rpm: 900 });
        assert.strictEqual(fresh.state(tf).why, 'nodata');
    }],
    ['cooldown: a long pause between samples counts as maxDtSec only; clock going back is ignored', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 120, HARD);
        const s0 = cd.state(t).sec;
        cd.sample(IDLE, t + 3600000);
        assert.ok(s0 - cd.state(t + 3600000).sec <= C.maxDtSec + 1);
        cd.sample(IDLE, 5);
        assert.ok(isFinite(cd.state(5).heat));
    }],
    ['cooldown: bad input never throws', () => {
        const cd = createCooldown(C);
        [null, undefined, {}, { rpm: 'x', boost: NaN, torque: Infinity }].forEach((d) => cd.sample(d, 100));
        cd.sample(HARD, NaN);
        assert.ok(cd.state(200));
    }],
    ['cooldown: an 8 s full-load overtake asks for about a minute (faster rise and the hold after hard load)', () => {
        const cd = createCooldown(C);
        const t = run(cd, 0, 8, HARD);
        const s = cd.state(t);
        assert.ok(s.sec >= 50 && s.sec <= C.hardHoldSec, '8 s full load: ' + s.sec);
    }],
    ['cooldown: never "fine" within hardHoldSec of hard load, counting down; engine off drops the hold', () => {
        const cd = createCooldown(C);
        let t = run(cd, 0, 2, HARD);                     // a short stab: little heat
        t = run(cd, t, 20, IDLE);
        const s = cd.state(t);
        assert.strictEqual(s.why, 'load');
        assert.ok(Math.abs(s.sec - (C.hardHoldSec - 20)) <= 1, 'what is left of the hold: ' + s.sec);
        t = run(cd, t, C.hardHoldSec, IDLE);
        assert.strictEqual(cd.state(t).sec, 0);
        const off = createCooldown(C);
        let t2 = run(off, 0, 2, HARD);
        t2 = run(off, t2, 5, { rpm: 0 });
        assert.ok(off.state(t2).sec < C.hardHoldSec - 10, 'engine off: no hold, ' + off.state(t2).sec);
    }],
    ['cooldown: the heat survives a restart, less the engine-off cooling of the break; nonsense is dropped', () => {
        const cd = createCooldown(C);
        const t = run(cd, 1000000, 120, HARD);
        const st = cd.save(), before = cd.state(t).sec;
        const back = createCooldown(C, JSON.parse(JSON.stringify(st)), t + 30000);
        const s = back.state(t + 30000);
        assert.ok(Math.abs(before - 30 * C.offFactor - s.sec) <= 1, before + ' -> ' + s.sec);
        assert.notStrictEqual(s.why, 'nodata');
        assert.strictEqual(createCooldown(C, st, t + 3600000).state(t + 3600000).sec, 0, 'an hour later: cool');
        assert.strictEqual(createCooldown(C, st, t - 5000).state(t).heat, 0, 'a save from the future is dropped');
        assert.strictEqual(createCooldown(C, { heat: 'x' }, t).state(t).why, 'nodata');
        assert.strictEqual(createCooldown(C, null, t).state(t).why, 'nodata');
    }],
];
