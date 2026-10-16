# JAWN pattern -> what's wrong -> qc-platform fix (user: "take the pattern and fix what's not working")
1 Model/AI governance lifecycle (qcModelConfig): append-only approval+lifecycle events, digest-bound, advisory locks, fail closed. FIX: apply same to AI assistance (prompt version, model id, digest) + to rule sets; use real Postgres exclusion/trigger; remove hardcoded getConfig defaults.
2 Per-fact human accept/reject (intakeCopilot.saveCaseNote): FIX: make it the ONLY path AI facts enter a case (proposed->confirmed), with source span, store prompt/raw/model, transactional audit.
3 Z3 fake grounding / fake run lookup: FIX: certificate = SMT-LIB file + solver version + ruleset hash + fact provenance + unsat core; run store; verify endpoint replays it.
4 Regex SMT parser (14 branches): FIX: AST->SMT translation (smt.ts); unsupported = error.
5 AIVE LLM-judge: FIX: deterministic comparators for numbers/codes; LLM only for narrative, advisory, never overrides; golden cases per category; 95% gate and alerting kept.
6 Rule extraction by LLM: FIX see ruleExtraction note.
7 jawn_qc cross-check stub: DROP; replace with real differential test (engine vs SMT).
8 Worker pool (2 duplicate copies): FIX: one pool module; keep crash backoff, memory guard, stats; add per-job timeout cancelation (real z3 timeout param) .
9 Contract fetch (asOf-bound, echo verified, fail closed): ADOPT as pattern for IEE<->QC.
10 Prediction base (unavailable states, cold start): ADOPT; replace made-up sigmoid/LAM/base-amount tables with calibrated-from-data or drop; confidence from validated calibration only.
