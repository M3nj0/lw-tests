# Establish the Vite project template

The maintainer requested a reusable starting point for Vite projects. The template provided a minimal TypeScript app, an ignored scratch directory and documentation checks. It adapted the [LWIE contribution workflow](https://github.com/ddonofrio/lwie/blob/main/DEVELOPMENT.md) and [investigation journal](https://github.com/ddonofrio/lwie/issues/22), including design by the most capable available model and peer review of each pull request.

The [development guide](../../DEVELOPMENT.md) held the shared workflow, and the [documentation guide](../../docs/DEVELOPMENT.md) explained where new rules and records belonged.

Validation used `npm ci`, `npm test` and `npm run build`. Both documentation checks passed, and the Vite development server displayed the starter in Chrome.
