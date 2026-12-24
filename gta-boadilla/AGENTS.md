# AGENTS.md

Follow these rules for Boadilla 28660. They adapt [LittleWhale's project rules](https://github.com/ddonofrio/LittleWhale/tree/main/boards/littlewhale/rules) and its [documentation conventions](https://github.com/ddonofrio/LittleWhale/blob/main/DEVELOPMENT.md) to this map. Start at the [repository index](README.md) and read [DEVELOPMENT.md](DEVELOPMENT.md) before editing.

## Code

- Keep each change focused on one behavior. Leave unrelated refactors, file moves and formatting for separate work.
- Write a test that demonstrates the behavior first. Confirm the failure, make the smallest change that passes, run the focused test and then the full suite. Never weaken or remove a test to make the suite pass.
- Write code, comments, documentation, development records and commit messages in English. Use Spanish for the visitor interface and preserve local place names.
- Preserve upstream licenses, notices and data attribution. Keep data attribution in the [asset index](public/README.md) and the on-demand credits dialog, never as a label over the map or game view. Regenerate derived maps with their source scripts. Keep generated output and its inputs in agreement.
- Keep one change per commit and per pull request. Use a short imperative title and the Problem, Change, Tests and Notes sections described in [DEVELOPMENT.md](DEVELOPMENT.md).

## Documentation

- Update affected READMEs and the relevant [user guide](docs/README.md) page in the same change as any visible behavior, control or default. Describe what works today.
- Add a [development log](.agents/notes/README.md) entry in the same change for each behavior, structure or tooling change. Use a dated file, a title and a few past-tense sentences with links to the code.
- Maintain a tree of short READMEs. Link each child README from its immediate parent. Explain a simple leaf folder in its parent. Keep folder-specific development rules in a DEVELOPMENT.md linked near the top of the adjacent README. Update both sides of any move.
- Check commands, links and examples before finishing. Keep the table below current when a runner changes.

## Checks

| Scope | Command |
| --- | --- |
| One test file | `node --test tests/map.test.mjs` |
| Unit tests and data checks | `npm test` |
| Browser tests | `npm run test:e2e` |
| Type checks and production bundle | `npm run build` |
