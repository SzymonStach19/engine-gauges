# Dochładzanie turbo: jak liczy aplikacja

Po mocnej jeździe turbosprężarka jest bardzo gorąca. Gdy od razu zgasisz silnik, olej w łożyskach turbo przestaje
płynąć i może się przypalać. Dlatego po ostrej jeździe warto dać silnikowi chwilę na wolnych obrotach albo ostatnie
kilometry przejechać spokojnie. Aplikacja liczy, ile takiej chwili jeszcze trzeba.

## Ciepło turbo (liczba od 0 do 1)

1. **Obciążenie** = większe z dwóch: doładowanie ÷ 1,1 bar albo moment ÷ 450 Nm (obcięte do 0–1). Wystarczy jedno z nich.
2. Gdy obciążenie jest **wyższe** niż ciepło, ciepło do niego rośnie: po ok. 40 s pełnego gazu jest w ~2/3 drogi
   (`riseSec`). Krótkie wyprzedzanie daje mało, długi podjazd na pełnym doładowaniu prawie 1.
3. Gdy obciążenie jest **niższe**, ciepło spada o 1/120 na sekundę, ale nie niżej niż obecne obciążenie. Spokojna
   autostrada schładza więc do poziomu tej jazdy, a nie do zera.
4. Obciążenie do 25 % (`lightLoad`: wolne obroty, spokojna jazda) liczy się jak zero, więc chłodzi do końca.
5. Silnik spalinowy zgaszony (obroty < 300): ciepło spada o połowę wolniej (`offFactor`), ekran pisze, że turbo jest
   jeszcze ciepłe i dochładza je pompa elektryczna.
6. Brak doładowania i momentu (np. sygnały milczą): ciepło stoi w miejscu.

## Ile czekać

- **Sekundy = ciepło × 120** (`maxSec`). Na wolnych obrotach licznik spada dokładnie o 1 na sekundę.
- Olej ≥ 120 °C albo płyn ≥ 110 °C przy pracującym silniku: co najmniej **45 s** (`hotOil`, `hotCoolant`, `hotMinSec`).
- Poniżej **10 s** (`showFromSec`) aplikacja pisze „Możesz wyłączyć silnik”.
- Gdy trzeba czekać, w pasku na dole są duże sekundy, a na górze ekranu znaczek `TURBO N s`.

Przykłady (domyślne liczby): 2 min pełnego gazu → ok. 115 s; 8 s wyprzedzania → ok. 22 s; godzina jazdy
miejskiej → 0 s.

Wszystkie liczby są w `apps/szs_engine/config.js` → `cooldown` i można je zmieniać. Testy zasady:
`test/szs_engine/cooldown.test.js`.

# Gotowość silnika

Lewa dolna karta patrzy tylko na olej silnika: poniżej 70 °C (`config.js` → `gauges.oil.cold`) pisze
„Rozgrzewanie” i ile stopni jeszcze brakuje (pasek idzie od 20 °C, `warmFrom`), od 70 °C „Pełna moc dostępna” i
maksima tej jazdy. Do rozgrzania nie przekraczaj ok. 4000 obr./min i nie wciskaj gazu do końca.
