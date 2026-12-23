# Vite Project Template

A minimal Vite and TypeScript starter with project rules, a development workflow and durable records for changes and investigations.

[Project rules](AGENTS.md) · [Development](DEVELOPMENT.md)

## Start the template

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Run `npm run build` to generate `dist/` and `npm run preview` to verify that build locally. Installation creates the ignored `.tmp/` scratch directory.

## Start a project from this template

Copy the tracked contents of this directory, including hidden files, into the new project root. Set the project name in `package.json`, update the HTML page title and replace this README with the project overview. Run `npm install --package-lock-only` to refresh the lockfile after changing the package name or dependencies. Then run `npm ci`, `npm test` and `npm run build`.

## Project map

- [Source](src/README.md) explains the browser entry point.
- [Documentation](docs/README.md) holds current guides and architecture decisions.
- [Tests](tests/README.md) documents the test suite.
- [Project records](.agents/README.md) links to the change log and investigations.
- [Pull request template](.github/PULL_REQUEST_TEMPLATE.md) records review and validation evidence.
