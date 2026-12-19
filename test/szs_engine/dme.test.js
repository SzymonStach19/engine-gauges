'use strict';
const assert = require('assert');
const path = require('path');
const KIT = path.join(__dirname, '..', '..', 'kit', 'runtime');
const { ReadOnlyDiag } = require(path.join(KIT, 'readonly-diag.js'));
const { DidReader } = require(path.join(KIT, 'dids.js'));
const cfg = require('../../apps/szs_engine/config');
const { createDme } = require('../../apps/szs_engine/dme');
const { createFakeTasu } = require('./fake_tasu');

const log = { lines: [], info(m) { this.lines.push(m); }, warn(m) { this.lines.push('WARN ' + m); }, error(m) { this.lines.push('ERR ' + m); } };

module.exports = [
    ['dme: boost = absolute minus outside air, oil from OBD 5C, only reads leave, a refused value waits', async () => {
        const fake = createFakeTasu({ kpa: 211.3, baro: 101, oil: 104 });
        const link = new ReadOnlyDiag(fake, log);
        await link.init();
        const got = {};
        const dme = createDme({ link, DidReader, cfg: cfg.dme, log, onValue: (k, v) => { got[k] = v; } });
        await dme.round(['boost', 'oil', 'coolant'], Date.now());
        assert.ok(Math.abs(got.boost - 1.103) < 0.001, 'boost ' + got.boost);
        assert.strictEqual(got.oil, 104);
        assert.strictEqual(got.coolant, undefined, 'the fake DME refuses coolant');
        assert.ok(fake.sent.length > 0);
        fake.sent.forEach((r) => assert.ok(r.sid === 0x22 || r.sid === 0x01, 'only reads: ' + JSON.stringify(r)));
        fake.sent.forEach((r) => assert.strictEqual(r.target, 0x12));
        const n = fake.sent.length;
        await dme.round(['coolant'], Date.now());
        assert.strictEqual(fake.sent.length, n, 'a refused value is not asked again at once');
        assert.ok(log.lines.some((l) => /dme: coolant not read/.test(l)), log.lines.join('\n'));
    }],
    ['dme: the read-only link refuses anything but reads before it is sent', async () => {
        const fake = createFakeTasu({ kpa: 100, baro: 101, oil: 90 });
        const link = new ReadOnlyDiag(fake, log);
        await link.init();
        for (const [sid, data] of [[0x2E, [0xF4, 0x70, 0]], [0x31, [1, 2, 3]], [0x10, [3]], [0x2F, [1, 2, 3]]]) {
            await assert.rejects ? await assert.rejects(link.physical(0x12, sid, data)) : await link.physical(0x12, sid, data).then(() => { throw new Error('sent'); }, () => {});
        }
        assert.strictEqual(fake.sent.length, 0);
    }],
    ['dme: a lost reply or two do not give a value up; three in a row do', async () => {
        let answer = 350;
        const seen = [], rd = class { constructor() { this.raws = {}; } key() { return 'x'; } static label() { return 'x'; } value() { return Promise.resolve(answer); } };
        const dme = createDme({ link: {}, DidReader: rd, cfg: cfg.dme, log, onValue: (k, v) => seen.push(v) });
        const T = 1e6, ask = async (v, n) => { answer = v; await dme.round(['hvv'], T + n); return !!dme.status().failed.hvv; };
        assert.strictEqual(await ask(350, 0), false);
        assert.strictEqual(await ask(null, 300), false); assert.strictEqual(await ask(null, 600), false);
        assert.strictEqual(await ask(351, 900), false); assert.deepStrictEqual(seen, [350, 351]);
        await ask(null, 1200); await ask(null, 1500);
        assert.strictEqual(await ask(null, 1800), true, 'the third in a row');
        await ask(352, 2100); assert.deepStrictEqual(seen, [350, 351], 'left alone for 30 s');
        assert.strictEqual(await ask(352, 1800 + 30001), false); assert.deepStrictEqual(seen, [350, 351, 352]);
    }],
];
