'use strict';
/**
 * A fake of the head unit's diagnostic transport (TASU) with a fake engine unit (0x12) behind it, for kit/diag.js:
 * signals.proxy / on / onAvailable / call. Every request the app sends is kept in sent (target, sid, data).
 * The DME answers 22 F470 (boost, absolute kPa), 22 F423 (fuel rail, 0.1 bar), OBD 01 0E (ignition timing), 22 F433 (outside air pressure) and OBD 01 5C (oil); everything
 * else gets 7F <sid> 31.
 */
function createFakeTasu(dme) {
    const sent = [], handlers = {};
    const frame = (ecu, uds) => ({ udsResponse: Buffer.from([0, 0, 0, 0, 0, 0, ecu, 0, 0].concat(uds)), errorCode: 'NO_ERROR' });
    function answer(req) {
        const d = Array.prototype.slice.call(req.udsData), sid = req.serviceID;
        if (req.targetAddress === 0x18) {         // the gearbox unit: 22 6000 when it has a value, else refuses
            if (sid === 0x22 && d[0] === 0x60 && d[1] === 0x00 && dme.egs !== undefined) return [0x62, 0x60, 0x00, dme.egs + 40];
            return [0x7F, sid, 0x31];
        }
        if (req.targetAddress === 0x07) {         // the battery unit: 22 DDB4 the pack voltage, 0.01 V
            if (sid === 0x22 && d[0] === 0xDD && d[1] === 0xB4 && dme.hvv !== undefined) { const c = Math.round(dme.hvv * 100); return [0x62, 0xDD, 0xB4, c >> 8, c & 0xFF]; }
            if (sid === 0x22 && d[0] === 0xDD && d[1] === 0x7D && dme.hvlim !== undefined) { const c = Math.round(dme.hvlim * 10); return [0x62, 0xDD, 0x7D, 0, 0, c >> 8, c & 0xFF]; }
            if (sid === 0x22 && d[0] === 0xDD && d[1] === 0x69 && dme.hvi !== undefined) {      // the current, 0.01 A, signed 4 bytes
                let c = Math.round(dme.hvi * 100); if (c < 0) c += 0x100000000;
                return [0x62, 0xDD, 0x69, (c >>> 24) & 0xFF, (c >>> 16) & 0xFF, (c >>> 8) & 0xFF, c & 0xFF];
            }
            return [0x7F, sid, 0x31];
        }
        if (req.targetAddress !== 0x12) return null;
        if (sid === 0x22 && d[0] === 0xF4 && d[1] === 0x70) { const k = Math.round(dme.kpa * 32); return [0x62, 0xF4, 0x70, 0x0F, 0, 0, k >> 8, k & 0xFF]; }
        if (sid === 0x22 && d[0] === 0xF4 && d[1] === 0x23) return [0x62, 0xF4, 0x23, (dme.rail * 10) >> 8, (dme.rail * 10) & 0xFF];
        if (sid === 0x22 && d[0] === 0xF4 && d[1] === 0x33) return [0x62, 0xF4, 0x33, dme.baro];
        if (sid === 0x01 && d[0] === 0x0E) return [0x41, 0x0E, Math.round((dme.timing + 64) * 2)];
        if (sid === 0x01 && d[0] === 0x5C) return [0x41, 0x5C, dme.oil + 40];
        return [0x7F, sid, 0x31];
    }
    return {
        sent,
        proxy: () => Promise.resolve({ fake: 'tasu' }),
        on: (p, ev, fn) => { handlers[ev] = fn; return Promise.resolve(); },
        onAvailable: (p, fn) => { fn(true); return Promise.resolve(); },
        call: (p, method, req) => {
            sent.push({ method, target: req.targetAddress, sid: req.serviceID, data: Array.prototype.slice.call(req.udsData) });
            const uds = answer(req);
            if (uds) setTimeout(() => handlers.sendTasuResponse && handlers.sendTasuResponse(frame(req.targetAddress, uds)), 5);
            return Promise.resolve('NO_ERROR');
        },
    };
}
module.exports = { createFakeTasu };
