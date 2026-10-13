# Working in qc-platform

- Every source file starts with the top matter described in `docs/CONVENTIONS.md` (REUSE license lines, then `@file`, `@module`, `@see`, `@remarks` with `Data handled:` and `Access:`).
- When you create a file, run `npm run headers:fix -- <file>`, then replace each `TODO` with what the file really does, based on its code.
- When you change what a file does, or which permissions or personal data it touches, update its header in the same change.
- Never invent an `@see`; leave it out if there is no real reference.
- Run `npm run check:headers` before finishing. It also runs inside `npm test` and `npm run verify`.
