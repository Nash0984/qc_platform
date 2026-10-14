# Working in qc-platform

- Every source file starts with the top matter described in `docs/CONVENTIONS.md` (REUSE license lines, then `@file`, `@module`, `@see`, `@remarks` with `Data handled:` and `Access:`).
- When you create a file, run `npm run headers:fix -- <file>`, then replace each `TODO` with what the file really does, based on its code.
- When you change what a file does, or which permissions or personal data it touches, update its header in the same change.
- Never invent an `@see`; leave it out if there is no real reference.
- Run `npm run check:headers` before finishing. It also runs inside `npm test` and `npm run verify`.

- Every word a person reads (web pages, API messages, letters, notifications, docs for staff) follows `docs/COPY_STANDARD.md`: plain language, grade 8 or lower, one name per thing, errors that say what to do. The stricter rule wins over what the code says today. The list screen is named "Second-look list".
