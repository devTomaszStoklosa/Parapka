export const plBackup = {
  title: "Kopia i odzyskiwanie",
  intro:
    "Kopia zapasowa jest opcjonalna i domyślnie wyłączona. Bez niej dane prywatne przepadają, jeśli stracisz telefon.",
  enable: "Włącz kopię",
  enabled: "Kopia jest włączona.",
  cancel: "Anuluj",
  back: "Wstecz",
  failed: "Nie udało się. Spróbuj jeszcze raz.",
  consent: {
    title: "Zanim włączysz kopię",
    encrypted:
      "Kopia jest zaszyfrowana kluczem, który znasz tylko Ty. Aplikacja nie zapisuje tego klucza.",
    blind:
      "Serwer trzyma kopię „na ślepo”: nie może jej odczytać ani nikomu pokazać.",
    lost: "Jeśli zgubisz klucz, nikt nie odzyska Twoich danych: ani my, ani serwer.",
    off: "Gdy wyłączysz kopię, usuniemy ją z serwera.",
    agree: "Rozumiem, dalej",
  },
  key: {
    title: "Twój klucz odzyskiwania",
    once: "Pokazujemy go tylko teraz i tylko raz. Zapisz go w bezpiecznym miejscu poza telefonem, najlepiej na papierze. Nie wysyłaj go nikomu.",
    saveFile: "Zapisz do pliku",
    share: "Skopiuj lub udostępnij",
    saved: "Zapisałem klucz",
    fileName: "parapka-klucz-odzyskiwania.txt",
  },
  confirm: {
    title: "Sprawdźmy, czy masz klucz",
    lead: "Przepisz trzy wskazane grupy znaków z klucza.",
    group: "Grupa {number}",
    wrong: "To nie zgadza się z kluczem. Sprawdź i spróbuj jeszcze raz.",
    submit: "Włącz kopię",
    working: "Włączanie…",
  },
  done: {
    title: "Kopia jest włączona",
    text: "Pierwsza kopia jest już na serwerze. Kolejne powstają same, najwyżej raz na dobę.",
    pending:
      "Kopia jest włączona, ale pierwszej kopii nie udało się teraz zapisać. Spróbujemy ponownie automatycznie.",
    close: "Zamknij",
  },
  restore: {
    title: "Przywróć dane z kopii",
    lead: "Wpisz klucz odzyskiwania, który zapisałeś przy włączaniu kopii.",
    keyLabel: "Klucz odzyskiwania",
    search: "Szukaj kopii",
    searching: "Szukanie…",
    back: "Wstecz",
    errors: {
      "invalid-key":
        "Ten klucz jest niepoprawny. Sprawdź, czy przepisałeś go bez błędu.",
      "not-found":
        "Nie ma kopii dla tego klucza. Mogła zostać usunięta albo wygasnąć.",
      offline: "Nie udało się połączyć z serwerem. Spróbuj jeszcze raz.",
      damaged: "Kopia jest uszkodzona i nie da się jej otworzyć.",
      failed: "Nie udało się pobrać kopii. Spróbuj jeszcze raz.",
    },
  },
  status: {
    last: "Ostatnia kopia: {time}",
    never: "Pierwsza kopia jeszcze nie powstała.",
    stale:
      "Ostatnia kopia jest starsza niż tydzień. Sprawdź połączenie z internetem.",
    failure: {
      offline: "Ostatnia próba nie powiodła się: brak połączenia.",
      "too-large": "Ostatnia próba nie powiodła się: kopia jest za duża.",
      "rate-limited":
        "Ostatnia próba nie powiodła się: serwer prosi o chwilę przerwy.",
      failed: "Ostatnia próba nie powiodła się.",
    },
    pendingDeletion:
      "Poprzednia kopia zostanie usunięta z serwera, gdy wróci połączenie.",
    now: "Utwórz kopię teraz",
    working: "Tworzenie kopii…",
    nowDone: "Kopia została zapisana.",
  },
};
