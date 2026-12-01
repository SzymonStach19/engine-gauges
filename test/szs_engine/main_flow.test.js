'use strict';
/* main.js end to end: the kit's real Car on a fake signal link, the real read-only diagnostic link against a fake
 * transport with a fake engine unit. It starts with the needle check, then shows the car's temperatures; with the
 * sport display's boost silent, it asks the DME (reads only) while the screen is open; a hard pull makes the cool-down
 * ask to wait; no error lines. The config is shortened (grace, poll) so the test runs in seconds. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const { createFakeTasu } = require('./fake_tasu');

const KIT = path.join(__dirname, '..', '..', 'kit', 'runtime');
const APP = path.join(__dirname, '..', '..', 'apps', 'szs_engine');
const MAIN = path.join(APP, 'main.js'), CFG = path.join(APP, 'config.js');
const SPEC = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8'));
const { Recorder } = require(path.join(KIT, 'record.js'));
const themes = require(path.join(KIT, 'themes.js'));
const I = { CDS: 'de.bmw.infotainment.vehicle.CDS', V2: 'de.bmw.infotainment.vehicle.Vehicle2', FES: 'de.bmw.infotainment.drivingexcitement.FES', BDS: 'de.bmw.infrastructure.analytics.BasicDataSet' };
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
async function until(fn, ms, what) {
    const end = Date.now() + (ms || 3000);
    while (Date.now() < end) { if (fn()) return; await wait(10); }
    throw new Error('timed out waiting for ' + what);
}

async function start(opts) {
    opts = opts || {};
    const subs = {}, lines = [], values = {}, listeners = [], frames = [];
    SPEC.settings.forEach((s) => { values[s.key] = s.default; });
    const settings = { get: (k) => values[k], set: (k, v) => { values[k] = v; listeners.forEach((fn) => fn(k, v)); }, onChange: (fn) => listeners.push(fn) };
    const log = { info: (m) => lines.push(m), warn: (m) => lines.push('WARN ' + m), error: (m) => lines.push('ERR ' + m) };
    const tasu = createFakeTasu({ kpa: 201.3, baro: 101, oil: 99, rail: 215, timing: 14.5, egs: opts.egs });
    let drawn = [];
    const ctx = {
        settings, log, dataDir: opts.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'eg-main-')), spec: SPEC,
        signals: Object.assign({}, tasu, { watch: (iface, inst, h) => { (subs[iface] = subs[iface] || []).push(h); return Promise.resolve({ iface, available: true, proxy: null, error: null }); } }),
        ui: { isVisible: () => opts.visible !== false, onVisible: () => {}, onClick: () => {}, image: () => { frames.push(drawn); return Promise.resolve(); } },
        theme: () => themes.theme('m_tricolour'),
        canvas: (w, h) => {
            drawn = [];
            const r = new Recorder(w, h, { textScale: 1 }).reset(), text = r.text.bind(r);
            r.text = function (s) { drawn.push(String(s)); return text.apply(null, arguments); };
            return r;
        },
    };
    const real = require(CFG);
    require.cache[CFG].exports = Object.assign({}, real, { sweepMs: 400, redrawMs: 100,
        dme: Object.assign({}, real.dme, { signalGraceMs: 300, pollMs: 100 }), cooldown: Object.assign({}, real.cooldown, { riseSec: 2, saveMs: 200 }) });
    const realResolve = Module._resolveFilename;
    Module._resolveFilename = function (req, parent) {
        if (/^\.\/kit\//.test(req) && parent && parent.filename && path.dirname(parent.filename) === APP) return realResolve.call(this, path.join(KIT, req.slice(6)), parent);
        return realResolve.apply(this, arguments);
    };
    let app = null;
    const id = path.join(KIT, 'mgu.js');
    try {
        require.cache[id] = { id, filename: id, loaded: true, exports: { run: (a) => { app = a; } } };
        delete require.cache[MAIN];
        require(MAIN);
        await app.start(ctx);
    } finally {
        Module._resolveFilename = realResolve;
        delete require.cache[id];
        require.cache[CFG].exports = real;
    }
    const feed = (iface, field, v) => (subs[iface] || []).forEach((h) => { if (h[field]) h[field](v); });
    const car = { rpm: 800, torque: 30, temps: true, boost: null, gearbox: 128 };
    const timer = setInterval(() => {
        feed(I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: car.rpm * 4 });
        feed(I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: 0 });
        feed(I.FES, 'statusActualValueTorque2', { actualValueTorqueCrankshaft: Math.round((car.torque + 1023.5) / 0.5) });
        if (car.temps) feed(I.CDS, 'statusEngineTemperature', { temperatureEngineDrive: 148, temperatureEngineOilDrive: 158 });
        feed('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', 'statusChargeOfBatteryHybrid', { displayChargingConditionHighVoltageStorage: 57 });
        feed('de.bmw.infotainment.drivingexcitement.Efficiencytainment2', 'statusBatteryTemperature', { actualValueTemperatureHighVoltageStorage: 77 });
        if (car.gearbox !== null) feed(I.BDS, 'basicDataSet', { valueTemperatureTransmissionOil: car.gearbox });
        if (car.boost !== null) feed(I.FES, 'statusSwitchDriveDynamicSport2', { displayBoostPressure: Math.round(car.boost * 100) });
    }, 50);
    return { lines, frames, tasu, car, settings, dataDir: ctx.dataDir, last: () => frames[frames.length - 1] || [], stop: () => clearInterval(timer) };
}

module.exports = [
    ['main: needle check, the car\'s temperatures, boost from the DME (reads only), the cool-down asks to wait', async () => {
        const r = await start({});
        try {
            await until(() => r.frames.length > 0, 2000, 'a first frame');
            assert.ok(r.frames[0].indexOf('110') < 0, 'no values during the needle check');
            await until(() => r.last().indexOf('110') >= 0 && r.last().indexOf('100') >= 0, 3000, 'oil 110 and coolant 100: ' + r.last().join(','));
            await until(() => r.last().indexOf('1,0') >= 0 && r.last().some((s) => /DME/.test(s)), 4000, 'boost 1,0 bar from the DME: ' + r.last().join(','));
            r.tasu.sent.forEach((q) => assert.ok(q.sid === 0x22 || q.sid === 0x01, 'only reads: ' + JSON.stringify(q)));
            assert.ok(r.tasu.sent.some((q) => q.sid === 0x22 && q.data[0] === 0xF4 && q.data[1] === 0x0F), 'intake air asked');
            assert.ok(!r.tasu.sent.some((q) => q.sid === 0x01 && q.data[0] === 0x5C), 'oil not asked: the car sends it');
            await until(() => r.last().indexOf('ZAPŁON') >= 0 && r.last().indexOf('14,5') >= 0, 3000, 'a fixed gearbox value: the ignition timing from the DME in its place: ' + r.last().join(','));
            assert.ok(r.last().indexOf('SKRZYNIA') < 0 && r.last().indexOf('MOMENT') < 0);
            assert.ok(r.last().indexOf('GOTOWOŚĆ') >= 0 && r.last().indexOf('Gotowy') >= 0, 'oil 110: full power');
            assert.ok(r.last().indexOf('BATERIA HV') >= 0 && r.last().indexOf('57') >= 0, 'the HV charge tile: ' + r.last().join(','));
            assert.ok(r.last().indexOf('TEMP. BATERII') >= 0 && r.last().indexOf('27') >= 0, 'the HV temperature tile: ' + r.last().join(','));
            r.car.gearbox = 130;
            await until(() => r.last().indexOf('SKRZYNIA') >= 0 && r.last().indexOf('82') >= 0, 2000, 'the gearbox oil once it moved: ' + r.last().join(','));
            r.car.rpm = 5000; r.car.torque = 440; r.car.boost = 1.15;
            await until(() => r.lines.some((l) => /cooldown: load, [1-9]\d* s/.test(l)), 6000, 'the cool-down: ' + r.lines.filter((l) => /cooldown/.test(l)).join('; '));
            await until(() => r.last().some((s) => /poczekaj/i.test(s)), 2000, 'the wait on screen');
            assert.ok(!r.lines.some((l) => /^ERR/.test(l)), r.lines.filter((l) => /^ERR/.test(l)).join('\n'));
        } finally { r.stop(); }
    }],
    ['main: the gearbox oil from the gearbox unit (EGS, read only) when the car does not send it', async () => {
        const r = await start({ egs: 88 });
        try {
            r.car.gearbox = null;
            await until(() => r.last().indexOf('SKRZYNIA') >= 0 && r.last().indexOf('88') >= 0 && r.last().some((x) => /EGS/.test(x)), 4000, 'the gearbox oil from the EGS: ' + r.last().join(','));
            assert.ok(r.tasu.sent.some((q) => q.target === 0x18 && q.sid === 0x22));
            r.tasu.sent.forEach((q) => assert.ok(q.sid === 0x22 || q.sid === 0x01, 'only reads: ' + JSON.stringify(q)));
            assert.ok(!r.tasu.sent.some((q) => q.sid === 0x01 && q.data[0] === 0x0E), 'no timing while the gearbox oil is there');
        } finally { r.stop(); }
    }],
    ['main: the turbo heat is saved and comes back after a restart', async () => {
        const r = await start({});
        let dir;
        try {
            r.car.rpm = 5000; r.car.torque = 440; r.car.boost = 1.15;
            await until(() => fs.existsSync(path.join(r.dataDir, 'cooldown.json')) && JSON.parse(fs.readFileSync(path.join(r.dataDir, 'cooldown.json'), 'utf8')).heat > 0.3, 6000, 'the heat saved');
            dir = r.dataDir;
        } finally { r.stop(); }
        const r2 = await start({ dataDir: dir });
        try {
            assert.ok(r2.lines.some((l) => /cooldown: restored heat 0\.[3-9]/.test(l)), r2.lines.filter((l) => /cooldown/.test(l)).join('; '));
            assert.ok(!r2.lines.some((l) => /^ERR/.test(l)), r2.lines.join('\n'));
        } finally { r2.stop(); }
    }],
    ['main: screen closed or setting off: nothing goes to the DME', async () => {
        const r = await start({ visible: false });
        try {
            r.car.temps = false;
            await wait(900);
            assert.strictEqual(r.tasu.sent.length, 0, 'screen closed');
        } finally { r.stop(); }
        const r2 = await start({});
        try {
            r2.settings.set('dme', 'off');
            r2.car.temps = false;
            await wait(900);
            assert.strictEqual(r2.tasu.sent.length, 0, 'setting off');
            assert.ok(!r2.lines.some((l) => /^ERR/.test(l)), r2.lines.join('\n'));
        } finally { r2.stop(); }
    }],
];
