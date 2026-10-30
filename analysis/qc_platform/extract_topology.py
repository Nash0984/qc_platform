# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Builds the code-modernization topology map: TypeScript imports, Fastify
# route wiring, the portal route table, SQL table reads and writes, entry
# points, dead-end candidates and persona flows, written to topology.json.
# Usage: python3 -I analysis/qc_platform/extract_topology.py <repo> [<out>]
# @module analysis/qc_platform/extract_topology
# @remarks
# Data handled: none; reads source code, package.json and server/db/schema.sql
# only, and writes table names and file paths, never settings values.
# Access: none - run by a developer from the repository root; needs read
# access to the repo and write access to the output folder.

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

SKIP_DIRS = {"node_modules", "dist", "test", "public", ".git", "data"}
TS_EXT = (".ts", ".tsx")
# Domain folders, most specific first. The last part of each pair is the
# display name in the viewer.
DOMAINS = [
    ("server/api/", "server/api"),
    ("server/audit/", "server/audit"),
    ("server/auth/", "server/auth"),
    ("server/db/", "server/db"),
    ("server/domain/", "server/domain"),
    ("server/export/", "server/export"),
    ("server/iee/", "server/iee"),
    ("server/manual/", "server/manual"),
    ("server/policy/", "server/policy"),
    ("server/routes/", "server/routes"),
    ("server/rules/", "server/rules"),
    ("server/", "server (start-up and settings)"),
    ("portal/pages/", "portal/pages"),
    ("portal/components/", "portal/components"),
    ("portal/", "portal (shell and lib)"),
    ("settings/", "settings"),
    ("reference_data/", "reference_data"),
    ("ml_pipeline/", "ml_pipeline"),
    ("scripts/", "scripts and tools"),
    ("tools/", "scripts and tools"),
]
SQL_HINT = re.compile(r"\b(SELECT|INSERT INTO|UPDATE|DELETE FROM|TRUNCATE)\b")
WRITE_RE = re.compile(
    r"\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)"
    r"\s+(?:ONLY\s+)?(?:\w+\.)?(\w+)"
)
READ_RE = re.compile(r"\b(?:FROM|JOIN)\s+(?:ONLY\s+)?(?:\w+\.)?(\w+)")
DYN_SQL_RE = re.compile(r"\b(?:FROM|JOIN|INTO|UPDATE)\s+\$\{")
TOKEN_RE = re.compile(
    r"('(?:\\.|[^'\\\n])*'|\"(?:\\.|[^\"\\\n])*\"|`(?:\\.|[^`\\])*`)"
    r"|(/\*[\s\S]*?\*/|//[^\n]*)"
)
IMPORT_RE = re.compile(
    r"^\s*(?:import|export)\s+(type\s+)?(?:([^;'\"]*?)\s*from\s+)?"
    r"['\"]([^'\"]+)['\"]",
    re.M,
)
DYN_IMPORT_RE = re.compile(r"\bimport\(\s*['\"]([^'\"]+)['\"]\s*\)")
ROUTE_RE = re.compile(
    r"\bapp\.(get|post|put|patch|delete)\s*(?:<[^()]*?>)?\(\s*"
    r"['\"`]([^'\"`]+)['\"`]"
)
HELPER_ROUTE_RE = re.compile(
    r"\broute\(\s*'(GET|POST|PUT|PATCH|DELETE)',\s*['\"`]([^'\"`]+)['\"`]"
)
API_LIT_RE = re.compile(r"""['"`](/api/[^'"`\s]*)""")
PY_IMPORT_RE = re.compile(
    r"^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))", re.M
)


def strip_comments(text):
    """Drop // and /* */ comments; string and template literals stay."""
    return TOKEN_RE.sub(lambda m: m.group(1) or "", text)


def literals(text):
    """Every string and template literal body in comment-free code."""
    return [m.group(1)[1:-1] for m in TOKEN_RE.finditer(text) if m.group(1)]


def loc_of(text):
    return sum(1 for line in text.splitlines() if line.strip())


def domain_of(rel):
    for prefix, name in DOMAINS:
        if rel.startswith(prefix):
            return name
    return None


def walk(root, top, exts):
    base = root / top
    if base.is_file():
        return [base] if base.suffix in exts else []
    out = []
    for p in sorted(base.rglob("*")):
        parts = set(p.relative_to(root).parts)
        if p.is_file() and p.suffix in exts and not parts & SKIP_DIRS:
            out.append(p)
    return out


def resolve(spec, src_rel, known):
    """Map an import specifier to a module id, or None for packages."""
    if spec.startswith("@/"):
        base = "portal/" + spec[2:]
    elif spec.startswith("."):
        base = str(Path(src_rel).parent / spec)
        parts = []
        for part in base.split("/"):
            if part == "..":
                parts.pop()
            elif part != ".":
                parts.append(part)
        base = "/".join(parts)
    else:
        return None
    base = re.sub(r"\.(js|ts|tsx|jsx)$", "", base)
    for cand in (base, base + "/index"):
        if cand in known:
            return cand
    return None


def route_regex(path):
    segs = path.strip("/").split("/")
    return [None if s.startswith(":") or s == "*" else s for s in segs]


def api_matches(call, routes):
    """Route modules whose declared path matches a portal /api/ literal."""
    path = call.split("?")[0]
    path = re.sub(r"\$\{[^}]*\}", ":p", path)
    segs = path.strip("/").split("/")
    prefix_only = False
    if segs and segs[-1].endswith(":p") and segs[-1] != ":p":
        segs[-1] = segs[-1][:-2]
        prefix_only = True
    hits = set()
    for mod, pattern in routes:
        if len(pattern) < len(segs):
            continue
        if not prefix_only and len(pattern) != len(segs):
            continue
        ok = all(
            p is None or s == ":p" or s == p
            for s, p in zip(segs, pattern, strict=False)
        )
        if ok:
            hits.add(mod)
    return hits


def balanced_args(text, start):
    """Text inside the parentheses that open at text[start]."""
    depth = 0
    for i in range(start, len(text)):
        ch = text[i]
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return text[start + 1 : i]
    return ""


def parse_tables(schema_text):
    tables = {}
    pat = re.compile(
        r"^CREATE\s+(?:UNLOGGED\s+)?(TABLE|VIEW)\s+(?:IF\s+NOT\s+EXISTS\s+)?"
        r"(?:OR\s+REPLACE\s+)?(\w+)",
        re.M | re.I,
    )
    lines = schema_text.splitlines()
    starts = [
        (m.group(2), schema_text[: m.start()].count("\n"))
        for m in pat.finditer(schema_text)
    ]
    for idx, (name, line_no) in enumerate(starts):
        end = starts[idx + 1][1] if idx + 1 < len(starts) else len(lines)
        block = "\n".join(lines[line_no:end]).split(";")[0]
        tables[name] = loc_of(block)
    return tables


def load_sources(root):
    files = []
    for top in ("server", "portal", "scripts", "tools"):
        files += walk(root, top, TS_EXT)
    py = walk(root, "ml_pipeline", (".py",))
    return files, py


def main(argv):
    if len(argv) < 2:
        print("usage: extract_topology.py <repo-root> [<out-dir>]")
        return 2
    root = Path(argv[1]).resolve()
    out_dir = Path(argv[2]) if len(argv) > 2 else Path(__file__).parent
    ts_files, py_files = load_sources(root)
    pkg = json.loads((root / "package.json").read_text())
    tables = parse_tables((root / "server/db/schema.sql").read_text())

    mods = {}  # id -> info
    code = {}  # id -> comment-free text
    for p in ts_files:
        rel = str(p.relative_to(root))
        mid = re.sub(r"\.(ts|tsx)$", "", rel)
        text = p.read_text(encoding="utf-8")
        mods[mid] = {
            "id": mid,
            "name": mid.split("/")[-1],
            "kind": "module",
            "language": "typescript",
            "loc": loc_of(text),
            "file": rel,
        }
        code[mid] = strip_comments(text)
    for p in py_files:
        rel = str(p.relative_to(root))
        mid = rel[:-3]
        text = p.read_text(encoding="utf-8")
        mods[mid] = {
            "id": mid,
            "name": mid.split("/")[-1],
            "kind": "module",
            "language": "python",
            "loc": loc_of(text),
            "file": rel,
        }
    if "server/background" in mods:
        mods["server/background"]["kind"] = "job"
    known = set(mods)

    edges = set()
    type_only_in = defaultdict(set)
    runtime_imports = defaultdict(dict)  # module -> {local name: target}
    for mid, text in code.items():
        src = mods[mid]["file"]
        for m in IMPORT_RE.finditer(text):
            target = resolve(m.group(3), src, known)
            if not target or target == mid:
                continue
            names = m.group(2) or ""
            type_only = bool(m.group(1)) or (
                names.startswith("{")
                and all(
                    n.strip().startswith("type ") or not n.strip()
                    for n in names.strip("{} ").split(",")
                )
            )
            if type_only:
                type_only_in[target].add(mid)
                continue
            edges.add((mid, target, "call"))
            for n in re.findall(r"\b(\w+)(?:\s+as\s+(\w+))?", names):
                local = n[1] or n[0]
                if local not in ("type", "as"):
                    runtime_imports[mid][local] = target
        for m in DYN_IMPORT_RE.finditer(text):
            target = resolve(m.group(1), src, known)
            if target:
                edges.add((mid, target, "call"))
    for p in py_files:
        mid = str(p.relative_to(root))[:-3]
        for m in PY_IMPORT_RE.finditer(p.read_text(encoding="utf-8")):
            name = (m.group(1) or m.group(2)).split(".")[0]
            target = f"ml_pipeline/{name}"
            if target in known and target != mid:
                edges.add((mid, target, "call"))

    # Fastify routes, per declaring module.
    routes = []
    route_count = defaultdict(int)
    for mid, text in code.items():
        if not mid.startswith("server/"):
            continue
        for rx in (ROUTE_RE, HELPER_ROUTE_RE):
            for m in rx.finditer(text):
                routes.append((mid, route_regex(m.group(2))))
                route_count[mid] += 1

    # Dispatch: app.ts hands services to each route module and the job.
    wiring = {}
    app_mod = "server/app"
    if app_mod in code:
        wiring = wire_services(code[app_mod], runtime_imports[app_mod], mods)
        for route_mod, targets in wiring.items():
            edges.discard((app_mod, route_mod, "call"))
            edges.add((app_mod, route_mod, "dispatch"))
            for t in targets:
                if t != route_mod:
                    edges.add((route_mod, t, "dispatch"))

    # Portal: screen leaf per route key, and /api calls to route modules.
    screens = portal_screens(code.get("portal/app", ""), runtime_imports)
    for sid, page in screens.items():
        edges.add((sid, page, "dispatch"))
    unmatched_api = 0
    for mid, text in code.items():
        if not mid.startswith("portal/"):
            continue
        for lit in API_LIT_RE.findall(text):
            hits = api_matches(lit, routes)
            if not hits:
                unmatched_api += 1
            for h in hits:
                edges.add((mid, h, "dispatch"))

    # Data: SQL literals in TypeScript outside portal.
    dyn_sql = set()
    for mid, text in code.items():
        if mid.startswith("portal/"):
            continue
        for lit in literals(text):
            if not SQL_HINT.search(lit):
                continue
            if DYN_SQL_RE.search(lit):
                dyn_sql.add(mid)
            writes = {t for t in WRITE_RE.findall(lit) if t in tables}
            cleaned = re.sub(r"\bDELETE\s+FROM\s+\w+", "", lit)
            reads = {t for t in READ_RE.findall(cleaned) if t in tables}
            for t in writes:
                edges.add((mid, t, "write"))
            for t in reads - writes:
                edges.add((mid, t, "read"))

    # Settings and reference data folders read by path.
    data_dirs = {}
    for top in ("settings", "reference_data"):
        for p in sorted((root / top).iterdir()):
            key = f"{top}/{p.name}".removesuffix(".json")
            files = (
                [p] if p.is_file() else [f for f in p.rglob("*") if f.is_file()]
            )
            data_dirs[key] = {
                "id": key,
                "name": p.name,
                "kind": "module",
                "language": "json",
                "loc": len(files),
                "file": f"{top}/{p.name}",
            }
    for mid, text in code.items():
        for lit in literals(text):
            if re.search(r"\s", lit):
                continue  # a sentence (a message), not a path
            for m in re.finditer(r"(settings|reference_data)/([\w.-]+)", lit):
                key = f"{m.group(1)}/{m.group(2)}".removesuffix(".json")
                if key in data_dirs and not mid.startswith("portal/"):
                    edges.add((mid, key, "read"))

    # Entry points.
    entries = set()
    for cmd in pkg.get("scripts", {}).values():
        for m in re.finditer(
            r"(?:tsx|python3(?:\s+-I)?)\s+([\w/.-]+\.(?:ts|py))", cmd
        ):
            mid = re.sub(r"\.(ts|py)$", "", m.group(1))
            if mid in known:
                entries.add(mid)
    for mid in ("server/server", "server/background", "portal/main"):
        if mid in known:
            entries.add(mid)
    entries |= set(screens)
    entries |= {m for m in route_count if m.startswith("server/routes/")}

    # Tree.
    tree = defaultdict(list)
    for mid, info in mods.items():
        dom = domain_of(mid + "/" if "/" not in mid else mid)
        if dom:
            tree[dom].append(info)
    for key, info in data_dirs.items():
        tree[domain_of(key + "/")].append(info)
    for sid in screens:
        tree["portal/screens (route table)"].append(
            {
                "id": sid,
                "name": "#/" + sid.split(":", 1)[1],
                "kind": "screen",
                "language": "typescript",
                "loc": 0,
                "file": "portal/app.tsx",
            }
        )
    for t, n in sorted(tables.items()):
        tree["database tables"].append(
            {
                "id": t,
                "name": t,
                "kind": "datastore",
                "language": "sql",
                "loc": n,
                "file": "server/db/schema.sql",
            }
        )
    leaf_ids = {leaf["id"] for leaves in tree.values() for leaf in leaves}
    edges = {e for e in edges if e[0] in leaf_ids and e[1] in leaf_ids}

    # Dead ends.
    inbound = defaultdict(int)
    for s, t, _ in edges:
        if s != t:
            inbound[t] += 1
    test_users = test_importers(root, known)
    named_by_path = path_mentions(code, mods)
    dead, suppressed = [], defaultdict(list)
    for mid in mods:
        if inbound[mid] or mid in entries:
            continue
        if mid in type_only_in:
            suppressed["types only (import type)"].append(mid)
        elif mid.startswith("portal/components/ui/"):
            suppressed["shadcn/ui, vendored"].append(mid)
        elif re.search(r"\.config$", mid):
            suppressed["build tool config, loaded by its tool"].append(mid)
        elif mid == "ml_pipeline/guard":
            suppressed["plugin runtime guard, loaded by the plugin"].append(mid)
        elif mid in named_by_path:
            suppressed["named by a path string"].append(mid)
        else:
            dead.append(mid)

    doc = {
        "system": "qc_platform",
        "root": {
            "id": "sys",
            "name": "qc_platform",
            "kind": "system",
            "children": [
                {
                    "id": "dom:" + dom,
                    "name": dom,
                    "kind": "domain",
                    "children": sorted(leaves, key=lambda x: x["id"]),
                }
                for dom, leaves in sorted(tree.items())
            ],
        },
        "edges": [
            {"source": s, "target": t, "kind": k} for s, t, k in sorted(edges)
        ],
        "entryPoints": sorted(entries & leaf_ids),
        "deadEnds": sorted(dead),
        "observations": [],
        "flows": [],
    }
    stats = {
        "routes": route_count,
        "unmatched_api": unmatched_api,
        "dyn_sql": sorted(dyn_sql),
        "suppressed": suppressed,
        "test_users": test_users,
        "type_only": type_only_in,
        "wiring": wiring,
        "hub_routes": sorted(
            runtime_imports[app_mod].get(fn, fn)
            for fn in re.findall(r"(register\w+)\(hub\)", code.get(app_mod, ""))
        ),
        "mods": mods,
    }
    doc["observations"] = observations(doc, stats, tables)
    doc["flows"] = checked_flows(leaf_ids)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "topology.json").write_text(json.dumps(doc, indent=2) + "\n")
    summary(doc, stats, out_dir)
    return 0


def wire_services(app_text, imports, mods):
    """Route module (or job) -> modules of the services app.ts passes it."""
    primary = {}
    for m in re.finditer(
        r"\b(?:const|let)\s+(\w+)\s*(?::[^=;]+)?=\s*", app_text
    ):
        rhs = app_text[m.end() : m.end() + 400]
        if rhs.startswith("{"):
            body = balanced_args(rhs, 0)
            ids = re.findall(r"\b([A-Za-z_]\w*)\b", body)
            primary[m.group(1)] = {"obj": ids}
            continue
        for ident in re.findall(r"\b([A-Za-z_]\w*)\b", rhs.split(";")[0]):
            if ident in imports:
                primary[m.group(1)] = imports[ident]
                break

    def targets_of(ident, seen):
        if ident in seen:
            return set()
        seen.add(ident)
        if ident in imports:
            return {imports[ident]}
        val = primary.get(ident)
        if isinstance(val, str):
            return {val}
        if isinstance(val, dict):
            out = set()
            for x in val["obj"]:
                out |= targets_of(x, seen)
            return out
        return set()

    wiring = defaultdict(set)
    for fn, target in imports.items():
        is_route = target.startswith("server/routes/") and fn.startswith(
            "register"
        )
        if not (is_route or target == "server/background"):
            continue
        for m in re.finditer(rf"\b{fn}\(", app_text):
            args = balanced_args(app_text, m.end() - 1)
            for ident in set(re.findall(r"(?<![.\w])([A-Za-z_]\w*)", args)):
                wiring[target] |= targets_of(ident, set())
    return {k: {t for t in v if t in mods} for k, v in wiring.items()}


def portal_screens(app_text, runtime_imports):
    """Screen id -> page module, from the route table in portal/app.tsx."""
    imports = runtime_imports.get("portal/app", {})
    screens = {}
    m = re.search(r"const P\b[^\n]*?>\s*=\s*\{", app_text)
    if m:
        body = balanced_args(app_text, m.end() - 1)
        for key, comp in re.findall(r"['\"]?([\w-]*)['\"]?\s*:\s*(\w+)", body):
            if comp in imports:
                screens[f"screen:{key or 'home'}"] = imports[comp]
    pat = r"seg\[0\] === '([\w-]+)'[^\n]*\n\s*view = \(?\s*<(\w+)"
    for key, comp in re.findall(pat, app_text):
        if comp in imports:
            screens[f"screen:{key}/:id"] = imports[comp]
    return screens


def test_importers(root, known):
    users = defaultdict(int)
    test_dir = root / "test"
    if not test_dir.exists():
        return users
    for p in test_dir.rglob("*.ts"):
        if "node_modules" in p.parts:
            continue
        rel = str(p.relative_to(root))
        for m in IMPORT_RE.finditer(
            strip_comments(p.read_text(encoding="utf-8"))
        ):
            t = resolve(m.group(3), rel, known)
            if t:
                users[t] += 1
    return users


def path_mentions(code, mods):
    named = set()
    blob = "\n".join("\n".join(literals(t)) for t in code.values())
    for mid, info in mods.items():
        stem = info["file"].rsplit(".", 1)[0]
        if stem in blob:
            named.add(mid)
    return named


def fan(doc, kind, end):
    out = defaultdict(set)
    other = "source" if end == "target" else "target"
    for e in doc["edges"]:
        if e["kind"] == kind:
            out[e[end]].add(e[other])
    return out


def observations(doc, stats, tables):
    mods = stats["mods"]
    readers = fan(doc, "read", "target")
    writers = fan(doc, "write", "target")
    writes_by = fan(doc, "write", "source")
    callers = fan(doc, "call", "target")
    obs = []
    hub = stats["hub_routes"]
    obs.append(
        f"{len(hub)} route modules ({', '.join(m.split('/')[-1] for m in hub)})"
        " receive the whole shared hub from server/app.ts, so each gets a"
        " dispatch edge to all 9 hub services. Those edges are an upper bound."
        " Passing each module only the services it calls would make the"
        " wiring exact."
    )
    core = "server/domain/cases"
    if core in mods:
        obs.append(
            f"{core} ({mods[core]['loc']:,} lines) writes"
            f" {len(writes_by[core])} tables, including cases, clearances and"
            f" transmittals, and has {len(callers[core])} direct importers."
            " Case work, supervisory review and the transmittal sit in one"
            " class. The transmittal part (with server/export/snapqcs) is"
            " the cleanest service to split out first."
        )
    busiest = sorted(readers, key=lambda t: -len(readers[t]))[:2]
    obs.append(
        "Most shared tables: "
        + "; ".join(
            f"{t} is read by {len(readers[t])} modules and"
            f" written by {len(writers[t])}"
            for t in busiest
        )
        + ". A change to either table's columns reaches every reader."
    )
    obs.append(
        "Unresolved by the extractor: "
        + (", ".join(stats["dyn_sql"]) or "none")
        + " builds table names at run time (FROM ${...}), so its table reads"
        f" are missing; {stats['unmatched_api']} portal /api strings match no"
        " declared route. Dead-end claims were suppressed for "
        + "; ".join(f"{k} ({len(v)})" for k, v in stats["suppressed"].items())
        + "."
    )
    only_tests = [m for m in doc["deadEnds"] if stats["test_users"][m]]
    if only_tests:
        obs.append(
            f"{', '.join(only_tests)} has no importer outside test/; only"
            f" the test suite uses it ({sum(stats['test_users'][m] for m in only_tests)}"
            " test imports). It can move under test/ or be marked test-only."
        )
    py = [e for e in doc["edges"] if e["source"].startswith("ml_pipeline/")]
    obs.append(
        f"ml_pipeline has {len(py)} edges to the rest of the system. The"
        " Extra check list runs on the rule list in"
        " server/domain/second_look_rules, not on a model built by"
        " ml_pipeline."
    )
    obs.append(
        "Two hand-offs leave the platform as files with no sending code:"
        " the SNAP-QCS transmittal file (server/export/snapqcs) is never"
        " uploaded to FNS, and letter batches go to a mail house as CSV and"
        " PDF files."
    )
    return obs[:7]


# Persona flows: business steps mapped to node ids. checked_flows drops
# any id the extraction did not find, so a stale id shows in the summary.
FLOWS = [
    {
        "name": "A QC reviewer pulls a sampled SNAP case and records a finding",
        "persona": "QC reviewer",
        "description": (
            "A reviewer opens a case from the monthly sample, does the"
            " review under 7 CFR 275 and saves the finding and variance."
        ),
        "steps": [
            (
                "The month's sample list is loaded",
                [
                    "server/routes/sample",
                    "server/domain/sample_service",
                    "sample_frames",
                    "sample_list",
                ],
            ),
            (
                "The reviewer opens the case list and picks an assigned case",
                [
                    "screen:cases",
                    "portal/pages/cases",
                    "server/routes/cases",
                    "server/domain/cases",
                    "cases",
                ],
            ),
            (
                "The case page shows the household record and documents",
                [
                    "screen:case/:id",
                    "portal/pages/case_page",
                    "server/routes/case_file",
                    "server/domain/case_file",
                ],
            ),
            (
                "The reviewer enters the finding on the finding form",
                [
                    "portal/pages/finding_form",
                    "server/routes/cases",
                    "server/domain/cases",
                ],
            ),
            (
                "The finding is checked against the Handbook codes and the"
                " variance is computed",
                [
                    "server/domain/findings",
                    "server/domain/calc",
                    "server/domain/qc_rules",
                ],
            ),
            (
                "The finding is saved in the case record and the work log",
                ["cases", "case_events", "case_results"],
            ),
            (
                "Each read and change is written to the audit log",
                ["server/audit/chain", "audit_log"],
            ),
        ],
    },
    {
        "name": "A supervisor checks a finding before it goes to FNS",
        "persona": "QC supervisor",
        "description": (
            "A supervisor reviews a finished case, clears it or sends it"
            " back, then approves the transmittal file for FNS."
        ),
        "steps": [
            (
                "The supervisor opens the review list",
                [
                    "screen:review",
                    "portal/pages/review",
                    "server/routes/cases",
                ],
            ),
            (
                "In supervisory review the supervisor approves the finding or"
                " sends it back",
                [
                    "server/domain/cases",
                    "clearances",
                    "hitl_tasks",
                    "cases",
                ],
            ),
            (
                "Approved cases are drafted into a transmittal",
                [
                    "screen:transmittal",
                    "portal/pages/manage",
                    "server/routes/transmittals",
                    "server/domain/cases",
                    "server/export/snapqcs",
                ],
            ),
            (
                "A second person approves the transmittal",
                ["server/domain/cases", "transmittals"],
            ),
            (
                "Upload to FNS SNAP-QCS: no code; staff upload the file"
                " outside the platform",
                ["server/export/snapqcs"],
            ),
        ],
    },
    {
        "name": "An agency analyst works the Extra check list",
        "persona": "Agency analyst",
        "description": (
            "An analyst runs the error check over a month of cases and"
            " works the list of cases flagged for a second look."
        ),
        "steps": [
            (
                "The analyst opens the Extra check list",
                [
                    "screen:second-look",
                    "portal/pages/second_look_list",
                    "server/routes/second_look",
                ],
            ),
            (
                "A run scores the month's cases with the approved rule list",
                [
                    "server/domain/second_look_service",
                    "server/domain/second_look_features",
                    "server/domain/second_look_rules",
                    "second_look_runs",
                    "second_look_predictions",
                ],
            ),
            (
                "Flagged cases and a random comparison group form the work"
                " list",
                ["second_look_worklist", "hitl_tasks"],
            ),
            (
                "The analyst assigns each flagged case and records a decision",
                [
                    "portal/pages/second_look_case_panel",
                    "server/domain/second_look_service",
                    "second_look_assignments",
                    "second_look_dispositions",
                ],
            ),
            (
                "Results are watched for drift and fairness",
                ["server/domain/model_monitoring"],
            ),
            (
                "Model from ml_pipeline: no code; the list runs on rules,"
                " not a trained model",
                ["ml_pipeline/build_public_qc"],
            ),
        ],
    },
    {
        "name": "A staff member sends a letter to a household",
        "persona": "Caseworker or QC reviewer",
        "description": (
            "A staff member picks an approved letter, merges the case"
            " details, checks the address and prints it for mailing."
        ),
        "steps": [
            (
                "The staff member opens Letters and picks a case",
                [
                    "screen:letters",
                    "portal/pages/letters",
                    "server/routes/letters",
                ],
            ),
            (
                "The approved template is merged with the case details",
                [
                    "server/domain/letters",
                    "letter_templates",
                    "cases",
                ],
            ),
            (
                "Reading level and address are checked",
                [
                    "server/domain/reading_level",
                    "server/domain/address_check",
                    "letter_checks",
                ],
            ),
            (
                "The letter and its PDF are saved, with a contact entry",
                [
                    "server/domain/letters_pdf",
                    "letters",
                    "letter_pdfs",
                    "contacts",
                ],
            ),
            (
                "Letters are grouped into a batch for printing",
                ["server/domain/letters", "letter_batches"],
            ),
            (
                "Mailing: no code; the mail house receives the batch files",
                ["letter_batches"],
            ),
        ],
    },
]
MISSING = []


def checked_flows(leaf_ids):
    out = []
    for f in FLOWS:
        steps = []
        for label, nodes in f["steps"]:
            MISSING.extend(n for n in nodes if n not in leaf_ids)
            steps.append(
                {"label": label, "nodes": [n for n in nodes if n in leaf_ids]}
            )
        out.append(
            {
                **{k: f[k] for k in ("name", "persona", "description")},
                "steps": steps,
            }
        )
    return out


def summary(doc, stats, out_dir):
    leaves = [x for d in doc["root"]["children"] for x in d["children"]]
    by_kind = defaultdict(int)
    for x in leaves:
        by_kind[x["kind"]] += 1
    edge_kind = defaultdict(int)
    for e in doc["edges"]:
        edge_kind[e["kind"]] += 1
    print(f"wrote {out_dir / 'topology.json'}")
    print(f"domains: {len(doc['root']['children'])}")
    for d in doc["root"]["children"]:
        loc = sum(x["loc"] for x in d["children"] if x["kind"] != "datastore")
        print(f"  {d['name']:<34} {len(d['children']):>4} leaves {loc:>7} loc")
    print(
        "leaves by kind: "
        + ", ".join(f"{k} {v}" for k, v in sorted(by_kind.items()))
    )
    print(
        "edges by kind: "
        + ", ".join(f"{k} {v}" for k, v in sorted(edge_kind.items()))
    )
    print(
        f"fastify routes: {sum(stats['routes'].values())} in {len(stats['routes'])} modules"
    )
    print(f"entry points: {len(doc['entryPoints'])}")
    print(f"dead-end candidates: {len(doc['deadEnds'])} {doc['deadEnds']}")
    for k, v in stats["suppressed"].items():
        print(f"  suppressed, {k}: {', '.join(v)}")
    print("observations:")
    for o in doc["observations"]:
        print(f"  - {o}")
    print("flows:")
    for f in doc["flows"]:
        print(f"  {f['name']} ({len(f['steps'])} steps)")
        for s in f["steps"]:
            print(f"    - {s['label']}")
    if MISSING:
        print(f"flow ids not found: {sorted(set(MISSING))}")


if __name__ == "__main__":
    sys.exit(main(sys.argv))
