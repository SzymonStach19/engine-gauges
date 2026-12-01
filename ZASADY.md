# Dochładzanie turbo: jak liczy aplikacja

Po mocnej jeździe turbosprężarka jest bardzo gorąca. Gdy od razu zgasisz silnik, olej w łożyskach turbo przestaje
płynąć i może się przypalać. Dlatego po ostrej jeździe warto dać silnikowi chwilę na wolnych obrotach albo ostatnie
kilometry przejechać spokojnie. Aplikacja liczy, ile takiej chwili jeszcze trzeba.

## Ciepło turbo (liczba od 0 do 1)

1. **Obciążenie** = większe z dwóch: doładowanie ÷ 1,1 bar albo moment ÷ 450 Nm (obcięte do 0–1). Wystarczy jedno z nich.
2. Gdy obciążenie jest **wyższe** niż ciepło, ciepło szybko do niego rośnie: po ok. 15 s pełnego gazu jest w ~2/3
   drogi (`riseSec`), bo turbo nagrzewa się od spalin niemal od razu. Pół minuty pełnego gazu daje już prawie 1.
3. Gdy obciążenie jest **niższe**, ciepło spada o 1/120 na sekundę, ale nie niżej niż obecne obciążenie. Spokojna
   autostrada schładza więc do poziomu tej jazdy, a nie do zera.
4. Obciążenie do 25 % (`lightLoad`: wolne obroty, spokojna jazda) liczy się jak zero, więc chłodzi do końca.
5. Silnik spalinowy zgaszony (obroty < 300): ciepło spada o połowę wolniej (`offFactor`), ekran pisze, że turbo jest
   jeszcze ciepłe i dochładza je pompa elektryczna.
6. Brak doładowania i momentu (np. sygnały milczą): ciepło stoi w miejscu.

## Ile czekać

- **Sekundy = ciepło × 120** (`maxSec`). Na wolnych obrotach licznik spada dokładnie o 1 na sekundę.
- Olej ≥ 120 °C albo płyn ≥ 110 °C przy pracującym silniku: co najmniej **45 s** (`hotOil`, `hotCoolant`, `hotMinSec`).
- Przez **60 s** od ostatniej chwili z obciążeniem ponad 80 % (`hardHoldSec`, `hardLoad`) nigdy nie ma „Możesz
  wyłączyć”: co najmniej tyle, ile zostało z tej minuty (licznik też spada o 1 na sekundę). Gdy silnik spalinowy sam
  zgaśnie, ta minuta przestaje obowiązywać, bo i tak nie da się go zostawić na wolnych obrotach.
- Poniżej **10 s** (`showFromSec`) aplikacja pisze „Możesz wyłączyć silnik”.
- Gdy trzeba czekać, w pasku na dole są duże sekundy, a na górze ekranu znaczek `TURBO N s`.

Przykłady (domyślne liczby): 2 min pełnego gazu → 120 s; 30 s pełnego gazu → ok. 105 s; 8 s wyprzedzania → 60 s
(minuta po mocnym gazie); to samo wyprzedzanie i potem 70 s spokojnie → 0 s; godzina jazdy miejskiej → 0 s.

## Restart aplikacji

Ciepło jest zapisywane co 5 s (`saveMs`) w folderze danych aplikacji (`cooldown.json`, zapis atomowy, tylko gdy nie
jest zerowe). Po restarcie aplikacji albo head unitu wraca, pomniejszone o to, co turbo mogło stracić w przerwie, ale
po wolniejszej stawce dla zgaszonego silnika, czyli ostrożnie. Godzinna przerwa = turbo zimne.

Wszystkie liczby są w `apps/szs_engine/config.js` → `cooldown` i można je zmieniać. Testy zasady:
`test/szs_engine/cooldown.test.js`.

# Gotowość silnika

Lewa dolna karta patrzy tylko na olej silnika: poniżej 70 °C (`config.js` → `gauges.oil.cold`) pisze
„Rozgrzewanie” i ile stopni jeszcze brakuje (pasek idzie od 20 °C, `warmFrom`), od 70 °C „Pełna moc dostępna” i
maksima tej jazdy. Do rozgrzania nie przekraczaj ok. 4000 obr./min i nie wciskaj gazu do końca.
