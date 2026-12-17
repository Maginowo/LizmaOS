# Liżma OS

System na Raspberry Pi 4 podłączone do telewizora w kółku. Pokazuje ekran
główny z niebem, które zmienia się w ciągu dnia, i dwa kafelki:

- **Pliki lokalne**: filmy, muzyka i zdjęcia z karty SD albo z pendrive'a. Działa bez internetu.
- **Cast**: każdy w tej samej sieci Wi‑Fi może puścić coś z telefonu:
  - Spotify Connect,
  - YouTube,
  - AirPlay (tylko dźwięk),
  - Pi jako głośnik Bluetooth.

Cast nigdy nie przerywa filmu ani muzyki z plików. Jeśli ktoś zacznie castować
w trakcie, na ekranie pojawi się pytanie **Przełącz / Zignoruj**, a cast w tym
czasie jest wyciszony.

---

## Czego potrzebujesz

- Raspberry Pi 4 z oryginalnym zasilaczem USB‑C. Słaby zasilacz to częsta przyczyna dziwnych problemów.
- Kartę microSD, najlepiej 32 GB lub większą.
- Kabel micro‑HDMI → HDMI. Podłącz go do portu **HDMI0**, czyli tego bliżej gniazda zasilania.
- Komputer do przygotowania karty i jednorazowej instalacji.
- Pilot od telewizora (HDMI‑CEC) albo „air mouse”, czyli pilot‑myszkę na USB.

## Instalacja krok po kroku

### 1. Przygotuj kartę SD

1. Na komputerze zainstaluj **Raspberry Pi Imager** ze strony raspberrypi.com/software.
2. Wybierz:
   - urządzenie: **Raspberry Pi 4**,
   - system: **Raspberry Pi OS (other) → Raspberry Pi OS Lite (64-bit)**,
   - swoją kartę.
3. Gdy zapyta o ustawienia (**Edit settings / Edytuj ustawienia**), uzupełnij:
   - **hostname**: `lizma`,
   - **użytkownik i hasło**: wymyśl własne i zapamiętaj,
   - **Wi‑Fi**: nazwa i hasło jednego hotspotu, z którym Pi ma się połączyć przy pierwszym starcie,
   - **kraj Wi‑Fi**: `PL`,
   - **strefa czasowa**: `Europe/Warsaw`, **klawiatura**: `pl`,
   - w zakładce **Usługi** włącz **SSH** (logowanie hasłem).
4. Zapisz kartę.

### 2. Pierwsze uruchomienie

1. Włóż kartę do Pi, podłącz HDMI do telewizora i dopiero wtedy zasilanie.
2. Poczekaj około 2 minut. Na telewizorze zobaczysz tylko tekst. Tak ma być.
3. Na komputerze podłączonym do **tego samego** Wi‑Fi otwórz terminal (na Windowsie PowerShell) i wpisz:

   ```
   ssh twoj_uzytkownik@lizma.local
   ```

   Przy pierwszym razie wpisz `yes`, a potem hasło. Możesz też zamiast tego
   podłączyć klawiaturę do Pi i zalogować się bezpośrednio na telewizorze.

### 3. Instalacja Liżma OS

Na Pi (przez SSH) wpisz po kolei:

```
sudo apt update && sudo apt install -y git
git clone -b claude/focused-newton-68opu5 https://github.com/Maginowo/LizmaOS.git
cd LizmaOS
sudo ./install.sh
```

Instalacja trwa 15–30 minut, bo pobiera dużo pakietów. Na końcu wypisze
„Liżma OS jest zainstalowany”. Wtedy uruchom Pi ponownie:

```
sudo reboot
```

Po restarcie, mniej więcej po minucie, na telewizorze pojawi się ekran
główny Liżma OS. Od tej pory Pi startuje prosto do niego.

> Gdy ta wersja trafi do gałęzi `main`, w `git clone` można pominąć `-b claude/focused-newton-68opu5`.

## Codzienne używanie

### Hotspoty (Wi‑Fi)

Pi łączy się z dowolnym zapisanym hotspotem, który jest w zasięgu. Nowy hotspot
dodajesz przez SSH:

```
sudo lizmaos-wifi add "Hotspot Ani" "haslo123"
lizmaos-wifi list
sudo lizmaos-wifi remove "Hotspot Ani"
```

Jeśli Pi ma wybierać któryś hotspot w pierwszej kolejności, dopisz na końcu
priorytet (większy wygrywa), np. `sudo lizmaos-wifi add "Kółko" "haslo" 10`.
Po zmianie sieci Spotify, AirPlay i YouTube same uruchamiają się na nowo.

### Filmy, muzyka, zdjęcia

- **Pendrive**: po prostu włóż go do Pi. Pojawi się w „Pliki lokalne” po kilku
  sekundach. Liżma OS tylko z niego czyta, więc można go wyjąć w każdej chwili.
- **Karta SD**: wrzucaj pliki do folderu `~/Media`, na przykład z komputera:
  ```
  scp -r "Moje filmy" twoj_uzytkownik@lizma.local:Media/Filmy/
  ```
  Na Windowsie wygodnie robi się to programem **WinSCP** (protokół SFTP,
  host `lizma.local`).
- Obsługiwane pliki: praktycznie wszystkie filmy i muzyka (mp4, mkv, avi, mp3,
  flac, m4a…) oraz zdjęcia jpg, png, webp, gif.

### Pilot

- **Pilot od telewizora (HDMI‑CEC)**: w menu telewizora włącz HDMI‑CEC. Każdy
  producent nazywa to inaczej:
  - Samsung: *Anynet+*,
  - LG: *SimpLink*,
  - Sony: *Bravia Sync*,
  - Philips: *EasyLink*,
  - Panasonic: *VIERA Link*.

  Na pilocie używasz strzałek, OK, Wstecz/Return, Play/Pauza, Stop i Menu (Menu otwiera ustawienia).
- **Air mouse**: działa jak myszka i klawiatura. Enter to OK, Esc to Wstecz.
- W trakcie filmu:
  - ←/→ przewija o 10 s, ↑/↓ o minutę,
  - OK to pauza,
  - Wstecz zatrzymuje film.

### Cast z telefonu

Telefon musi być w **tej samej sieci Wi‑Fi** co Pi.

| Co | Jak |
|---|---|
| **Spotify** | W aplikacji Spotify kliknij ikonę urządzeń i wybierz „Liżma OS”. Wymaga **Spotify Premium**. Nikt nie loguje się na Pi. |
| **YouTube** | W aplikacji YouTube kliknij ikonę cast i wybierz „Liżma OS”. Jeśli telefon nie widzi telewizora, wejdź na ekranie w kafelek Cast, wybierz „Pokaż kod do połączenia”, a w telefonie: YouTube → Ustawienia → Oglądaj na telewizorze → Połącz telewizor kodem i wpisz kod z ekranu. |
| **AirPlay** (iPhone/Mac) | Centrum sterowania → ikona AirPlay przy odtwarzaczu → „Liżma OS”. Tylko dźwięk. |
| **Bluetooth** | W ustawieniach Bluetooth telefonu wybierz „Liżma OS”. Bez PIN‑u. |

## Aktualizacja

```
cd ~/LizmaOS
git pull
sudo ./install.sh
sudo reboot
```

## Gdy coś nie działa

| Problem | Co zrobić |
|---|---|
| Czarny ekran albo sam tekst po restarcie | `sudo journalctl -b -u lizmaos-kiosk` pokaże, co się stało. Sprawdź też, czy kabel jest w porcie HDMI0. |
| Ekran jest, ale nic nie działa | `sudo journalctl -f _SYSTEMD_USER_UNIT=lizmaos-backend.service` |
| Brak dźwięku | `wpctl status`: wyjście HDMI powinno być oznaczone `*`. Sprawdź też głośność w telewizorze. |
| Spotify / AirPlay nie widać w telefonie | Ekran ustawień → „Restart usług cast”. Sprawdź, czy telefon jest w tej samej sieci. |
| YouTube przestał działać | YouTube często coś zmienia. Pi codziennie aktualizuje yt-dlp samo, a ręcznie zrobisz to przez `sudo yt-dlp -U`. |
| Pilot od telewizora nie działa | Włącz HDMI‑CEC w telewizorze (nazwy wyżej), wyłącz i włącz telewizor. Diagnostyka: `cec-client -l`. |
| Chcę wrócić do zwykłej konsoli | `sudo systemctl disable --now lizmaos-kiosk`. Z powrotem: `sudo systemctl enable --now lizmaos-kiosk`. |

Cały zapis instalacji jest w `/var/log/lizmaos-install.log`.

## Ważne ograniczenia

- **Zegar bez internetu**: Raspberry Pi 4 nie ma baterii zegara. Bez internetu
  godzina po włączeniu będzie nieaktualna, więc niebo też będzie wyglądać inaczej
  niż powinno. Wystarczy raz połączyć Pi z siecią i godzina się poprawi.
- **Telefon, który robi hotspot**: często nie widzi urządzeń we własnym
  hotspocie. Wtedy właściciel hotspotu łączy YouTube kodem (patrz wyżej), a
  Spotify puszcza ktoś inny.
- **Spotify** działa tylko z kontem Premium tej osoby, która castuje.
- **Bluetooth** jest otwarty: każdy w pobliżu może się połączyć i puścić dźwięk.
- **Rozmycie tła** (efekt szkła) jest domyślnie wyłączone, bo na Pi zwalnia
  animacje. Włączysz je przez `"blur": true` w `/etc/lizmaos/config.json`.

## Ustawienia

Plik `/etc/lizmaos/config.json`. Po zmianie uruchom `systemctl --user restart lizmaos-backend`
(albo zrestartuj Pi).

| Pole | Znaczenie |
|---|---|
| `deviceName` | Nazwa w Spotify/YouTube. Nazwę dla AirPlay i Bluetooth zmienisz, uruchamiając instalator z `LIZMAOS_NAME="…"`. |
| `mediaDirs` | Foldery z plikami na karcie SD. |
| `ui.sunrise`, `ui.sunset` | Godziny wschodu (10) i zachodu (18) słońca na niebie. |
| `ui.season` | `auto` albo na stałe `zima`, `wiosna`, `lato`, `jesień`. |
| `ui.accent` | Kolor akcentu. |
| `ui.blur` | Efekt rozmycia (wolniejszy). |
| `ui.intro` | `random` (domyślnie), `off` albo jedno konkretne: `particles`, `terminal`, `ink`, `vhs`, `neon`, `arcade`, `space`, `cube`. |
| `ui.introSound` | `false` wycisza intra i efekty dźwiękowe. |
| `youtube.enabled`, `cec.enabled` | Wyłączanie YouTube i pilota CEC. |

## Intra

Przy każdym starcie Pi pokazuje jedno z ośmiu intr, wybrane losowo (nigdy to
samo dwa razy z rzędu):

- **Cząsteczki**: iskry układają się w logo i wybuchają,
- **Terminal**: bursztynowy ekran z zabawnym logiem startu,
- **Atrament**: kolorowe plamy wirują jak tusz w wodzie,
- **Kaseta VHS**: szum, rozjechane kolory, napis PLAY,
- **Neon**: litery zapalają się jak neonówki,
- **Automat**: „wrzuć monetę”, pikselowe litery i melodyjka 8‑bit,
- **Kosmos**: skok przez gwiazdy do planety z pierścieniem,
- **Kostka**: wirujący sześcian zamienia się w znaczek OS.

Każde trwa około 6 sekund i ma dźwięk. Dowolny przycisk na pilocie pomija
intro. Intro zawsze możesz zobaczyć przez **Ustawienia → Pokaż intro**.

## Sekrety

Liżma OS ma kilka ukrytych rzeczy i 9 osiągnięć do zdobycia. Dwie podpowiedzi
bez psucia zabawy: kliknij słońce **7 razy**, a księżyc **10 razy szybko**.

<details>
<summary>Pełna lista (spoilery!)</summary>

- **Tajne menu**: w Ustawieniach naciśnij **← siedem razy**. Pokazuje
  osiągnięcia i pozwala odpalić każde intro albo efekt.
- **Disco**: na ekranie głównym wpisz pilotem **↑ ↑ ↓ ↓ ← → ← → OK**. Wstecz kończy imprezę.
- **UFO**: przełącz „Przełącznik bez funkcji” 15 razy.
- **Spadające gwiazdy**: pojawiają się nocą. Gdy jakaś leci, naciśnij ↑ (niebo) i OK, żeby pomyśleć życzenie.
- **Święta**:
  - 24–26 grudnia: choinka,
  - 31 grudnia: odliczanie do północy, a o północy fajerwerki,
  - 31 października: dynie,
  - 17 grudnia: urodziny Liżma OS z konfetti.
- **Nocny marek**: używaj Liżma OS między 2:00 a 4:00.
</details>

## Dla programistów

```
backend/   serwer Node.js: UI, mpv, YouTube cast, HDMI-CEC, sieć, Bluetooth, dźwięk
ui/        ekran (HTML/CSS/JS, bez kompilacji), czcionki w środku, działa bez internetu
config/    konfiguracja mpv (klawisze, H.264 dla YouTube)
system/    usługi systemd, sesja kiosku, reguła udev dla pendrive'ów, sudoers
scripts/   hooki Spotify/AirPlay, lizmaos-wifi
install.sh instalator na Raspberry Pi
```

Uruchomienie na zwykłym komputerze z Linuksem (potrzebny Node 20+ i mpv):

```
cd backend && npm install
LIZMAOS_PORT=8080 node src/index.js
```

Potem otwórz w przeglądarce `http://127.0.0.1:8080/`. Przydatne parametry adresu:

- `?hour=21`: udaje, że jest 21:00,
- `?speed=600`: czas płynie 600× szybciej,
- `?season=zima`: wymusza porę roku,
- `?date=2026-12-24`: udaje inną datę (święta),
- `?intro=neon` albo `?intro=off`: konkretne intro albo bez intra.

Klawiatura działa jak pilot. Testy uruchomisz przez `npm test`.
