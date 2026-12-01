'use strict';
/**
 * A fake of the head unit's diagnostic transport (TASU) with a fake engine unit (0x12) behind it, for kit/diag.js:
 * signals.proxy / on / onAvailable / call. Every request the app sends is kept in sent (target, sid, data).
 * The DME answers 22 F470 (boost, absolute kPa), 22 F433 (outside air pressure) and OBD 01 5C (oil); everything
 * else gets 7F <sid> 31.
 */
function createFakeTasu(dme) {
    const sent = [], handlers = {};
    const frame = (ecu, uds) => ({ udsResponse: Buffer.from([0, 0, 0, 0, 0, 0, ecu, 0, 0].concat(uds)), errorCode: 'NO_ERROR' });
    function answer(req) {
        const d = Array.prototype.slice.call(req.udsData), sid = req.serviceID;
        if (req.targetAddress !== 0x12) return null;
        if (sid === 0x22 && d[0] === 0xF4 && d[1] === 0x70) { const k = Math.round(dme.kpa * 32); return [0x62, 0xF4, 0x70, 0x0F, 0, 0, k >> 8, k & 0xFF]; }
        if (sid === 0x22 && d[0] === 0xF4 && d[1] === 0x33) return [0x62, 0xF4, 0x33, dme.baro];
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
