# Parapka na Androidzie

Wersja testowa 0.1.0, identyfikator `pl.parapka.app`. Aplikacja działa w pionie na telefonach od Androida 10 (API 29). Domyślne APK jest przeznaczone dla procesorów ARM64. Do prób używaj fikcyjnych danych. Wersja lokalna korzysta z klucza testowego.

## Instalacja i pierwsze uruchomienie

1. Skopiuj APK na telefon, otwórz plik i potwierdź instalację. Jeśli Android poprosi o zezwolenie na instalację z tego źródła, po instalacji możesz je wyłączyć. Alternatywnie użyj `adb install -r ścieżka/do/aplikacji.apk`.
2. Otwórz Parapkę i utwórz swój profil. Możesz korzystać z planera i prywatnych wpisów bez konta partnera oraz bez serwera. Dane pozostają na urządzeniu.
3. Po ustawieniu sześciocyfrowego PIN-u możesz włączyć biometrię w ustawieniach, jeśli na telefonie skonfigurowano silne uwierzytelnianie biometryczne. Zachowaj PIN na wypadek zmiany odcisków palców.
4. Odinstalowanie usuwa lokalne dane. Kopia systemowa Androida jest wyłączona. Opcjonalna, szyfrowana kopia Parapki wymaga serwera i osobnego klucza odzyskiwania.

## Dwa telefony i lokalny serwer

Parowanie, synchronizacja i kopie wymagają wspólnego serwera. W kompilacji domyślnej adres `http://localhost:3000` oznacza telefon. Do testu po USB potrzebujesz Node.js 22, Android Platform Tools i debugowania USB włączonego na czas testu. W katalogu głównym repozytorium wykonaj raz `npm ci`, potem uruchom serwer.

```sh
HOST=127.0.0.1 PORT=3000 RELAY_DB_PATH=:memory: npm run dev -w @parapka/relay
```

Ten wariant serwera traci zawartość po zatrzymaniu procesu. Do testu odzyskiwania pozostaw go uruchomionego. W drugim terminalu odczytaj numery urządzeń i podstaw je w poleceniach.

```sh
adb devices
adb -s NUMER_A reverse tcp:3000 tcp:3000
adb -s NUMER_B reverse tcp:3000 tcp:3000
```

Na pierwszym telefonie utwórz zaproszenie w ustawieniach. Na drugim wybierz dołączenie do pary, zeskanuj QR lub wklej link i potwierdź. Porównajcie kody na obu ekranach, zanim zaakceptujecie połączenie. Po ponownym podłączeniu kabli powtórz przekierowania. Po teście wyłącz debugowanie USB.

Aby korzystać z serwera przez internet, przed budowaniem ustaw `EXPO_PUBLIC_RELAY_URL` na adres HTTPS działającego relaya, np. `https://relay.example.org`. Wymagany jest też WebSocket przez TLS. Adres jest zapisany w aplikacji, więc po zmianie trzeba przebudować pakiet JS. Nie umieszczaj w nim sekretów. Sieć Androida zezwala na HTTP wyłącznie dla `localhost` i `127.0.0.1`.

## Budowanie

Wymagane są Node.js z [.nvmrc](../.nvmrc), JDK 21, narzędzia JDK 17 dla Gradle, Android SDK z ustawionym `ANDROID_HOME`, Platform Tools, platforma API 37, Build Tools 37.0.0, NDK 27.1.12297006 i CMake 3.22.1. Gradle pobiera artefakty m.in. z Google Maven, Maven Central i repo.reactnative.dev. Polecenia zakładają powłokę Linux lub macOS.

```sh
npm ci
npm run android:apk -w @parapka/mobile
adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

Skrypt generuje projekt Androida i buduje samodzielny pakiet bez Metro. Do programowania z Metro użyj `npm run android -w @parapka/mobile`. Na urządzeniu USB możesz przekierować port przez `adb reverse tcp:8081 tcp:8081`. Zmiany wtyczek lub konfiguracji natywnej wprowadzaj w `apps/mobile/app.json`, `with-android-privacy.js` i `modules/`. Katalog `apps/mobile/android/` jest generowany. Własny moduł libsodium i SQLCipher wymagają natywnej kompilacji. Expo Go ich nie zawiera.

Aby zbudować APK dla emulatora x86_64, wykonaj `npm run android:prebuild -w @parapka/mobile`, przejdź do `apps/mobile/android` i uruchom `NODE_ENV=production ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64`.

## Kontrola przed wydaniem

- Sprawdź zapis profilu po ponownym otwarciu, blokadę po powrocie z tła, biometrię z anulowaniem, ochronę podglądu ostatnich aplikacji i zachowanie po odmowie dostępu do aparatu.
- Na dwóch urządzeniach sprawdź wymianę zaproszeń, niezależne zgody, synchronizację wspólnego obowiązku, rozłączenie i odzyskanie kopii. Link `parapka://app/pair#…` zawiera poufną część. Nie zapisuj go w logach. Przed rozpowszechnianiem skonfiguruj zweryfikowane Android App Links dla własnej domeny.
- Powiadomienia lokalne bazują na sprawdzaniu przypomnień przy otwartej aplikacji i po powrocie do niej. Dostarczanie po zamknięciu procesu wymaga dalszej integracji FCM z serwerem.
- Przed Google Play skonfiguruj docelowy serwer HTTPS i podpis wydawcy, zwiększ numer wersji, zbuduj AAB oraz przejdź [listę kontrolną](release-checklist.md). Wygenerowany przez Expo wariant `release` domyślnie korzysta z podpisu testowego.
