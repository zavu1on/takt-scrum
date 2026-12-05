---
name: nestjs-best-practices
description: NestJS 12 best practices and architecture patterns for production-ready applications on ESM with Vitest and Prisma (Zod validation, DDD modules). This skill should be used when writing, reviewing, or refactoring NestJS code to ensure proper patterns for modules, dependency injection, error handling, security, testing, and performance.
license: MIT
metadata:
  author: Kadajett
  version: "1.2.0"
  upstream: https://github.com/Kadajett/agent-nestjs-skills
  upstream-commit: 3986e0cede33958e000f959031cbee0cd83c2941
---

# NestJS Best Practices

Comprehensive best practices guide for NestJS applications. Contains 28 rules across 9 categories, prioritized by impact to guide automated refactoring and code generation.

## When to Apply

Reference these guidelines when:

- Writing new NestJS modules, controllers, or services
- Implementing authentication and authorization
- Reviewing code for architecture and security issues
- Refactoring existing NestJS codebases
- Optimizing performance

## Rule Categories by Priority

| Priority | Category | Impact | Prefix |
|----------|----------|--------|--------|
| 1 | Architecture | CRITICAL | `arch-` |
| 2 | Dependency Injection | CRITICAL | `di-` |
| 3 | Error Handling | HIGH | `error-` |
| 4 | Security | HIGH | `security-` |
| 5 | Performance | HIGH | `perf-` |
| 6 | Testing | MEDIUM-HIGH | `test-` |
| 7 | API Design | MEDIUM | `api-` |
| 8 | Microservices | MEDIUM | `micro-` |
| 9 | DevOps & Deployment | LOW-MEDIUM | `devops-` |

## Quick Reference

### 1. Architecture (CRITICAL)

- `arch-avoid-circular-deps` - Avoid circular module dependencies
- `arch-feature-modules` - Organize by feature (DDD layers per bounded context)
- `arch-module-sharing` - Proper module exports/imports, avoid duplicate providers
- `arch-single-responsibility` - Focused services over "god services"
- `arch-use-events` - Event-driven architecture for decoupling

### 2. Dependency Injection (CRITICAL)

- `di-avoid-service-locator` - Avoid service locator anti-pattern
- `di-interface-segregation` - Interface Segregation Principle (ISP)
- `di-liskov-substitution` - Liskov Substitution Principle (LSP)
- `di-prefer-constructor-injection` - Constructor over property injection
- `di-scope-awareness` - Understand singleton/request/transient scopes
- `di-use-interfaces-tokens` - Use injection tokens for interfaces

### 3. Error Handling (HIGH)

- `error-use-exception-filters` - Centralized exception handling
- `error-throw-http-exceptions` - Use NestJS HTTP exceptions
- `error-handle-async-errors` - Handle async errors properly

### 4. Security (HIGH)

- `security-use-guards` - Authentication and authorization guards
- `security-rate-limiting` - Implement rate limiting

### 5. Performance (HIGH)

- `perf-async-hooks` - Proper async lifecycle hooks
- `perf-use-caching` - Implement caching strategies
- `perf-lazy-loading` - Lazy load modules for faster startup

### 6. Testing (MEDIUM-HIGH)

- `test-use-testing-module` - Use NestJS testing utilities
- `test-e2e-supertest` - E2E testing with Supertest
- `test-mock-external-services` - Mock external dependencies

### 7. API Design (MEDIUM)

- `api-use-interceptors` - Cross-cutting concerns
- `api-versioning` - API versioning strategies

### 8. Microservices (MEDIUM)

- `micro-use-health-checks` - Health checks for orchestration (Terminus + Prisma)

### 9. DevOps & Deployment (LOW-MEDIUM)

- `devops-use-config-module` - Environment configuration (Zod-validated)
- `devops-use-logging` - Structured logging
- `devops-graceful-shutdown` - Zero-downtime deployments

## How to Use

Read individual rule files for detailed explanations and code examples:

```
rules/arch-avoid-circular-deps.md
rules/security-use-guards.md
rules/_sections.md
```

Each rule file contains:
- Brief explanation of why it matters
- Incorrect code example with explanation
- Correct code example with explanation
- Additional context and references

## Fork Notes

Vendored and trimmed from [Kadajett/agent-nestjs-skills](https://github.com/Kadajett/agent-nestjs-skills) at commit `3986e0cede33958e000f959031cbee0cd83c2941` (MIT) for the Takt backend (NestJS 12, ESM, Vitest, Prisma 7 with `@prisma/adapter-pg`, Zod via `StandardSchemaValidationPipe`).

- Removed, contradicts the stack (class-validator, class-transformer, TypeORM): `api-use-pipes`, `api-use-dto-serialization`, `security-validate-all-input`, `security-sanitize-output`, `arch-use-repository-pattern` (replaced by ports as abstract classes in `arch-feature-modules`).
- Removed, database topics not adapted to Prisma: all `db-*` rules and `perf-optimize-database`.
- Removed, out of scope for a single HTTP backend: `security-auth-jwt`, `micro-use-patterns`, `micro-use-queues`.
- Edited, Jest to Vitest (`vi.fn`, `vi.spyOn`, `Mocked`, imports from `vitest`): `di-interface-segregation`, `di-prefer-constructor-injection`, `test-use-testing-module`, `test-mock-external-services`.
- Edited, stack-specific examples: `arch-feature-modules` (DDD layout), `devops-use-config-module` (Zod env schema), `micro-use-health-checks` (Prisma health indicator), `test-e2e-supertest` (`configureApp`, `*.int-spec.ts`, Testcontainers).
- All other rules are unchanged from upstream.
