---
name: playwright-best-practices
description: Use when writing or debugging Playwright e2e tests for the Takt web app (React SPA + NestJS API) in @takt/e2e. Covers locators, assertions and waiting, fixtures and hooks, authentication, test data, API mocking, and fixing flaky tests.
license: MIT
metadata:
  author: currents.dev
  version: "1.2"
  upstream: https://github.com/currents-dev/playwright-best-practices-skill
  upstream-commit: 0b75b5835a87de1fdd202ba965f3bc5a27738fdf
---

# Playwright Best Practices

Guidance for writing, debugging, and maintaining Playwright e2e tests in `@takt/e2e` (tests in `e2e/tests`, config in `e2e/playwright.config.ts`). Local runs only, Chromium only. Shared setup uses fixtures, not Page Objects.

## Activity-Based Reference Guide

### Writing New Tests

| Activity                          | Reference Files                                                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **Writing E2E tests**             | [test-suite-structure.md](core/test-suite-structure.md), [locators.md](core/locators.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Writing API tests**             | [api-testing.md](testing-patterns/api-testing.md), [test-suite-structure.md](core/test-suite-structure.md)                                    |
| **Setting up test data/fixtures** | [fixtures-hooks.md](core/fixtures-hooks.md), [test-data.md](core/test-data.md)                                                                |
| **Handling authentication**       | [authentication.md](advanced/authentication.md), [authentication-flows.md](advanced/authentication-flows.md)                                  |
| **Testing date/time features**    | [clock-mocking.md](advanced/clock-mocking.md)                                                                                                 |
| **Testing file upload/download**  | [file-upload-download.md](testing-patterns/file-upload-download.md)                                                                           |
| **Testing forms/validation**      | [forms-validation.md](testing-patterns/forms-validation.md)                                                                                   |
| **Testing drag and drop**         | [drag-drop.md](testing-patterns/drag-drop.md)                                                                                                 |
| **Testing accessibility**         | [accessibility.md](testing-patterns/accessibility.md)                                                                                         |
| **Using test annotations**        | [annotations.md](core/annotations.md)                                                                                                         |
| **Using test tags**               | [test-tags.md](core/test-tags.md)                                                                                                             |
| **Multi-tab/popup flows**         | [multi-context.md](advanced/multi-context.md)                                                                                                 |

### Debugging & Troubleshooting

| Activity                                          | Reference Files                                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Debugging test failures**                       | [debugging.md](debugging/debugging.md), [assertions-waiting.md](core/assertions-waiting.md)             |
| **Fixing flaky tests**                            | [flaky-tests.md](debugging/flaky-tests.md), [debugging.md](debugging/debugging.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Debugging flaky parallel runs**                 | [flaky-tests.md](debugging/flaky-tests.md), [fixtures-hooks.md](core/fixtures-hooks.md)                 |
| **Ensuring test isolation / avoiding state leak** | [flaky-tests.md](debugging/flaky-tests.md), [fixtures-hooks.md](core/fixtures-hooks.md)                 |
| **Fixing selector issues**                        | [locators.md](core/locators.md), [debugging.md](debugging/debugging.md)                                 |
| **Investigating timeout issues**                  | [assertions-waiting.md](core/assertions-waiting.md), [debugging.md](debugging/debugging.md)             |
| **Using trace viewer**                            | [debugging.md](debugging/debugging.md)                                                                  |
| **Debugging race conditions**                     | [flaky-tests.md](debugging/flaky-tests.md), [debugging.md](debugging/debugging.md), [assertions-waiting.md](core/assertions-waiting.md) |
| **Debugging console/JS errors**                   | [console-errors.md](debugging/console-errors.md), [debugging.md](debugging/debugging.md)                |

### Error & Edge Case Testing

| Activity                       | Reference Files                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------- |
| **Error boundary testing**     | [error-testing.md](debugging/error-testing.md)                                                      |
| **Network failure simulation** | [error-testing.md](debugging/error-testing.md), [network-advanced.md](advanced/network-advanced.md) |
| **Offline mode testing**       | [error-testing.md](debugging/error-testing.md)                                                      |
| **Loading state testing**      | [error-testing.md](debugging/error-testing.md)                                                      |
| **Form validation testing**    | [error-testing.md](debugging/error-testing.md)                                                      |

### Multi-User Testing

| Activity                       | Reference Files                         |
| ------------------------------ | --------------------------------------- |
| **Multiple users in one test** | [multi-user.md](advanced/multi-user.md) |
| **Role-based access testing**  | [multi-user.md](advanced/multi-user.md) |
| **Concurrent action testing**  | [multi-user.md](advanced/multi-user.md) |

### Architecture Decisions

| Activity                     | Reference Files                                           |
| ---------------------------- | --------------------------------------------------------- |
| **POM vs fixtures decision** | [pom-vs-fixtures.md](architecture/pom-vs-fixtures.md)     |
| **Test type selection**      | [test-architecture.md](architecture/test-architecture.md) |
| **Mock vs real services**    | [when-to-mock.md](architecture/when-to-mock.md)           |
| **Test suite structure**     | [test-suite-structure.md](core/test-suite-structure.md)   |

### Refactoring & Maintenance

| Activity                             | Reference Files                                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **Improving test organization**      | [test-suite-structure.md](core/test-suite-structure.md), [pom-vs-fixtures.md](architecture/pom-vs-fixtures.md) |
| **Extracting common setup/teardown** | [fixtures-hooks.md](core/fixtures-hooks.md)                                                           |
| **Replacing brittle selectors**      | [locators.md](core/locators.md)                                                                       |
| **Removing explicit waits**          | [assertions-waiting.md](core/assertions-waiting.md)                                                   |
| **Creating test data factories**     | [test-data.md](core/test-data.md)                                                                     |
| **Configuration setup**              | [configuration.md](core/configuration.md)                                                             |

### Configuration

| Activity                           | Reference Files                                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Configuring Playwright project** | [configuration.md](core/configuration.md), [projects-dependencies.md](core/projects-dependencies.md) |
| **Global setup & teardown**        | [global-setup.md](core/global-setup.md)                                                              |
| **Project dependencies**           | [projects-dependencies.md](core/projects-dependencies.md)                                            |

### Advanced Patterns

| Activity                           | Reference Files                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Mocking API responses**          | [test-suite-structure.md](core/test-suite-structure.md), [network-advanced.md](advanced/network-advanced.md) |
| **Network interception**           | [network-advanced.md](advanced/network-advanced.md), [assertions-waiting.md](core/assertions-waiting.md)     |
| **HAR recording/playback**         | [network-advanced.md](advanced/network-advanced.md)                                                          |
| **Custom fixtures**                | [fixtures-hooks.md](core/fixtures-hooks.md)                                                                  |
| **Advanced waiting strategies**    | [assertions-waiting.md](core/assertions-waiting.md)                                                          |
| **Failing on console errors**      | [console-errors.md](debugging/console-errors.md)                                                             |
| **Test annotations (skip, fixme)** | [annotations.md](core/annotations.md)                                                                        |
| **Test tags (@smoke, @fast)**      | [test-tags.md](core/test-tags.md)                                                                            |
| **Test steps for reporting**       | [annotations.md](core/annotations.md)                                                                        |

## Quick Decision Tree

```
What are you doing?
│
├─ Writing a new test?
│  ├─ E2E test → core/test-suite-structure.md, core/locators.md, core/assertions-waiting.md
│  ├─ API test → testing-patterns/api-testing.md, core/test-suite-structure.md
│  ├─ Accessibility test → testing-patterns/accessibility.md
│  ├─ Multi-user test → advanced/multi-user.md
│  ├─ Form validation test → testing-patterns/forms-validation.md
│  └─ Drag and drop test → testing-patterns/drag-drop.md
│
├─ Testing specific features?
│  ├─ File upload/download → testing-patterns/file-upload-download.md
│  ├─ Date/time dependent → advanced/clock-mocking.md
│  └─ Popups/multi-tab → advanced/multi-context.md
│
├─ Architecture decisions?
│  ├─ POM vs fixtures → architecture/pom-vs-fixtures.md
│  ├─ Test type selection → architecture/test-architecture.md
│  ├─ Mock vs real services → architecture/when-to-mock.md
│  └─ Test suite structure → core/test-suite-structure.md
│
├─ Authentication testing?
│  ├─ Basic auth patterns → advanced/authentication.md
│  └─ Complex flows (MFA, reset) → advanced/authentication-flows.md
│
├─ Test is failing/flaky?
│  ├─ Flaky test investigation → debugging/flaky-tests.md
│  ├─ Element not found → core/locators.md, debugging/debugging.md
│  ├─ Timeout issues → core/assertions-waiting.md, debugging/debugging.md
│  ├─ Race conditions → debugging/flaky-tests.md, debugging/debugging.md
│  ├─ Flaky only with multiple workers → debugging/flaky-tests.md, core/fixtures-hooks.md
│  ├─ State leak / isolation → debugging/flaky-tests.md, core/fixtures-hooks.md
│  ├─ Console/JS errors → debugging/console-errors.md, debugging/debugging.md
│  └─ General debugging → debugging/debugging.md
│
├─ Testing error scenarios?
│  ├─ Network failures → debugging/error-testing.md, advanced/network-advanced.md
│  ├─ Offline → debugging/error-testing.md
│  ├─ Error boundaries → debugging/error-testing.md
│  └─ Form validation → testing-patterns/forms-validation.md, debugging/error-testing.md
│
├─ Refactoring existing code?
│  ├─ Improving selectors → core/locators.md
│  ├─ Extracting fixtures → core/fixtures-hooks.md
│  ├─ Creating data factories → core/test-data.md
│  └─ Configuration setup → core/configuration.md
│
├─ Configuring the project?
│  ├─ Global setup/teardown → core/global-setup.md
│  ├─ Project dependencies → core/projects-dependencies.md
│  └─ Project config → core/configuration.md, core/projects-dependencies.md
│
├─ Organizing tests?
│  ├─ Skip/fixme/slow tests → core/annotations.md
│  ├─ Test tags (@smoke, @fast) → core/test-tags.md
│  ├─ Filtering tests (--grep) → core/test-tags.md
│  ├─ Test steps → core/annotations.md
│  └─ Conditional execution → core/annotations.md
│
└─ Running subset of tests?
   ├─ By tag (@smoke, @critical) → core/test-tags.md
   ├─ Exclude slow/flaky tests → core/test-tags.md
   └─ Project-specific filtering → core/test-tags.md, core/configuration.md
```

## Test Validation Loop

After writing or modifying tests:

1. **Run tests**: `pnpm --filter @takt/e2e exec playwright test --reporter=list`
2. **If tests fail**:
   - Review error output and trace (`pnpm --filter @takt/e2e exec playwright show-trace`)
   - Fix locators, waits, or assertions
   - Re-run tests
3. **Only proceed when all tests pass**
4. **Run multiple times** for critical tests: `pnpm --filter @takt/e2e exec playwright test --repeat-each=5`

## Fork notes

Vendored and trimmed from the upstream skill (see `metadata.upstream` and `metadata.upstream-commit`). Reference files that were kept are unchanged, with two exceptions: the upstream npx runner invocation is replaced by `pnpm --filter @takt/e2e exec playwright`, and links to removed files are dropped ("see also" bullets) or replaced with an "upstream only, not vendored" note (inline links). Removed groups and the reasons:

- `infrastructure-ci-cd/` (all): there is no CI, and e2e runs only locally.
- `frameworks/` (all): the app is React only, and generic guidance covers it.
- `browser-apis/` (all): not needed now. `websockets.md` is to be restored from upstream when realtime features arrive.
- `core/page-object-model.md`: Page Objects are replaced by fixtures (see `architecture/pom-vs-fixtures.md`).
- `advanced/third-party.md`, `advanced/mobile-testing.md`: no third-party integrations in scope, and Chromium desktop only.
- `testing-patterns/`: removed visual-regression, component-testing, electron, browser-extensions, canvas-webgl, graphql-testing, i18n, performance-testing, security-testing, file-operations (out of scope or not used by this stack; file-upload-download is kept).

The upstream MIT license is kept in `LICENSE.md`.
