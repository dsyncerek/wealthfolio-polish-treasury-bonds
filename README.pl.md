# Obligacje skarbowe w Wealthfolio

[![CI](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/actions/workflows/ci.yml/badge.svg)](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/dsyncerek/wealthfolio-polish-treasury-bonds)](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Wealthfolio 3.13+](https://img.shields.io/badge/Wealthfolio-3.13%2B-informational)

Dzienne ceny detalicznych obligacji skarbowych (**EDO, COI, ROS, ROD, TOS**) w
[Wealthfolio](https://wealthfolio.app). Te obligacje nie mają ceny rynkowej, więc dodatek liczy
wartość każdej z narosłymi odsetkami, tak jak określa ją list emisyjny, i zapisuje ją jako kurs
ręczny. Działa przy każdym uruchomieniu Wealthfolio.

🇬🇧 [English version](README.md)

## Co robi

- **Codzienna wycena** EDO, COI, ROS, ROD i TOS, z dokładnością do grosza.
- **Automatycznie**: brakujące dni zapisują się przy starcie Wealthfolio. Bez skryptów i crona.
- **Inflacja z GUS**: wskaźnik CPI pobierany ze stat.gov.pl i zapamiętywany.
- **Warunki serii w dodatku**: stopa 1. roku i marża wszystkich 618 serii z wykupem od 2020 r.
- **Przypomnienia o kuponach COI**, żeby zapisać każdą wypłatę jako odsetki.
- **Strona dodatku**: poprawa serii lub daty zakupu, sprawdzenie zapisanych kursów z wyliczeniem i
  nadpisanie różnic, ręczne wpisanie inflacji albo nowej serii.
- Interfejs **po polsku i po angielsku**.

## Wymagania

- Wealthfolio **3.13** lub nowsze.
- Obligacje jako aktywa w **PLN**, każdy dzień zakupu jako osobne aktywo (zob. niżej).

## Instalacja

1. Pobierz `wealthfolio-polish-treasury-bonds-addon-<wersja>.zip` z
   [najnowszego wydania](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases/latest).
2. W Wealthfolio otwórz **Ustawienia → Dodatki** i zainstaluj plik zip.
3. Zatwierdź uprawnienia i dostęp do sieci `stat.gov.pl` (zob.
   [Uprawnienia i prywatność](#uprawnienia-i-prywatność)).

Aktualizacja: zainstaluj tak samo zip z nowszego wydania. Ustawienia zostają.

## Przygotowanie obligacji

Wartość obligacji zależy od dnia zakupu, a Wealthfolio trzyma jedną cenę aktywa na dzień.
**Dlatego każdy dzień zakupu musi być osobnym aktywem.** Kilka zakupów tego samego dnia może być
jednym aktywem.

1. Utwórz aktywo z nazwą lub symbolem zawierającym serię, np.:

   | Nazwa lub symbol       | Rozpoznane jako                             |
   | ---------------------- | ------------------------------------------- |
   | `EDO0336`, `EDO-0336`  | EDO z wykupem w marcu 2036                  |
   | `EDO-160336`           | EDO0336 kupione 16. dnia miesiąca sprzedaży |
   | `COI-240330`           | COI0330 kupione 24. dnia                    |
   | `EDO0336 (2026-03-16)` | EDO0336 kupione 16 marca 2026               |

2. Ustaw walutę aktywa na **PLN** i wycenę na **ręczną**, żeby Wealthfolio nie szukało ceny
   rynkowej gdzie indziej.
3. Zapisz zakup jako **kupno** _n_ obligacji po **100 zł**. Data zakupu jest brana z tej transakcji.
   Na kontach prowadzonych bez transakcji podaj datę w nazwie lub symbolu (jak wyżej) albo wpisz ją
   na stronie dodatku.

Jeśli serii nie da się rozpoznać, ustaw ją na stronie dodatku. Aktywa, które Wealthfolio
klasyfikuje jako obligacje, są tam widoczne także bez rozpoznawalnej nazwy.

## Korzystanie

**Przy starcie** (5 sekund po otwarciu Wealthfolio) dodatek zapisuje kursy brakujące od ostatniego
zapisanego, do dziś albo do dnia przed wykupem. Powiadomienie mówi, ile kursów zapisano, i czy
jest kupon COI do zapisania albo coś wymaga uwagi.

Kursy nie są zapisywane dla aktywów w walucie innej niż PLN ani wtedy, gdy rozpoznana data zakupu
nie pasuje do miesiąca sprzedaży serii. W tym drugim przypadku wpisz datę zakupu na stronie dodatku.

**Strona dodatku** (_Obligacje skarbowe_ w pasku bocznym) pokazuje każdą obligację z serią, datą
zakupu, wykupem, ilością, ostatnią ceną i statusem; czas ostatniego odświeżenia i pobrania danych
GUS jest pod tabelą. Można tam:

- poprawić serię lub datę zakupu albo wyłączyć aktywo;
- **Odśwież kursy** od razu (pobiera też ponownie inflację z GUS);
- **Sprawdź zapisane kursy** z wyliczeniem i nadpisać te, które się różnią;
- wpisać inflację ręcznie, gdy GUS jeszcze jej nie opublikował;
- dopisać serię nowszą niż tabela w dodatku (stopa 1. roku i marża z listu emisyjnego);
- oznaczyć kupony COI jako zapisane.

## Zapisywanie kuponów i wykupu

Dodatek zapisuje tylko ceny. Zdarzenia, przy których płyną pieniądze, zapisz sam, z kwotami z
potwierdzenia banku:

- **Kapitalizacja** (EDO, ROS, ROD, TOS): bez wpisu, rośnie cena.
- **Kupon COI:** operacja _Odsetki_ (Interest) na aktywie obligacji, z datą rocznicy zakupu. Bez
  niej wynik na COI spada w każdą rocznicę, bo cena wraca do 100 zł. Dodatek przypomina o kuponie,
  a na jego stronie można oznaczyć kupon jako zapisany.
- **Wykup w terminie:** _Sprzedaż_ (Sell) całej ilości po wartości wykupu brutto za sztukę (COI:
  100 zł, ostatni kupon jako _Odsetki_). Pobrany 19% podatek zapisz jako _Podatek_ (Tax) albo
  wpisuj kwoty netto, zależnie od tego, jak prowadzisz konto. Gdy ilość spadnie do 0, dodatek
  przestaje zapisywać kursy tego aktywa.
- **Wcześniejszy wykup:** jak wyżej, z opłatą za przedterminowy wykup w polu opłaty sprzedaży.
- **Zamiana** na nową serię: _Sprzedaż_ starej serii i _Kupno_ (Buy) nowej po cenie zamiany
  (np. 99,90 zł) tego samego dnia. Nowa seria to nowe aktywo; dodatek akceptuje zakup w ramach
  zamiany w miesiącu przed miesiącem sprzedaży serii.

## Jak liczona jest cena

Zasady są zgodne z listami emisyjnymi z
[obligacjeskarbowe.pl](https://www.obligacjeskarbowe.pl):

| Obligacja | Okres  | Oprocentowanie od 2. roku | Odsetki co roku      |
| --------- | ------ | ------------------------- | -------------------- |
| TOS       | 3 lata | stałe                     | kapitalizowane       |
| COI       | 4 lata | inflacja + marża          | wypłacane jako kupon |
| ROS       | 6 lat  | inflacja + marża          | kapitalizowane       |
| EDO       | 10 lat | inflacja + marża          | kapitalizowane       |
| ROD       | 12 lat | inflacja + marża          | kapitalizowane       |

- W każdym rocznym okresie odsetki narastają liniowo: `N × r × dni / dni w okresie`, zaokrąglone
  do grosza. `N` to 100 zł dla COI, a dla pozostałych wartość po kapitalizacji.
- W 1. roku obowiązuje stałe oprocentowanie serii. Od 2. roku: inflacja r/r ogłoszona przez GUS w
  miesiącu przed początkiem okresu (wskaźnik za „początek okresu − 2 miesiące”), nie mniej niż 0,
  plus marża serii.
- Okresy zaczynające się w marcu biorą inflację za styczeń z pierwszego odczytu GUS. GUS koryguje
  styczeń w marcu i w pliku zostawia tylko wartość po korekcie, a Ministerstwo Finansów ustala
  oprocentowanie z pierwszego odczytu. Dodatek ma wbudowane pierwsze odczyty od 2011 r., a dla
  kolejnych lat zachowuje styczniową wartość pobraną jako pierwszą.
- COI wraca do 100 zł w każdą rocznicę, bo odsetki są wypłacane.

Testy jednostkowe sprawdzają wyliczenia z wartościami referencyjnymi.

## Uprawnienia i prywatność

| Uprawnienie               | Do czego                                                    |
| ------------------------- | ----------------------------------------------------------- |
| Konta: odczyt             | znalezienie kont z obligacjami                              |
| Portfel: pozycje          | odczyt pozycji i dat zakupu                                 |
| Aktywa: profil            | sprawdzenie, czy nierozpoznane aktywo jest obligacją        |
| Kursy: odczyt i zapis     | odczyt zapisanych kursów ręcznych i zapis dziennej wartości |
| Sieć: tylko `stat.gov.pl` | pobranie miesięcznego pliku z inflacją z GUS                |

Dodatek nigdzie nie wysyła danych o portfelu. Jedyne zapytania sieciowe to pobrania ze
stat.gov.pl (strona GUS i plik z CPI), zwykle nie częściej niż co 12 godzin.

## Język

Interfejs używa języka ustawionego w Wealthfolio. Dodatek ma tłumaczenie angielskie i polskie;
pozostałe języki wyświetlają się po angielsku. Wealthfolio nie ma jeszcze polskiego interfejsu,
więc na razie dodatek jest po angielsku i przełączy się na polski, gdy Wealthfolio go doda.

## Ograniczenia

- Opłaty za wcześniejszy wykup i podatki nie są uwzględniane. Cena to wartość obligacji z
  narosłymi odsetkami, a nie kwota wypłacana przy wcześniejszym wykupie.
- Kupony COI nie zapisują się same. Każdy zapisz jako **odsetki** (INTEREST) w kwocie, która
  wpłynęła na konto.
- Seria nowsza niż tabela w dodatku wymaga jednorazowego wpisania warunków na stronie dodatku.

## Rozwiązywanie problemów

| Komunikat                      | Co zrobić                                                         |
| ------------------------------ | ----------------------------------------------------------------- |
| _Kilka dat zakupu_             | Rozdziel aktywo: jedno aktywo na dzień zakupu.                    |
| _Nie rozpoznano serii_         | Wpisz serię na stronie dodatku, np. `EDO0336`.                    |
| _Brak daty zakupu_             | Zapisz kupno albo wpisz datę zakupu na stronie dodatku.           |
| _Data zakupu … nie pasuje_     | Wpisz datę zakupu na stronie dodatku.                             |
| _Aktywo jest w …, a nie w PLN_ | Utwórz obligację jako aktywo w PLN albo wyłącz to aktywo.         |
| _Nieznana seria_               | Dopisz stopę 1. roku i marżę w sekcji _Nowe serie_.               |
| _Brak inflacji GUS za RRRR-MM_ | GUS jeszcze jej nie podał: wpisz ręcznie albo poczekaj dzień.     |
| _GUS: HTTP …_                  | stat.gov.pl nie odpowiadał. Przy następnym starcie spróbuje znów. |

## Rozwój

Polecenia, struktura projektu, tłumaczenia i wydawanie nowych wersji są opisane w
[README po angielsku](README.md#development).

## Zastrzeżenie

Dodatek nie jest związany z Ministerstwem Finansów, PKO Bankiem Polskim ani GUS. Wartości są
liczone na potrzeby śledzenia portfela i mogą różnić się od wyciągów emitenta. To nie jest porada
inwestycyjna ani podatkowa.

## Licencja

[MIT](LICENSE)
