# Contributing to Nano Banana AI Image Editor

Thanks for your interest in contributing! This guide outlines how to propose changes in a way that keeps the project healthy and easy to maintain.

## Code of Conduct
- Be respectful and constructive. Assume positive intent.

## Getting Started
- Use Node.js 18+ and run `npm install`.
- Copy `.env.example` to `.env` and set `VITE_GEMINI_API_KEY` for end-to-end checks when relevant.
- Common scripts:
  - `npm run dev` – Start the app
  - `npm run build` – Production build
  - `npm run preview` – Preview build
  - `npm run lint` – Lint the codebase

## Development Guidelines
- TypeScript strictly with proper types; avoid `any`.
- Keep components under ~200 lines when reasonable; extract helpers.
- Maintain accessibility (focus order, keyboard shortcuts, ARIA as needed).
- Favor small, focused PRs with clear descriptions and rationale.

## Commit Style
- Use concise, present-tense messages:
  - `feat: add mask brush size shortcuts`
  - `fix: correct seed handling when rerolling`
  - `docs: clarify environment setup`
  - `chore: update lint config`

## PR Checklist
- [ ] Purpose is clear and scoped
- [ ] Types are accurate; no `any` without justification
- [ ] UI changes consider keyboard and screen-reader users
- [ ] No regressions in `npm run lint` and `npm run build`
- [ ] Updated docs/inline comments where needed

## Branching
- Create a feature branch from `main` and open a PR:
  - `feat/short-title` for features
  - `fix/short-title` for fixes
  - `docs/short-title` for documentation

## Areas To Help
- Documentation improvements and clarifications
- Accessibility and keyboard navigation
- Performance and canvas interactions
- Tests for hooks and complex utilities

Thanks again for contributing and helping make the editor better!

