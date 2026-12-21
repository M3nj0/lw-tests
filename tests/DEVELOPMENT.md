# Run and extend the checks

Follow the [project process](../DEVELOPMENT.md). Run commands in the project root after `npm ci`. Node.js 24 runs the TypeScript imports in the unit tests directly.

| Check | Command |
| --- | --- |
| One local suite | `node --test tests/map.test.mjs` |
| All local suites | `npm test` |
| Browser journeys | `npm run test:e2e` |
| One browser journey | `npm run test:e2e -- -g "touch mode"` |

Use `*.test.mjs` for Node tests and `*.e2e.mjs` for Playwright. [Playwright](../playwright.config.ts) uses installed Google Chrome and starts or reuses the Vite server on port 28660. To use the bundled browser, run `npx playwright install chromium` and set `BROWSER_CHANNEL=chromium`.

To test a production bundle, run `npm run build` and `npm run preview -- --host 127.0.0.1 --port 28661 --strictPort`. In another terminal, run `E2E_BASE_URL=http://127.0.0.1:28661 npm run test:e2e`. When the base URL is provided Playwright uses that server directly.
