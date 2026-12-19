# Turbo cool-down: how the app counts

After hard driving the turbocharger is very hot. If you switch the engine off at once, the oil stops flowing through its
bearings and may burn there. So it helps to let the engine idle for a moment, or to drive the last kilometres gently. The
app counts how much of that is still needed.

## The turbo's heat (0 to 1)

1. **Load** = the greater of boost ÷ 1.1 bar and torque ÷ 450 Nm, cut to 0–1. One of the two is enough.
2. When the load is **higher** than the heat, the heat climbs quickly towards it: after about 15 s of full throttle it is
   2/3 of the way there (`riseSec`). Half a minute of full throttle brings it close to 1.
3. When the load is **lower**, the heat falls by 1/120 a second, but not below the load. A calm motorway cools the turbo to
   the level of that drive, not to zero.
4. A load of up to 25 % (`lightLoad`: idling, gentle driving) counts as zero, so it cools all the way.
5. Engine off (under 300 rpm): the heat falls half as fast (`offFactor`), as only the electric pump cools the turbo.
6. With neither boost nor torque known, the heat holds.

## How long to wait

- **Seconds = heat × 120** (`maxSec`). While idling the count goes down by exactly 1 a second.
- Oil at 120 °C or coolant at 110 °C and over, engine running: at least **45 s** (`hotOil`, `hotCoolant`, `hotMinSec`).
- For **60 s** after the last moment with a load over 80 % (`hardHoldSec`, `hardLoad`) it never says that it is fine to
  switch off. When the engine stops by itself, this minute no longer counts.
- Under **10 s** (`showFromSec`) the Turbo tile says OK. While there is something to wait for, it shows the seconds in
  orange.

Examples: 2 min of full throttle → 120 s; 30 s → about 105 s; an 8 s overtake → 60 s; the same overtake and then 70 s of
gentle driving → 0 s; an hour in town → 0 s.

## Restarts

The heat is saved every 5 s (`saveMs`) in the app's data folder (`cooldown.json`). After a restart it comes back, less what
the turbo may have lost meanwhile at the slower engine-off rate. After an hour the turbo counts as cold.

All the numbers are in `apps/szs_engine/config.js` → `cooldown`. Tests: `test/szs_engine/cooldown.test.js`.

# Cold oil

Under 70 °C (`config.js` → `gauges.oil.cold`) the oil dial turns blue and says "cold, up to 4000 rpm". Until it is warm,
stay under about 4000 rpm and do not use full throttle.
