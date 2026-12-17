# Parapka 0.1.0 na Androida

Kod źródłowy pochodzi z [commitu 284bbac](https://github.com/devTomaszStoklosa/Parapka/commit/284bbac806d76d967b7a73c8b8ec8c45b2fd5198).

Wersja do testów na danych fikcyjnych. Pakiet `pl.parapka.app` ma podpis testowy. Wymaga Androida 10 lub nowszego.

- **arm64** jest przeznaczony dla telefonów. Wymaga sprawdzenia na fizycznym urządzeniu.
- **x86_64** jest przeznaczony dla emulatora. Na Androidzie 14 sprawdzono dziewięć kroków konfiguracji i przejście do ekranu „Dziś”.
- Pliki `.sha256` umożliwiają sprawdzenie integralności pobranych APK.

Funkcje prywatne działają offline. Parowanie, synchronizacja i odzyskiwanie wymagają wspólnego serwera. Oba warianty korzystają z lokalnego serwera przez `adb reverse tcp:3000 tcp:3000`. Szczegóły opisano w `docs/android.md`. Powiadomienia FCM po zamknięciu aplikacji pozostają do wdrożenia.
