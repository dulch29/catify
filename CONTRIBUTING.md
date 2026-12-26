# Contributing to Catify

Thanks for helping improve Catify! Here's how to get started.

## Setup

1. Fork and clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run in dev mode:
   ```bash
   npm run tauri dev
   ```

## Checks Before Opening a PR

- Frontend type-check & build:
  ```bash
  npm run build
  ```
- Rust backend tests:
  ```bash
  cd src-tauri
  cargo test
  ```

## Guidelines

- Keep UI changes clean, calm, and consistent with the existing Apple HIG / Liquid Glass design tokens in `src/index.css`.
- Add unit tests for pure Rust logic (filters, parsers, DSP, DB queries).
- Prefer small, focused pull requests with clear descriptions.
