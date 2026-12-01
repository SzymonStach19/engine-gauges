'use strict';
/**
 * cooldown.js - how long the engine should still idle (or drive gently) before it is switched off, after hard driving.
 * Pure, Node 8, never throws. The rule (config.js -> cooldown; in words: ZASADY.md):
 *
 *   load  = max(boost / boostFull, torque / torqueFull), 0..1           (whichever of the two is known)
 *   heat  0..1, the turbo's heat as a number:
 *           load > heat        -> heat climbs towards load: heat += (load - heat) x dt / riseSec
 *           load < heat        -> heat -= dt / maxSec, not under load    (cruising cools it to the cruise's level)
 *           load <= lightLoad  -> counts as 0: idle / gentle driving cools it all the way
 *           engine off         -> heat -= offFactor x dt / maxSec
 *           load unknown       -> heat holds
 *   advice = ceil(heat x maxSec) s, at least hotMinSec while the oil or the coolant is hot; under showFromSec: 0
 *
 *   const cd = createCooldown(cfg.cooldown);
 *   cd.sample({ rpm, boost, torque, oil, coolant }, nowMs)   // every sample (any rate)
 *   cd.state(nowMs) -> { sec, heat, load, peakBoost, engineOn, hot, why }
 *     sec: seconds to wait (0 = fine to switch off), why: 'load' | 'hot' | 'ok' | 'off' | 'nodata'
 *   Nothing is saved: the head unit sleeps with the car, and a turbo is cool again by the next start.
 */
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function createCooldown(c) {
    let heat = 0, at = null, load = null, engineOn = false, hot = false, loadAt = null, peakBoost = null, peakAt = null;

    function loadOf(d) {
        const parts = [];
        if (isNum(d.boost)) parts.push(clamp(d.boost / c.boostFull, 0, 1));
        if (isNum(d.torque)) parts.push(clamp(d.torque / c.torqueFull, 0, 1));
        return parts.length ? Math.max.apply(null, parts) : null;
    }

    function sample(d, now) {
        if (!d || !isNum(now)) return;
        const dt = at === null || now < at ? 0 : Math.min(c.maxDtSec, (now - at) / 1000);
        at = now;
        const rpmKnown = isNum(d.rpm);
        engineOn = rpmKnown ? d.rpm >= c.engineOffRpm : engineOn;
        const l = rpmKnown && !engineOn ? 0 : loadOf(d);
        if (l !== null) { load = l; loadAt = now; }
        // hot oil / coolant asks for a minimum only while the engine runs (stopped, the car's own pump cools on)
        hot = engineOn && ((isNum(d.oil) && d.oil >= c.hotOil) || (isNum(d.coolant) && d.coolant >= c.hotCoolant));
        if (engineOn && isNum(d.boost) && (peakBoost === null || d.boost > peakBoost || now - peakAt > 600000)) { peakBoost = d.boost; peakAt = now; }
        if (!dt) return;
        if (rpmKnown && !engineOn) heat -= c.offFactor * dt / c.maxSec;
        else if (l === null) { /* load unknown: hold */ }
        else {
            const target = l > c.lightLoad ? l : 0;           // light load cools all the way down
            if (target > heat) heat += (target - heat) * Math.min(1, dt / c.riseSec);
            else heat = Math.max(target, heat - dt / c.maxSec);
        }
        heat = clamp(heat, 0, 1);
    }

    function state(now) {
        const fresh = loadAt !== null && isNum(now) && now - loadAt <= c.staleMs;
        let sec = Math.ceil(heat * c.maxSec - 1e-9), why = 'load';
        if (hot && sec < c.hotMinSec) { sec = c.hotMinSec; why = 'hot'; }
        if (sec < c.showFromSec) { sec = 0; why = 'ok'; }
        if (!engineOn && at !== null) why = sec ? 'off' : 'ok';
        if (at === null || (engineOn && !fresh && why === 'ok')) why = 'nodata';
        return { sec, heat, load: fresh ? load : null, peakBoost, engineOn, hot, why };
    }

    return { sample, state };
}

module.exports = { createCooldown };
