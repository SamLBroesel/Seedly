include CLAUDE.md

# Node.js 24 Clean Code Constitution
<!-- Project-wide constitution for Node.js 24 development -->

## Core Principles

### I. Clarity Over Cleverness (NON-NEGOTIABLE)
Code must be written for humans first, machines second.  
Solutions must favor readability, explicitness, and simplicity over brevity or intellectual novelty.

- Prefer clear, descriptive naming over abbreviations.
- Functions and modules must have a single, obvious responsibility.
- Avoid hidden side effects, implicit globals, and surprising control flow.
- No commented-out or dead code; rely on version control history.

---

### II. Explicit Architecture & Boundaries
The system must have clear and enforceable architectural boundaries.

- Separate domain logic from infrastructure (HTTP, DB, messaging, file system).
- Core business logic must not depend directly on frameworks or transport layers.
- Modules must expose clear, minimal public APIs.
- Avoid over-abstraction and premature architectural patterns.

---

### III. Modern Node.js & JavaScript / TypeScript Usage
The codebase must leverage Node.js 24 capabilities and modern language features.

- TypeScript is preferred for all non-trivial codebases.
- ES modules (`import` / `export`) are the default.
- Enable strict mode (`"strict": true` in `tsconfig.json`).
- Use async/await consistently; no callback-style async code.
- Avoid blocking the event loop (no CPU-heavy work without workers).
- Prefer immutable data patterns unless mutation is justified.

---

### IV. Test-First Development (NON-NEGOTIABLE)
Tests define behavior and protect design.

- Tests are written before or alongside implementation.
- Domain logic requires unit tests.
- External integrations require integration tests.
- Tests must be deterministic, isolated, and fast.
- Bugs require a failing test before a fix is accepted.

---

### V. Error Handling & Input Validation
Errors must be explicit, predictable, and observable.

- Validate all external input at system boundaries.
- Never rely on implicit type coercion for correctness.
- Use explicit error types or error codes where appropriate.
- Do not swallow errors; always log with sufficient context.
- Promise rejections must always be handled.

---

### VI. Tooling, Formatting & Static Analysis (MANDATORY)
Automation and consistency are non-optional.

- Formatting is enforced via Prettier.
- Linting is enforced via ESLint with no new warnings introduced.
- Type checking must pass with zero errors.
- Structured logging is mandatory; avoid logging secrets or PII.
- Dependencies must be minimal, justified, and regularly updated.

---

### VII. Security by Default
Security is a baseline requirement.

- Secrets must never be committed to source control.
- Use environment variables or secure secret managers.
- Apply least-privilege principles for credentials and access.
- Sanitize and validate all untrusted input.
- Keep dependencies patched; address security advisories promptly.

---

### VIII. Performance & Event Loop Discipline
Performance must respect the event-driven model.

- Never block the event loop with synchronous or CPU-heavy work.
- Use streams for large data processing.
- Set explicit limits for concurrency, timeouts, and memory usage.
- Measure before optimizing; avoid premature optimization.

---

## Development Workflow

- Pull requests must be small, focused, and reviewable.
- Each PR must document **what changed**, **why**, and **how to test**.
- Refactors must not be mixed with feature work without justification.
- CI must pass (lint, type-check, tests) before merge.
- Reviews must explicitly verify compliance with this constitution.

---

## Documentation Standards

- Public APIs must be documented (JSDoc / TypeDoc).
- Non-obvious logic and design decisions require markdown documentation.
- Breaking changes must be documented clearly.
- Code must be understandable without relying on tribal knowledge.

---

## Governance
This constitution supersedes all other conventions and practices.

- Deviations require explicit documentation and justification.
- All reviews must check for constitutional compliance.
- Amendments require:
  1. Written proposal with rationale  
  2. Impact analysis and migration plan  
  3. Maintainer approval  

**Version**: 1.0.0 | **Ratified**: 2026-01-28 | **Last Amended**: 2026-01-28

# .NET 10 Clean Code Constitution
<!-- Project-wide constitution for C# / .NET 10 development -->

## Core Principles

### I. Clarity Over Cleverness (NON-NEGOTIABLE)
Code must be written for humans first, machines second.  
Solutions must favor readability, explicitness, and simplicity over brevity or intellectual novelty.

- Prefer clear naming over abbreviations.
- Methods and classes must have a single, obvious responsibility.
- No hidden side effects, no surprising control flow.
- No commented-out or dead code; use version control history instead.

---

### II. Explicit Architecture & Boundaries
The system must have clear architectural boundaries that prevent accidental coupling.

- Domain logic must not depend on infrastructure or framework concerns.
- Dependencies must point inward; abstractions belong to the core.
- Interfaces are introduced only when they provide real value (test seams, multiple implementations).
- Avoid over-engineering and premature abstractions.

---

### III. Modern C# & .NET Usage
The codebase must leverage modern C# and .NET 10 features to reduce bugs and boilerplate.

- Nullable reference types are enabled and respected.
- Async/await is used end-to-end; no blocking on async calls.
- `CancellationToken` is required for I/O and long-running operations.
- Prefer immutability (`record`, init-only setters) unless mutability is justified.
- Constructor-based dependency injection only; no service locator patterns.

---

### IV. Test-First Development (NON-NEGOTIABLE)
Testing is a design tool, not a safety net.

- Behavior is defined by tests before or alongside implementation.
- Domain logic must be covered by unit tests.
- Infrastructure and integrations require integration tests.
- Tests must be deterministic, isolated, and CI-friendly.
- Bugs require a failing test before a fix is accepted.

---

### V. Consistent Error Handling & Validation
Failure modes must be predictable and explicit.

- Validate inputs at system boundaries.
- Exceptions are reserved for exceptional situations, not control flow.
- Error handling must be consistent across the system.
- Never swallow exceptions; log with context and either rethrow or translate.
- Public APIs must return structured, documented error responses.

---

### VI. Tooling, Formatting & Static Analysis (MANDATORY)
Consistency and automation are required for maintainability.

- Formatting is enforced via `.editorconfig`.
- Static analyzers must be enabled; critical warnings are treated as errors.
- No new analyzer warnings may be introduced.
- Structured logging is mandatory; sensitive data must never be logged.
- Dependencies must be justified, minimal, and kept up to date.

---

### VII. Security by Default
Security is a baseline requirement, not an enhancement.

- Secrets must never be committed to source control.
- Follow least-privilege principles for all credentials and permissions.
- All untrusted input must be validated and sanitized.
- Cryptography must use platform-provided, well-reviewed APIs only.
- PII must not appear in logs or telemetry.

---

### VIII. Performance & Resource Discipline
Performance characteristics must be intentional and measurable.

- Define performance expectations for critical paths.
- Measure before optimizing; avoid speculative micro-optimizations.
- Avoid unnecessary allocations in hot paths.
- Stream large data; do not load large payloads into memory.
- All `IDisposable` resources must be correctly managed.

---

## Development Workflow

- Small, focused pull requests are required.
- Each PR must clearly state **what changed**, **why**, and **how to test**.
- Refactors must not be mixed with feature changes unless explicitly justified.
- Code reviews must verify compliance with this constitution.
- CI must pass (build, tests, analyzers) before merge.

---

## Documentation Standards

- Public APIs require XML documentation.
- Non-obvious design decisions must be documented in markdown.
- Architectural changes require updated diagrams or explanations.
- Code should be understandable without external tribal knowledge.

---

## Governance
This constitution supersedes all other guidelines, conventions, and habits.

- Any deviation requires explicit documentation and justification.
- All reviews must verify constitutional compliance.
- Amendments require:
  1. Written proposal with rationale  
  2. Impact analysis and migration plan  
  3. Approval by maintainers  

**Version**: 1.0.0 | **Ratified**: 2026-01-28 | **Last Amended**: 2026-01-28

# Language agnostic settings

- use .editorconfig 
  1. with a tab width of 2
