# Developing Street Rod Boadilla

Read the [project rules](AGENTS.md) and the [repository index](README.md). Use Node.js 24 and npm. Run `npm ci` to install the locked dependencies, `npm run dev` for local development and `npm run preview` to serve an existing production build.

## Local workspace

Use the root `.tmp/` freely for temporary scripts, screenshots, downloads, logs and other scratch files. Git ignores the entire directory. Keep source code, fixtures required by tests and durable documentation in their tracked project folders. Store credentials in local environment variables or ignored `.env.local` files. Vite exposes `VITE_` variables to the browser, so use them only for public configuration.

## Checks

| Scope | Command |
| --- | --- |
| Focused documentation test | `node --test tests/docs.test.mjs` |
| Local tests | `npm test` |
| Type checking | `npm run check` |
| Type checking and production bundle | `npm run build` |

Verify browser-facing changes using the normal entry point. Record the browser and relevant environment. Check the production preview when changing assets, paths or bundling.

## One change at a time

1. Read the relevant guides. Define the problem, expected behavior, affected interfaces, risks and acceptance criteria. For an investigation, search the [journal](.agents/investigations/README.md) and open or continue its entry before implementation.
2. Run the focused failing test for a behavior change. For an editorial change, specify how to verify the result.
3. Implement the smallest reviewable change. Run the focused and relevant project checks. Report commands, actual results and reasons for pending checks.
4. Update the [current documentation](docs/DEVELOPMENT.md), the affected folder's index and a [dated development note](.agents/notes/README.md). Review the diff for scope, links and temporary files.
5. Use one independently reviewable change per pull request, a short imperative title and the [pull request template](.github/PULL_REQUEST_TEMPLATE.md). Merge after the required checks and review pass and the maintainer authorizes it.

## Design, implementation and review

1. The most capable model available designs each feature and writes its GitHub ticket. The ticket captures the chosen design, scope, acceptance criteria, risks and open decisions. Select the model by its reasoning capability for the task as model offerings change.
2. A general-purpose model implements the approved design, writes the tests and documentation, runs the checks and opens the pull request within the authorized scope.
3. Return the pull request to the same model that designed the feature. It checks the implementation and evidence against the ticket and approves the design or requests changes.
4. Every pull request gets peer review, including changes without a prior design ticket. The maintainer can provide that review. When the maintainer is unavailable, the most capable available model reviews. Record actual reviewers, approvals and pending handoffs.

## Commit attribution

Credit the designer as the Git author. Use the human designer's configured identity or the designing agent's actual identity. Attribute implementing agents and other contributors with `Co-authored-by: Name <email>` trailers. Preserve attribution when squashing.

## Releases

Follow Semantic Versioning once there is a public contract. On explicit release approval, verify the release build and document the version, checks and known limitations with the tag and release notes.
