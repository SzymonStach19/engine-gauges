'use strict';
const assert = require('assert');
const cfg = require('../../apps/szs_engine/config');
const V = require('../../apps/szs_engine/vitals');
const S = cfg.scaling;

module.exports = [
    ['vitals: CDS temperatures (deg C + 48), 255 = none', () => {
        assert.deepStrictEqual(V.decodeTemps({ temperatureEngineDrive: 148, temperatureEngineOilDrive: 158 }, S), { coolant: 100, oil: 110 });
        assert.deepStrictEqual(V.decodeTemps({ temperatureEngineDrive: 255 }, S), { coolant: null, oil: null });
        assert.deepStrictEqual(V.decodeTemps(null, S), { coolant: null, oil: null });
    }],
    ['vitals: FES boost 0.01 bar a step, psi cars converted, nonsense dropped', () => {
        assert.ok(Math.abs(V.decodeBoost({ displayBoostPressure: 115 }, S) - 1.15) < 1e-9);
        assert.ok(Math.abs(V.decodeBoost({ displayBoostPressure: 145 }, S, true) - 1) < 0.01);
        assert.strictEqual(V.decodeBoost({ displayBoostPressure: 255 }, S), null);
        assert.strictEqual(V.decodeBoost({}, S), null);
    }],
    ['vitals: the store forgets stale values and keeps the source', () => {
        const st = V.createStore(1000);
        st.put('oil', 100, 'car', 0); st.put('boost', NaN, 'car', 0);
        assert.strictEqual(st.get('oil', 500), 100); assert.strictEqual(st.get('oil', 1500), null);
        assert.strictEqual(st.get('boost', 0), null);
        assert.strictEqual(st.lastFrom('oil', 'car'), 0 + 0); assert.strictEqual(st.lastFrom('oil', 'dme'), 0);
        assert.strictEqual(st.entry('oil', 10).src, 'car');
        // the car's own signals keep longer (they come only on a change), a control unit's reads expire
        const st2 = V.createStore(1000, 600000);
        st2.put('soc', 45, 'car', 0); st2.put('iat', 20, 'dme', 0);
        assert.strictEqual(st2.get('soc', 300000), 45, 'a steady charge is not sent again: still shown');
        assert.strictEqual(st2.get('iat', 300000), null);
        assert.strictEqual(st2.get('soc', 700000), null);
    }],
    ['vitals: what each gauge says', () => {
        assert.strictEqual(V.gauge('oil', 50, cfg).level, 'cold');
        assert.ok(/4000/.test(V.gauge('oil', 50, cfg).text));
        assert.strictEqual(V.gauge('oil', 105, cfg).level, 'ok');
        assert.strictEqual(V.gauge('oil', cfg.gauges.oil.hot, cfg).level, 'hot');
        assert.strictEqual(V.gauge('coolant', 125, cfg).level, 'crit');
        assert.strictEqual(V.gauge('boost', 1.2, cfg).level, 'high');
        assert.strictEqual(V.gauge('boost', null, cfg).level, 'none');
        assert.strictEqual(V.gauge('timing', -3, cfg).level, 'hot');
        assert.strictEqual(V.gauge('timing', 12, cfg).level, 'ok');
        assert.ok(V.gauge('oil', 999, cfg).f === 1 && V.gauge('oil', -99, cfg).f === 0);
    }],
    ['vitals: readiness: the oil\'s warm-up to full power', () => {
        assert.strictEqual(V.readiness(null, cfg), null);
        const full = cfg.gauges.oil.cold, r = V.readiness(full - 10.5, cfg);
        assert.strictEqual(r.ready, false); assert.strictEqual(r.left, 11);
        assert.ok(r.f > 0 && r.f < 1);
        assert.deepStrictEqual(V.readiness(full + 5, cfg), { f: 1, ready: true, left: 0 });
        assert.strictEqual(V.readiness(-30, cfg).f, 0);
    }],
    ['vitals: HV charge and engine power', () => {
        // half a percent a step: a full charge stood at exactly 200 on the car, 255 came as it went to sleep
        assert.strictEqual(V.decodeSoc({ displayChargingConditionHighVoltageStorage: 115 }, S), 57.5);
        assert.strictEqual(V.decodeSoc({ displayChargingConditionHighVoltageStorage: 200 }, S), 100);
        assert.strictEqual(V.decodeSoc({ displayChargingConditionHighVoltageStorage: 255 }, S), null);
        assert.strictEqual(V.decodeSoc({ list: [{ displayChargingConditionHighVoltageStorage: 0 }] }, S), 0);
        assert.strictEqual(V.decodeSoc({ displayChargingConditionHighVoltageStorage: 300 }, S), null);
        assert.strictEqual(V.decodeSoc(null), null);
        assert.strictEqual(V.decodeHvTemp({ actualValueTemperatureHighVoltageStorage: 75 }, S), 25);
        assert.strictEqual(V.decodeHvTemp({ actualValueTemperatureHighVoltageStorage: 255 }, S), null);
        assert.ok(Math.abs(V.powerKw(450, 4500) - 212.06) < 0.01);
        assert.strictEqual(V.powerKw(-50, 3000), 0);
        assert.strictEqual(V.powerKw(null, 3000), null);
    }],
    ['vitals: the trip computer (consumption, km)', () => {
        assert.ok(Math.abs(V.decodeTripAvg({ consumptionAverage1BC1: 87, statusUnitOfMeasurementConsumptionBC: 1 }) - 8.7) < 1e-9);
        assert.ok(Math.abs(V.decodeTripAvg({ consumptionAverage1BC1: 87 }) - 8.7) < 1e-9, 'no unit: l/100 km');
        assert.ok(Math.abs(V.decodeTripAvg({ consumptionAverage1BC1: 200, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_KM_S_L' }) - 5) < 1e-9);
        assert.strictEqual(V.decodeTripAvg({ consumptionAverage1BC1: 65535 }), null);
        assert.strictEqual(V.decodeTripAvg({ consumptionAverage1BC1: 0 }), null);
        assert.strictEqual(V.decodeTripAvg({ consumptionAverage1BC1: 87, statusUnitOfMeasurementConsumptionBC: 9 }), null, 'unknown unit');
        assert.strictEqual(V.decodeTripAvg(null), null);
        assert.strictEqual(V.decodeTripKm({ wayPassed: 43 }), 43);
        [65533, 65534, 65535].forEach((x) => assert.strictEqual(V.decodeTripKm({ wayPassed: x }), null));
        assert.strictEqual(V.decodeTripAvg({ consumptionAverage1BC1: 4093, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_MPG_UK' }), null, 'no value, whatever the unit');
    }],
    ['vitals: the driving mode and its colours', () => {
        assert.strictEqual(V.decodeDriveMode({ actualValueModeDrivingExperience: 18 }), 'PHEV_HYBRID_ECO');
        assert.strictEqual(V.decodeDriveMode({ actualValueModeDrivingExperience: 'PHEV_SPORT_PLUS' }), 'PHEV_SPORT_PLUS');
        assert.strictEqual(V.decodeDriveMode(null), null);
        [15, 16, 23, 28, 1, 2, 3].forEach((n) => assert.strictEqual(V.themeOf(V.decodeDriveMode(n)), 'sport', String(n)));
        [20, 21].forEach((n) => assert.strictEqual(V.themeOf(V.decodeDriveMode(n)), 'electric', String(n)));
        [17, 18, 19, 4, 7, 10].forEach((n) => assert.strictEqual(V.themeOf(V.decodeDriveMode(n)), 'hybrid', String(n)));
        assert.strictEqual(V.themeOf(null), 'hybrid', 'unknown: as always');
    }],
];
