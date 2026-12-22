# Developing Boadilla 28660

Read the [standing rules](AGENTS.md). Use Node.js 24 and install the locked dependencies with `npm ci`. Start the SPA with `npm run dev`. Use `npm run preview` to serve a production build.

## Make one change

1. Name a test as a sentence describing the desired behavior. Run it and check why it fails. Use the public interface for browser tests.
2. Implement the smallest focused change that passes the test. Keep unrelated work separate.
3. Run the focused file, then the [project checks](AGENTS.md#checks). Follow any additional instructions for the folder you touched.
4. Update the module README, the [user guide](docs/DEVELOPMENT.md) for user-facing behavior and the [log](.agents/notes/README.md). Link new indexes one level down the README tree. Describe each folder's contents, layout and how to add an item. Keep commands and tests in the adjacent DEVELOPMENT.md.
5. Review the diff for scope, temporary diagnostics, obsolete code and scratch files. Verify commands and relative links.

## Describe the change

Use one commit per pull request. Give both the same imperative title, starting with a capital and using at most 70 characters. Describe the behavior. Omit prefixes, issue numbers and terminal punctuation.

Use the following four sections in order in the message body and pull request. Use complete sentences and write “None.” for an empty section.

- **Problem** explains who needs the change and how to reproduce the issue.
- **Change** describes the result and the files that implement it.
- **Tests** identifies the tests added, the actual commands and their results.
- **Notes** identifies review risks, intentional omissions and follow-up work.
