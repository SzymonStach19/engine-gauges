# Engine (`szs_engine`)

Live gauges of a hybrid drive for iDrive 7 (MGU), made for the BMW X5 xDrive45e (G05, B58 engine). Five round dials in
BMW M style with the biggest, **POWER**, in the middle, and a row of tiles below. Read only: it never changes anything in
the car.

![While driving](docs/preview-hard.png)

Every time the screen opens, the needles run to the end of their scales and back (`config.js` → `sweepMs`).

## Colours by driving mode

The screen changes its colours with the driving mode switch: **Sport** (with Boost) reddish, **Hybrid** (also Comfort, Eco
Pro, Adaptive) as always, **Electric** bluish. Warnings keep their own colours. To turn it off: `config.js` →
`modeThemes: false`.

| Sport | Hybrid | Electric |
|---|---|---|
| ![Sport](docs/theme-sport.png) | ![Hybrid](docs/theme-hybrid.png) | ![Electric](docs/theme-electric.png) |

## Dials (from the left, `config.js` → `layout`)

| Dial | What it shows | Where the value comes from |
|---|---|---|
| **Boost** | bar over the outside air | FES `displayBoostPressure`; if the car does not send it, the engine unit (OBD 0x70 / 0x0B less the outside air pressure 0x33) |
| **Oil** | °C; cold: "up to 4000 rpm" | CDS `statusEngineTemperature`, else OBD 0x5C |
| **Power** | kW or PS (`powerUnit`). The outer ring in M colours is the engine, the inner blue one the electric motor, each with its own needle; the grey tick is the most the battery can give now. In the middle their sum, under it the engine in grey and the electric motor in blue. When braking, the inner ring lights up light blue: the battery is charging | engine: torque (FES) × revs ÷ 9549; electric: the battery's voltage × current from the battery unit SME (`DDB4` × `DD69`), limit `DD7D`. It includes the electric heating and air conditioning |
| **Coolant** | °C | CDS `statusEngineTemperature`, else OBD 0x05 |
| **HV battery** | charge in %, the voltage, and under the dial the lowest voltage of this drive or "cold / warm: less power" | Efficiencytainment2 `statusChargeOfBatteryHybrid`, half a percent a step (200 = full, seen on an X5 45e after a night on the charger); voltage: SME `DDB4` |

The zones (cold, hot, red) and the scales are in `config.js` → `gauges`.

## Tiles (`config.js` → `tiles`)

- **Intake air** (engine unit, OBD 0x0F).
- **Gearbox** oil (`BasicDataSet`), shown once the value moves, as some cars send a fixed number.
- **Battery temp.**: the HV battery's temperature. Under 10 °C and over 40 °C the electric drive gives less power (`hvTemp`).
- **Turbo**: OK, or the seconds to wait before you switch the engine off, with the turbo's heat in % ([RULES.md](RULES.md)).
- **Consumption** of this trip from the trip computer, with the trip's distance. On a hybrid the electric km count too.

You can also put in `energy` (kWh in the battery), `avail` (the power the battery can give), `rpm`, `soc`, `hvv`,
`timing` (ignition timing; under 0° it is pulled because of knock), `ready` and `cool`.

## Turbo cool-down

After hard driving the **Turbo** tile counts the seconds the engine should still idle, or be driven gently, before you
switch it off. How it works: [RULES.md](RULES.md).

![Standing after hard driving](docs/preview-stop.png)

## Reads from the control units

The app asks the control units only for what the car does not send by itself, only while its screen is open, and only with
reads: `kit/runtime/readonly-diag.js` lets nothing but the services 0x22 (ReadDataByIdentifier) and OBD 0x01 leave the
head unit. Anything else (writes, sessions, clearing faults) is refused before it is sent, and
`test/szs_engine/dme.test.js` checks that. The setting **Read from the control units → Never** turns the reads off; the
intake air and the electric part of the power dial then stay empty.

## Smoothness

With the Store's renderer the needles are drawn at the screen's rate, up to 60 frames a second, and only while something
moves. The battery's voltage and current are asked about three times a second, slow values such as temperatures every three
seconds (`config.js` → `dme`).

## Installation (MGU Store)

1. In the Store: **Settings → Add source** → `SzymonStach19/engine-gauges`.
2. Install **Engine**. It needs `idrive7-renderd` and `mgu-inputgate`, which the Store offers with it.

Never kill the app or MainApp by hand: three crashes within about 30 s make the head unit remove all apps.

## Not confirmed in the car yet

- The scale of the boost (0.01 bar a step) and of the torque come from other cars. The log has the first raw values
  (`raw FES boost`, `raw engine temperatures`). A car set to psi is not supported yet.
- Whether the engine unit answers every read through the head unit. A refusal is in the log (`dme: boost not read (...)`)
  and the dial shows "no data".
- The numbers of the cool-down are sensible assumptions, not BMW data. The B58 has an electric pump that cools the turbo
  after it is switched off, so the advice is on the safe side.

Every 5 minutes the log (`szs_engine.log`) has a `status:` line with the values and the number of reads.

## Files

- `apps/szs_engine/main.js`: signals, reads, drawing, log. Every callback runs in `guard()`.
- `vitals.js`: the scaling of the signals and what each gauge says. `pages.js`: the drawing. `dme.js`: the reads.
- `cooldown.js`: the turbo cool-down rule. Its state is saved in `cooldown.json`, so it survives a restart.
- `config.js`: every number to tune.
- The dials' figures: Manrope 800, slanted and narrowed, made by
  `python3 -I tools/bake_dial_font.py tools/fonts/Manrope-wght.ttf kit/runtime/fonts/dial.json 800 0.2 0.88`.

## Tests and previews (on a computer, without a car)

```bash
node test/run.js
```

```bash
node tools/preview.js docs/preview-hard.png hard
```

Preview scenes: `hard`, `ok`, `cold`, `none`, `sweep`, `stop`.

## Licences

The code and the kit: MIT (`LICENSE`, `kit/LICENSE`). Manrope: SIL OFL 1.1. Not affiliated with BMW AG.
