# End-to-end tests

Playwright drives the web build of the app in two browser contexts (two
people, two IndexedDBs) against a local relay. These tests run outside the
pipeline gates.

One command from the repository root:

```
npm run e2e
```

Playwright starts the relay on port 3100 (in-memory database, so every run
starts clean) and builds `apps/mobile` for the web with the relay address, then
serves `apps/mobile/dist` on port 8100 with a fallback to `index.html`
(`e2e/serve-web.ts`). The first start builds the web app and can take minutes.
Locally, running servers on these ports are reused; in CI (`CI` set) they are
always started.

Chromium must be installed once: `npx playwright install chromium`. When the
browser is already installed (`PLAYWRIGHT_BROWSERS_PATH`, with the revision that
matches the pinned `@playwright/test` 1.63.0), no installation is needed.
`npm run e2e -- --trace off` turns off trace recording. The
tests use the new headless mode (`channel: "chromium"`) and grant the clipboard
and notification permissions, so the invitation link is read from the clipboard.

`npx playwright test --list` lists the scenarios without a browser. Traces of
failed tests land in `test-results/`, the HTML report in `playwright-report/`.

Helpers in `e2e/support/app.ts` (`newUser`, `onboard`, `addChore`, `pair`) give each test its
own contexts and pair, so tests do not depend on the relay state.

`e2e/detail-hints.spec.ts` runs the detailed cycle hints scenario at 390 and 320 px (helpers in `e2e/support/cycle.ts`).

`e2e/recovery.spec.ts` runs the recovery on a new phone: backup, restore, revocation of the old phone and re-pairing, the privacy of the backup requests, a wrong key, and deleting or changing the key. Its helpers in `e2e/support/backup.ts` (`enableBackup`, `rotateKey`, `backupNow`, `restoreOnNewPhone`, `finishRestore`) drive the "Kopia i odzyskiwanie" section and the "Mam kopię" entry of onboarding.

The web server of the e2e (`e2e/serve-web.ts`) sends the headers of `deploy/Caddyfile` (without HSTS), so the sources of scripts and connections must fit the production CSP.

## In the pipeline sandbox

The `tsx` CLI opens an IPC socket in a `tsx-<uid>` directory under the
temporary directory, and the sandbox of the pipeline developer does not allow
`listen` there, so the servers did not start. The `dev` script of the relay and
the web server command in `playwright.config.ts` therefore run
`node --import tsx ...`, which loads TypeScript without that socket. The
production `start` script is unchanged.
