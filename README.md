# Silnik (`szs_engine`)

Wskaźniki silnika spalinowego na iDrive 7 (MGU), pisane pod X5 xDrive45e (G05, silnik B58). Pięć okrągłych zegarów
w stylu M: największy w środku, mniejsze obok, najmniejsze na brzegach. Pod nimi rząd kafli (`config.js` → `tiles`):
- **Gotowość:** przy zimnym oleju ile °C brakuje do pełnej mocy (od 70 °C oleju), po rozgrzaniu „Gotowy”. W PHEV
  silnik spalinowy często odpala zimny.
- **Dochładzanie turbo** (szerszy): ile sekund silnik ma jeszcze popracować na wolnych obrotach po mocnej jeździe.
- **Moc** silnika spalinowego w kW (moment × obroty ÷ 9549) z maksimum jazdy.
- **Temp. baterii** HV (`Efficiencytainment2.statusBatteryTemperature`, „zimna” / „ciepła”): poniżej 10 °C i powyżej 40 °C silnik
  elektryczny daje mniej mocy (progi w `config.js` → `hvTemp`, do sprawdzenia). Obroty są na zegarach auta, ale kafel
  `rpm` można wstawić w `tiles`.
- **Bateria HV**: naładowanie w %, czyli ile może jeszcze dołożyć silnik elektryczny
  (`Efficiencytainment2.statusChargeOfBatteryHybrid`, jak w Eco Quest).

Zasada dochładzania: [ZASADY.md](ZASADY.md).

![Po mocnej jeździe](docs/preview-hard.png)

Przy każdym otwarciu ekranu wskazówki robią „check”: wychodzą do końca skali i wracają (`config.js` → `sweepMs`).

![Check wskazówek](docs/preview-sweep.png)

## Zegary

| Miejsce | Zegar | Skąd wartość |
|---|---|---|
| środek (największy) | Olej silnika, °C | CDS `statusEngineTemperature`; zapasowo DME OBD 0x5C |
| obok | Doładowanie, bar nad ciśnieniem otoczenia | FES `statusSwitchDriveDynamicSport2.displayBoostPressure`; jeśli auto go nie podaje: DME (OBD 0x70 / 0x0B minus ciśnienie otoczenia 0x33) |
| obok | Płyn chłodzący, °C | CDS `statusEngineTemperature`; zapasowo DME OBD 0x05 |
| brzeg | Powietrze w dolocie, °C | tylko DME (OBD 0x0F), bo auto tego nie wysyła |
| brzeg | Olej w skrzyni (ZF 8HP), °C | `BasicDataSet.valueTemperatureTransmissionOil`, pokazywany dopiero, gdy wartość się zmienia (niektóre auta wysyłają stałą liczbę); jeśli auto go nie poda: sterownik skrzyni EGS (0x18, identyfikator `6000`, potwierdzony na G22 z ZF 8HP; dopisek `EGS`). Gdy i EGS nie odpowie, w tym miejscu jest **kąt zapłonu** z DME (OBD 0x0E, stopnie przed GMP; poniżej 0° napis „zapłon cofnięty”, czyli DME cofa zapłon przez spalanie stukowe) |

Olej jest w środku, bo w hybrydzie silnik często pracuje na zimnym oleju, a to dla B58 największe ryzyko przy ostrej
jeździe. Co gdzie stoi, ustawiasz w `config.js` → `layout` (kolejność od lewej, trzeci = środek), zastępstwa w `fallback`. Strefy (zimny, gorący,
czerwone pole) i zakresy skal: `config.js` → `gauges`. Pod każdym zegarem: co znaczy wartość (np. „zimny, do 4000
obr.”) albo maksimum z tej jazdy, i dopisek `DME`, gdy wartość przyszła ze sterownika silnika.

## Sterownik silnika (DME): tylko odczyt

Aplikacja pyta DME (adres 0x12) tylko o to, czego nie wysyła samo auto, tylko gdy ekran jest otwarty, i tylko
odczytem: łącze `kit/runtime/readonly-diag.js` przepuszcza wyłącznie usługi 0x22 (ReadDataByIdentifier) i OBD 0x01.
Każde inne żądanie (zapis, sesje, kasowanie błędów, sterowanie) jest odrzucane, zanim cokolwiek wyjdzie z head unitu;
test `test/szs_engine/dme.test.js` to sprawdza. Ustawienie **Odczyt ze sterownika silnika → Nigdy** wyłącza DME
całkiem (wtedy brak zegara dolotu).

## Pliki

- `apps/szs_engine/main.js`: sygnały, DME, odświeżanie ekranu, log. Każdy callback w `guard()` (3 awarie w ~30 s
  kasują wszystkie aplikacje).
- `cooldown.js`: zasada dochładzania turbo (czysta funkcja, testy w `test/szs_engine/cooldown.test.js`); jej stan
  jest zapisywany w `cooldown.json` w folderze danych, więc przetrwa restart.
- `vitals.js`: skalowanie sygnałów, co mówi każdy zegar i gotowość silnika. `dme.js`: odczyty z DME. `pages.js`: rysowanie.
- `config.js`: wszystkie liczby do strojenia.
- Czcionka liczb: Manrope 800, pochylona i zwężona (`kit/runtime/fonts/dial.json`, robiona przez
  `python3 -I tools/bake_dial_font.py tools/fonts/Manrope-wght.ttf kit/runtime/fonts/dial.json 800 0.2 0.88`).
  Inne warianty do wyboru: `docs/fonts-compare.png` (A: obecna, B: cienka pochylona, C: prosta wąska).

## Testy i podgląd (na komputerze, bez auta)

```bash
node test/run.js
```

```bash
node tools/preview.js docs/preview-hard.png hard
```

Sceny podglądu: `hard`, `ok`, `cold`, `none`, `sweep`. Budowanie paczki jak w Store: `python3 kit/tools/build.py
szs_engine` w kopii z folderem `oap-sdk/` (index.js + package.json), którego nie ma w repo.

## Status: niesprawdzone na aucie

- **Doładowanie z FES** (skala 0,01 bar) i **moment z FES** to skale z innych aut; w logu są pierwsze surowe wartości
  (`raw FES boost`, `raw engine temperatures`) do sprawdzenia. Auto ustawione na psi: jeszcze nieobsługiwane.
- **Olej w skrzyni** z `BasicDataSet`: skala (+48) wzięta z innych aut; czy 45e go wysyła, pokaże log (`raw gearbox oil`).
- **DME B58 w 45e**: czy odpowiada na identyfikatory OBD F470 / F40B / F40F / F433 przez head unit, nie wiadomo.
  Odmowa jest w logu (`dme: boost not read (...)`) i wtedy zegar pokazuje „brak danych”.
- **Liczby dochładzania** (`config.js` → `cooldown`) to rozsądne założenia, nie dane BMW; B58 ma elektryczną pompę,
  która po zgaszeniu sama chłodzi turbo, więc podpowiedź jest raczej ostrożna.
- Co 5 minut linia `status:` w logu aplikacji: wartości, źródła, stan dochładzania i liczniki DME.

## Instalacja (przez MGU Store, gdy będziesz gotów)

Repozytorium na GitHubie z `mgu-repo.json`, w Store **Add source** → `<login>/<repo>` → **Silnik**. Wymaga
`idrive7-renderd` i `mgu-inputgate`. Nigdy nie zabijaj aplikacji ani MainApp ręcznie.
