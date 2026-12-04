# Plan: uwierzytelnianie, rejestracja i odzyskiwanie

Tracker: #473. Stan kodu: `origin/main` z 2026-12-04. Zakres wybrał właściciel: (A) audyt i utwardzenie obecnego modelu, (B) odzyskiwanie na nowym telefonie. Klasyczne konto z e-mailem i hasłem jest poza zakresem (§5).

## 0. Najważniejsze w skrócie

- Parapka **ma już** rejestrację i logowanie, tylko bez konta: tożsamość to para kluczy Ed25519 na telefonie, relay uwierzytelnia każde żądanie podpisem jednorazowego wyzwania, a lokalnie działa blokada PIN i biometria. To dobry model dla aplikacji o danych z art. 9 RODO i zostaje (A10, NFR-PRV-03).
- Audyt znalazł **jeden błąd protokołu o wadze wysokiej** (6-cyfrowy kod bezpieczeństwa da się „dopasować” w ok. 2 minuty, §3 B-01), **dwa braki w ochronie przed nadużyciem relaya** (§3 B-02, B-03), **brak nagłówków bezpieczeństwa dla wersji web** (B-04), **słabe punkty blokady PIN** (B-05, B-06) i **brak ochrony kluczy w przeglądarce** (B-07, znane z komentarza w `key-store.ts`).
- Brak odzyskiwania jest największą luką funkcjonalną: utrata telefonu = utrata danych prywatnych (A5, R-4) i brak własnego sposobu unieważnienia zgubionego telefonu (B-08).
- Proponowane odzyskiwanie nie wprowadza kont: **klucz odzyskiwania** (160 bitów losowych, pokazany raz) wyprowadza identyfikator, klucz szyfrujący i klucz uwierzytelniający zaszyfrowanej kopii, którą relay trzyma „na ślepo”. Przywrócenie daje dane prywatne na nowym telefonie, **unieważnia stary telefon** i wymaga **ponownego sparowania** (nowe klucze pary, zgody od nowa, FR-PAIR-08). Dzięki temu skradziony telefon nie zachowuje dostępu do kanału pary.
- Część prac nie zmienia spec i startuje od razu (U1–U2). Odzyskiwanie i zmiana kodu bezpieczeństwa wymagają zmiany spec i decyzji z §8.

## 1. Jak to działa dziś (stan kodu)

| Element | Jak działa | Gdzie |
| --- | --- | --- |
| Tożsamość | Przy pierwszym uruchomieniu telefon tworzy Ed25519 (podpis) i X25519 (uzgadnianie). `deviceId` = 16 bajtów BLAKE2b-512 z klucza publicznego. Klucze prywatne w `KeyStore` (web: IndexedDB; native: Keychain/Keystore w M9). | `apps/mobile/src/identity/identity.ts`, `packages/crypto/src/device-keys.ts` |
| Rejestracja | `POST /v1/devices` z samym kluczem publicznym; relay wylicza ten sam `deviceId`; powtórzenie jest idempotentne. Bez e-maila, hasła, numeru telefonu. | `services/relay/src/devices.ts` |
| Logowanie | Każde żądanie niesie podpis nad tekstem: prefiks, metoda, URL, `challengeId`, `nonce`, skrót ciała. Wyzwanie (`POST /v1/devices/:id/challenges`, ważne 5 min) jest zużywane przy pierwszym użyciu, także przy błędzie. Każda porażka to jednolite 401. WebSocket może nieść dane w query. | `services/relay/src/auth.ts`, `packages/protocol/src/signed-text.ts` |
| Autoryzacja | Dostęp do skrzynki tylko dla dwóch urządzeń pary; obce i nieistniejące skrzynki dają to samo 403. | `services/relay/src/envelopes.ts` (`requireMember`) |
| Limit żądań | 120 na minutę na urządzenie, w pamięci, **po** uwierzytelnieniu. | `services/relay/src/rate-limit.ts` |
| Parowanie | Zaproszenie (QR/link) niesie `invitationId`, klucze publiczne A i 256-bitowy sekret. B odsyła swoje klucze zaszyfrowane kluczem z sekretu. Kod bezpieczeństwa: 6 cyfr ze skrótu obu zestawów kluczy. | `packages/crypto/src/invitation.ts`, `safety-code.ts`, `services/relay/src/invitations.ts` |
| Blokada aplikacji | PIN 6 cyfr (Argon2id, parametry INTERACTIVE, sól, porównanie w stałym czasie), 5 prób bez opóźnienia, potem 30 s, 60 s, 300 s. Licznik i `blockedUntilMs` w lokalnej bazie. Biometria opcjonalna. | `apps/mobile/src/lock/` |
| Usuwanie | „Usuń wszystkie moje dane”: rozłączenie pary, `DELETE /v1/devices/:id`, czyszczenie bazy i kluczy. | FR-SEC-04, `devices.ts` |
| Odzyskiwanie | Brak. Nowy telefon = nowa tożsamość i nowa para. | A5, R-4 |

Mocne strony, które zostają: podpis obejmuje metodę, ścieżkę i skrót ciała (brak replay na innej trasie); wyzwanie jest jednorazowe i zużywane przy porażce; jednolite 401 i 403 (brak wyroczni istnienia zasobów); `deviceId` wyprowadzone z klucza (brak kolizji i podszycia); AEAD z danymi dodatkowymi, osobne konteksty KDF; logi relaya bez treści, nagłówków, IP i zapytań (NFR-PRV-05); Caddy bez logów dostępu; porównanie PIN w stałym czasie; atomowe przyjęcie zaproszenia.

## 2. Model zagrożeń

| Aktor | Co chce | Przykład |
| --- | --- | --- |
| Sieciowy atakujący | podszyć się pod urządzenie, wyczerpać relay | wysyłanie żądań bez uwierzytelnienia |
| Złośliwy lub przejęty relay | podmienić klucze przy parowaniu, czytać metadane, zachować kopie | MITM przy parowaniu przez link |
| Osoba z dostępem do **odblokowanego** telefonu (partner, osoba z otoczenia) | odczytać dane, obejść PIN | zgadywanie PIN, cofanie zegara |
| Skradziony lub zgubiony telefon | utrzymać dostęp do kanału pary po utracie | klucze nadal ważne na relayu |
| Kod w przeglądarce (XSS, rozszerzenia) | wyciągnąć klucze | skrypt czyta IndexedDB |
| Złośliwy partner | śledzenie przez parowanie lub przejęcie konta partnera | rejestracja wielu urządzeń |

Aktywa: klucze prywatne (podpis, uzgadnianie, klucze pary), lokalna baza (dane z art. 9), klucz bazy, PIN, dostępność relaya.

Poza zakresem: forward secrecy (R-2), wiele urządzeń na konto (A9), złośliwy system operacyjny lub zrootowany telefon (zakładamy ochronę sprzętową Keychain/Keystore).

## 3. Wyniki audytu

Waga: **W** wysoka, **Ś** średnia, **N** niska. Kolumna „Issue” wskazuje pracę z §7.

| ID | Waga | Miejsce | Opis i skutek | Poprawka | Issue |
| --- | --- | --- | --- | --- | --- |
| B-01 | W | `safety-code.ts`, `invitation.ts` | Kod bezpieczeństwa ma 20 bitów i nie ma zobowiązania. Napastnik, który zna link zaproszenia i kontroluje relay, może po odebraniu kluczy B wygenerować klucze M, dające **ten sam** kod po stronie A. Pomiar: ok. 100 µs na próbę, czyli ok. 100 s na 10^6 prób (jeden rdzeń). Parowanie przez link jest więc podatne na MITM mimo porównania kodu przez rozmowę. Skan QR na miejscu (FR-PAIR-02) nie jest dotknięty. | Kod ze zobowiązaniem (commit-reveal, jak ZRTP): B zobowiązuje się do kluczy i nonce przed nonce A. Prawdopodobieństwo podszycia jednej próby ≈ 10^-6, a nieudane porównanie spala zaproszenie. | U3–U6 |
| B-02 | W | `devices.ts`, `app.ts` | `POST /v1/devices` i `POST /v1/devices/:id/challenges` nie mają żadnego limitu: limiter działa po uwierzytelnieniu i na urządzenie. Nieograniczone wiersze `devices` (bez wygasania) i `challenges` (czyszczone raz na godzinę) wyczerpują dysk i pamięć. | Limiter na IP przed uwierzytelnieniem (liczniki w pamięci, bez logów IP), `trustProxy` tylko za Caddy. Wygasanie niesparowanych urządzeń wymaga ponownej rejestracji po stronie klienta (dziś zapisany `deviceId` nie jest rejestrowany ponownie), więc jest osobną pracą (§7, U9). | U1 |
| B-03 | Ś | `rate-limit.ts` | Nieudane uwierzytelnienia nie są liczone; limit jest tylko w pamięci jednego procesu. | Limit na IP obejmuje też żądania, które potem nie przejdą uwierzytelnienia (U1). Wielu procesów relay nie ma, więc liczniki w pamięci wystarczają. | U1 |
| B-04 | Ś | `deploy/Caddyfile` | Brak CSP, `frame-ancestors`, `Permissions-Policy`, COOP. Wersja web trzyma klucze w IndexedDB, więc XSS = kradzież tożsamości. | Zweryfikowany CSP (poniżej), nagłówki, limit ciała w Caddy. | U2 |
| B-05 | Ś | `lock-state.ts`, `pin-store.ts` | Blokada liczy czas zegarem systemowym (`clock.nowMs()`), więc przestawienie daty na telefonie zdejmuje opóźnienie. Brak eskalacji po wielu porażkach. | W samym TS nie da się odróżnić przestawienia zegara od upływu czasu po zamknięciu aplikacji, więc potrzebny jest zegar monotoniczny z natywnego API (Android `elapsedRealtime`, iOS uptime). Razem z decyzją D7 (twardy limit prób niezależny od zegara). | M9, D7 |
| B-06 | N | `pin-store.ts` | Dopuszcza `000000`, `123456` i podobne. Hash PIN w bazie bez „pieprzu” z modułu sprzętowego (przy wycieku klucza bazy offline 10^6 PIN-ów w godziny). | Odrzucanie słabych PIN-ów zmienia PIN-y w wielu testach i E2E, a waga jest niska, więc razem z M9; pieprz z Keystore w M9. | M9 |
| B-07 | W (web) | `indexeddb-key-store.ts`, `indexeddb-database.ts` | Na web klucz bazy (`database-key`) leży w tym samym IndexedDB co szyfrogramy, a PIN nie chroni kryptograficznie niczego. Szyfrowanie bazy jest tam dekoracyjne. | Do czasu U7 web to tryb testowy (decyzja D6). Docelowo klucze zawinięte kluczem z WebAuthn PRF lub frazy. | D6, U7 |
| B-08 | Ś | cały system | Brak unieważnienia zgubionego telefonu poza rozłączeniem przez partnera. Zgubiony telefon z ważnymi kluczami nadal czyta skrzynkę. | Odzyskiwanie z unieważnieniem (§6). | R1–R7 |
| B-09 | N | `auth.ts` | Dane uwierzytelniające WebSocket w query (przeglądarka nie ustawia nagłówków). Sygnatura jest jednorazowa, a Caddy nie loguje. Ryzyko niskie. | Zostaje; test, że żaden komponent nie loguje zapytań (jest). | brak |
| B-10 | N | `devices.ts` | Rejestracja bez dowodu posiadania klucza prywatnego. Napastnik i tak wygeneruje własne klucze, więc dowód niczego nie chroni. | Odrzucone. | brak |

### CSP sprawdzony na zbudowanej aplikacji (U2)

Zbudowany `expo export` ma jeden zewnętrzny skrypt, jeden blok `<style>` i bibliotekę libsodium kompilowaną do WebAssembly. Zmierzone w Chromium: z poniższą polityką aplikacja startuje (ekran „Krok 1 z 9”), tworzy IndexedDB z kluczami i nie zgłasza naruszeń; bez `'wasm-unsafe-eval'` start się nie udaje (`CompileError`), więc ta dyrektywa jest wymagana i wystarczająca:

```
Content-Security-Policy: default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'
```

`connect-src 'self'` obejmuje relay na tej samej domenie (HTTP i WebSocket). Dodatkowo: `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=()` (kamera potrzebna do skanu QR), `Cross-Origin-Opener-Policy: same-origin`, `X-Frame-Options: DENY`. HSTS zostaje bez `includeSubDomains`, bo relay może stać obok innych subdomen bez TLS.

## 4. Co zostaje bez zmian

Tożsamość urządzenia i podpisy wyzwań (Ed25519, jednorazowe wyzwanie), brak kont po stronie relaya, jedna para na urządzenie, PIN 6 cyfr, wyłączone systemowe kopie zapasowe (NFR-PRV-02), brak forward secrecy w MVP.

## 5. Dlaczego nie e-mail i hasło

E-mail lub numer telefonu to dane osobowe powiązane z osobą, a relay trzymałby je obok metadanych aplikacji o cyklu i intymności; łamie to NFR-PRV-03 i wymaga przebudowy polityki prywatności, inwentarza danych i DPIA. Hasła i reset przez e-mail dodają phishing, wycieki i przejęcie konta, a w tej aplikacji przejęcie konta przez osobę bliską jest głównym zagrożeniem. Model „klucz w telefonie” jest tu bezpieczniejszy; brakuje mu tylko odzyskiwania, które projektuje §6 bez kont.

## 6. Odzyskiwanie na nowym telefonie (projekt)

### 6.1 Zasady

1. Brak kont i haseł: sekretem jest **klucz odzyskiwania**, który zna tylko osoba.
2. Relay trzyma **jedną zaszyfrowaną kopię** (ślepy magazyn); nie zna jej treści ani właściciela.
3. Przywrócenie zawsze **unieważnia stary telefon** i wymaga **ponownego sparowania** (skradziony telefon nie zachowuje dostępu do kanału pary).
4. Kopia jest **opcjonalna** i wyłączona domyślnie (jak A11), z osobną zgodą.

### 6.2 Klucz odzyskiwania

160 bitów z CSPRNG, zapis w Base32 Crockforda (32 znaki) plus 2 znaki sumy kontrolnej (z BLAKE2b), wyświetlane w grupach po 4: `XXXX-XXXX-…`. Pokazywany **raz**, z możliwością skopiowania lub zapisania; aplikacja prosi o przepisanie 3 losowych grup, żeby potwierdzić zapis. Wysoka entropia sprawia, że relay nie może go zgadywać offline; nie dopuszczamy haseł wybieranych przez użytkownika. Z klucza wyprowadzamy (osobne konteksty `crypto_kdf`): `backupId` (16 B), `encKey` (32 B, XChaCha20-Poly1305), seed pary Ed25519 `backupAuth` (do podpisów operacji na kopii).

### 6.3 Zawartość kopii

Zawiera: dane prywatne z lokalnej bazy (cykl, wpisy, obowiązki prywatne, kopie wspólnych jako prywatne, ustawienia, zapisy zgód z datą i wersją), prywatny klucz podpisu starego urządzenia (tylko do unieważnienia po przywróceniu) i identyfikator starego urządzenia. **Nie zawiera**: klucza uzgadniania, kluczy pary, danych odebranych od partnera (wskazówki, check-iny), PIN-u, tokenów push, klucza bazy. Wyciek klucza odzyskiwania nie daje więc deszyfrowania przyszłej wymiany z partnerem.

Format: wersja schematu, licznik kopii (rosnący), dopełnienie do wielokrotności 64 KiB, `XChaCha20-Poly1305` z danymi dodatkowymi `backupId ‖ wersja ‖ licznik`. Limit rozmiaru 4 MiB.

### 6.4 Relay (nowy zasób)

- `POST /v1/backups/:backupId/challenges` (limit na IP) i `PUT|GET|DELETE /v1/backups/:backupId`, podpis `backupAuth` nad tym samym tekstem co dziś (mechanizm wyzwań urządzeń z kluczem kopii zamiast klucza urządzenia).
- Pierwszy zapis rejestruje klucz publiczny `backupAuth` (zaufanie przy pierwszym użyciu), kolejne zapisy muszą być podpisane tym kluczem, a licznik musi rosnąć (relay nie cofnie kopii zapisem wstecznym).
- Wygasanie: 12 miesięcy bez zapisu (D4), usuwane też przez „Usuń wszystkie moje dane”. Limity: rozmiar, liczba kopii na IP na dobę, sufit globalny; bez logowania IP.
- Odczyt wymaga podpisu, więc kopii nie da się pobierać anonimowo.

### 6.5 Przywracanie na nowym telefonie („Mam kopię”)

1. Onboarding: „Mam kopię” → wpisanie klucza (sprawdzenie sumy) → wyprowadzenie `backupId` i kluczy → pobranie kopii z podpisem → odszyfrowanie i sprawdzenie wersji. Ekran pokazuje datę kopii.
2. Atomowy import danych prywatnych do świeżej bazy; **nowa** tożsamość urządzenia i **nowy** PIN.
3. Unieważnienie: nowy telefon podpisuje starym kluczem podpisu z kopii i wywołuje `DELETE /v1/devices/:staryId` (zamyka skrzynkę pary, partner dostaje neutralne „Para została rozłączona”, FR-PAIR-07). Przy braku sieci operacja czeka i jest ponawiana.
4. Ponowne sparowanie (nowe zaproszenie, nowy kod bezpieczeństwa, zgody od nowa, FR-PAIR-08). Wspólne obowiązki wracają z telefonu partnera po ponownym połączeniu (FR-PAIR-04).
5. Stary telefon po odzyskaniu łączności widzi zamkniętą skrzynkę i niszczy klucze pary jak przy rozłączeniu.

### 6.6 Utrata telefonu bez kopii

Zostaje jedyny awaryjny wyłącznik: partner rozłącza parę (FR-PAIR-07). Ekran „Utraciłem telefon” podpowiada to partnerowi i wyjaśnia, że bez klucza odzyskiwania dane prywatne przepadają (R-4 bez zmian dla osób, które nie włączyły kopii).

### 6.7 Zagrożenia i ograniczenia

| Zagrożenie | Odpowiedź |
| --- | --- |
| Przejęcie relaya | Widzi szyfrogram, rozmiar (po dopełnieniu), czas zapisu; brak kluczy. Nie ma szans na offline brute force (160 bitów). |
| Cofnięcie kopii przez relay | Licznik rośnie; nowy telefon pokazuje datę kopii i prosi o potwierdzenie. Ograniczenie: pierwszy odczyt na nowym telefonie nie zna licznika. |
| Wyciek klucza odzyskiwania | Pełny dostęp do prywatnej kopii. Odpowiedź: rotacja klucza (nowa kopia pod nowym kluczem i usunięcie starej), jasna informacja w UI, że klucz to „hasło do sejfu”. |
| Anonimowe tworzenie kopii wyczerpuje dysk | Limity rozmiaru, IP, sufit globalny, wygasanie; ryzyko znane i monitorowane. |
| Osoba bliska ma dostęp do klucza zapisanego w notatkach | UX: podpowiedź zapisu w menedżerze haseł lub na papierze; opcja usunięcia kopii jednym ruchem. |
| Zgubiony stary telefon czyta pamięć | Dane na telefonie chroni PIN i OS; unieważnienie zamyka kanał pary (§6.5 pkt 3). |

### 6.8 Później (R8, opcjonalnie)

„Przenieś na nowy telefon”, gdy stary telefon działa: przeniesienie kluczy pary jednorazowym kodem QR, bez ponownego parowania, z wyczyszczeniem starego telefonu. Wygodniejsze, ale to osobny protokół; poza obecnym zakresem.

## 7. Podział na issues

Kolejność pracy zależy od zmian spec i od decyzji z §8. Limit: ok. 10 plików i ok. 600 linii na PR. Issues z fazy 1 nie zmieniają spec i startują od razu.

**Faza 1: utwardzenie bez zmiany spec (start od razu)**

- **U1** Relay: limit żądań na IP przed uwierzytelnieniem dla rejestracji i wyzwań, `trustProxy` za Caddy (B-02, B-03). Dotyka `services/relay/**` (high-impact, plan wymaga akceptacji).
- **U2** Nagłówki bezpieczeństwa i CSP w `deploy/Caddyfile`, test nagłówków i sprawdzenie braku skryptów inline w `check-web-build.mjs` (B-04).

**Faza 2: kod bezpieczeństwa ze zobowiązaniem (po decyzji D2)**

- **U3** Spec i dokumenty: FR-PAIR-02, §7.3 (kod ze zobowiązaniem).
- **U4** `packages/crypto` + `packages/protocol`: zobowiązanie, nonce, nowy kod (wersja 2 kodu).
- **U5** Relay: przechowywanie zobowiązania i nonce w zaproszeniu.
- **U6** Klient: przepływ parowania (kolejne kroki, komunikaty), testy i E2E.

**Faza 3: odzyskiwanie (po decyzjach D1, D3–D5)**

- **R0** Spec i dokumenty: A5, R-4, §7.3/§7.5, nowe FR-REC, NFR-PRV-03, inwentarz danych, DPIA, polityka prywatności, rejestr czynności, lista kontrolna wydania.
- **R1** `packages/crypto`: klucz odzyskiwania (kodowanie, suma), wyprowadzenia, zapieczętowanie i otwarcie kopii.
- **R2** Protokół i relay: `/v1/backups` (migracja, magazyn, podpisy, limity, wygasanie).
- **R3** Klient: migawka i przywracanie danych prywatnych (serializacja, import atomowy).
- **R4** Klient: usługa kopii (zgoda, harmonogram, klient relaya).
- **R5** UI: ustawienia „Kopia i odzyskiwanie”, pokazanie klucza i potwierdzenie.
- **R6** Przywracanie w onboardingu, unieważnienie starego telefonu i ponowne parowanie.
- **R7** E2E i testy prywatności (kopia bez wycieków, atak cofnięcia, unieważnienie).
- **U7** Web: zawinięcie kluczy kluczem z WebAuthn PRF lub frazą (po decyzji D6).

**Odłożone**

- **U9** Wygasanie niesparowanych urządzeń na relayu: wymaga, żeby klient po 401/404 rejestrował urządzenie ponownie (dziś `identity.ts` rejestruje raz). Po U1 waga niska.
- **M9** Zegar monotoniczny blokady PIN i pieprz PIN z Keystore/Secure Enclave (B-05, B-06); odrzucanie słabych PIN-ów razem z poprawką testów i E2E.

## 8. Decyzje do akceptacji

Rekomendacja pierwsza w każdym punkcie; wszystkie stany czekają na właściciela.

- **D1 Gdzie trzymać kopię.** Rekomendacja: ślepy magazyn na relayu (§6.4) plus opcjonalny eksport pliku w tym samym formacie. Alternatywa: tylko plik (nic nowego na relayu, ale większość osób nie zrobi regularnej kopii).
- **D2 Kod bezpieczeństwa.** Rekomendacja: zobowiązanie (commit-reveal), 6 cyfr bez zmiany wyglądu, jedna dodatkowa runda w tle. Alternatywa: długi kod (8 słów, 88 bitów) bez zmian w protokole, ale gorsza obsługa przy porównaniu przez telefon.
- **D3 Domyślnie i zgoda.** Rekomendacja: kopia wyłączona, osobna zgoda z opisem, podpowiedź po sparowaniu.
- **D4 Wygasanie kopii.** Rekomendacja: 12 miesięcy bez zapisu; zapis co najwyżej raz na dobę przy zmianach.
- **D5 Po utracie telefonu.** Rekomendacja: odzyskanie danych prywatnych z ponownym sparowaniem (§6.5), nie przywracanie kluczy pary.
- **D6 Wersja web.** Rekomendacja: do czasu U7 tryb testowy bez prawdziwych danych, z komunikatem w UI (osobny issue po decyzji).
- **D7 Blokada PIN po wielu porażkach.** Rekomendacja: po 30 porażkach z rzędu PIN przestaje działać, zostaje biometria albo reset aplikacji (FR-SEC-06). Twardy limit nie zależy od zegara, ale pozwala osobie z dostępem do telefonu zablokować PIN właścicielowi (dane nie giną).

## 9. Poza zakresem

Forward secrecy i rotacja kluczy pary (R-2), wiele urządzeń na konto (A9), konta z e-mailem i hasłem, przeniesienie na nowy telefon bez ponownego parowania (§6.8), natywne mechanizmy sprzętowe (M9: Keychain/Keystore, pieprz PIN).
