---
name: Preview network boundary
description: Replit automatic port discovery and explicit local-only scanner declarations.
---

Do not treat a restart reporting a responsive port as proof that the newly
launched preview is healthy.

**Why:** A previous preview process tree survived a managed restart. The new
startup failed because the previous scanner still held its log and TLS listener,
while the old application continued responding on the application port.

**How to apply:** Check current workflow logs and process ownership after
restart. If cleanup is needed, stop only verified stale repository-owned preview
processes; do not disable scanning or weaken certificate verification.

Keep explicit port declarations for internal preview listeners without an
external mapping. Do not merely delete their declarations.

Allow the optional registered historical design-artifact port separately from
the required application and private scanner ports.

**Why:** Replit restores forwarding for the registered artifact on port 23636
even with its workflow stopped, and may assign a different external destination.
Deleting that mapping and rejecting its return caused the main application
startup guard to stop an otherwise valid application.

**How to apply:** Keep the artifact optional, tolerate its platform-assigned
valid external port, and retain strict checks on the main application's mapping,
private scanner ports, localhost exposure, and unknown listeners. Do not restart
the sandbox just to start the application.

**Why:** Restarting the workflow after removing scanner port declarations caused
Replit to recreate public mappings with `exposeLocalhost = true`. Explicit
local-only declarations survived restart. The configuration validator normalized
`exposeLocalhost = false` by omitting it; that omission is not renewed exposure.

**How to apply:** Verify the actual post-restart configuration, not only the
pre-restart edit. Treat absent external mappings and a missing or false
`exposeLocalhost` as private. Use the read-only network guard; do not fight the
platform with a continuous configuration-rewriting process.

Do not rely on these declarations to isolate HTTP browser-test fixtures.

**Why:** A sufficiently long-running HTTP test listener triggered automatic
external mapping even with an explicit local-only declaration. The declarations
worked for the scanner daemons but were not a universal prohibition.

**How to apply:** Verify configuration after browser testing as well as after
workflow startup. The network guard detects unwanted HTTP test mappings, but
does not prevent the platform from creating them. A Unix-socket transport
experiment failed the real Clerk cookie/session lifecycle and was removed;
do not claim that transport or universal auto-discovery prevention is working.

Prefer non-listening fixtures for isolated native-auth browser coverage, and keep
live identity-provider tests separate.

**Why:** Loopback HTTP test listeners can become externally mapped. Browser
request interception can exercise the native application and its real
authorization hooks without opening a listener, but it does not reproduce every
network protocol characteristic or external identity-provider lifecycle.

**How to apply:** Preserve password and passkey checks in these fixtures. Do not
present buffered in-process responses as proof of progressive streaming, TLS,
proxy behavior, or live Clerk interoperability.
