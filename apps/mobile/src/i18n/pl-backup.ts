export const plBackup = {
  title: "Kopia i odzyskiwanie",
  intro:
    "Kopia zapasowa jest opcjonalna i domyślnie wyłączona. Bez niej dane prywatne przepadają, jeśli stracisz telefon.",
  enable: "Włącz kopię",
  enabled: "Kopia jest włączona.",
  cancel: "Anuluj",
  back: "Wstecz",
  failed: "Nie udało się. Spróbuj jeszcze raz.",
  failedTitle: "Kopia nie została włączona",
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
    entry: "Mam kopię",
    entryHint:
      "Masz już klucz odzyskiwania z poprzedniego telefonu? Przywróć dane z kopii.",
    title: "Przywróć dane z kopii",
    lead: "Wpisz klucz odzyskiwania, który zapisałeś przy włączaniu kopii.",
    keyLabel: "Klucz odzyskiwania",
    search: "Szukaj kopii",
    searching: "Szukanie…",
    back: "Wstecz",
    found: "Znaleziono kopię z {time}.",
    replaceNote: "Dane z kopii zostaną wczytane na ten telefon.",
    pinLead: "Ustaw nowy PIN na tym telefonie. PIN nie jest częścią kopii.",
    setPin: "Ustaw PIN i przywróć",
    skipPin: "Przywróć bez PIN-u",
    working: "Przywracanie…",
    finishFailed: "Nie udało się przywrócić danych.",
    retry: "Spróbuj jeszcze raz",
    done: {
      title: "Dane zostały przywrócone",
      text: "Twoje dane prywatne są już na tym telefonie. Stary telefon zostanie unieważniony, gdy tylko aplikacja połączy się z serwerem.",
      pair: "Jeśli byłeś w parze, połącz się z partnerem jeszcze raz: to nowe parowanie, z nowymi kluczami i zgodami. Wspólne obowiązki wrócą po sparowaniu.",
      notAdopted:
        "Kopia nie została jeszcze podłączona do tego telefonu. Włącz ją w ustawieniach, żeby kolejne kopie powstawały same.",
      close: "Przejdź do aplikacji",
    },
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
  remove: {
    action: "Usuń kopię",
    confirm:
      "Usuniemy kopię z serwera i klucze kopii z tego telefonu. Dotychczasowy klucz odzyskiwania przestanie działać, a po utracie telefonu danych prywatnych nie da się odzyskać.",
    confirmAction: "Tak, usuń kopię",
    working: "Usuwanie…",
    offline:
      "Nie udało się połączyć z serwerem, więc kopia nie została usunięta. Spróbuj jeszcze raz, gdy będziesz online.",
    failed: "Nie udało się usunąć kopii. Spróbuj jeszcze raz.",
  },
  rotate: {
    action: "Zmień klucz odzyskiwania",
    lead: "Utworzymy nowy klucz i nową kopię, a starą usuniemy. Dotychczasowy klucz przestanie działać.",
    start: "Utwórz nowy klucz",
    submit: "Zmień klucz",
    working: "Zmienianie klucza…",
    doneTitle: "Klucz został zmieniony",
    doneText:
      "Nowa kopia jest już na serwerze, a dotychczasowy klucz przestał działać. Zapisz nowy klucz w bezpiecznym miejscu.",
    failedTitle: "Klucz nie został zmieniony",
    failed:
      "Nie udało się zmienić klucza. Dotychczasowy klucz nadal działa, a nowo pokazany klucz nie jest ważny. Spróbuj jeszcze raz.",
  },
  lost: {
    action: "Utraciłem telefon",
    title: "Utraciłem telefon",
    withKey:
      "Jeśli masz klucz odzyskiwania, zainstaluj Parapkę na nowym telefonie i wybierz „Mam kopię” na pierwszym ekranie. Dane prywatne wrócą, a stary telefon zostanie unieważniony.",
    noKey:
      "Bez klucza odzyskiwania dane prywatne przepadają: nikt, także my, nie może ich odczytać.",
    partner:
      "Jeśli ktoś mógł wejść w posiadanie telefonu, poproś partnera, żeby rozłączył parę w swoich ustawieniach. To awaryjny wyłącznik: zamyka skrzynkę pary, więc telefon przestaje z nią wymieniać dane.",
    close: "Zamknij",
  },
  nudge: {
    text: "Dane prywatne są tylko na tym telefonie. Chcesz je zabezpieczyć na wypadek jego utraty? Kopia jest opcjonalna i zaszyfrowana kluczem, który znasz tylko Ty.",
    enable: "Włącz kopię",
    later: "Nie teraz",
  },
};
