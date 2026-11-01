# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Report half of the topology map: the four persona flows checked
# against the node ids extract_topology.py found, the seven observation
# sentences, and the printed summary. Imported by extract_topology.py.
# @module analysis/qc_platform/topology_report
# @remarks
# Data handled: none; reads the topology document built from source code
# and prints table names, file paths and counts, never settings values.
# Access: none - pure computation and console output, run by a developer.

from collections import defaultdict


def fan(doc, kind, end):
    """Map each edge end of one kind to the set of nodes at its other end."""
    out = defaultdict(set)
    other = "source" if end == "target" else "target"
    for e in doc["edges"]:
        if e["kind"] == kind:
            out[e[end]].add(e[other])
    return out


# Each observation function returns one sentence group, or None when the
# extraction found nothing to say about it.
def hub_observation(_doc, stats):
    """Describe the route modules that receive the whole service hub."""
    hub = stats["hub_routes"]
    if not hub:
        return None
    services = len(stats["wiring"].get(hub[0], ()))
    return (
        f"{len(hub)} route modules ({', '.join(m.split('/')[-1] for m in hub)})"
        " receive the whole shared hub from server/app.ts, so each gets a"
        f" dispatch edge to all {services} hub services. Those edges are an"
        " upper bound."
        " Passing each module only the services it calls would make the"
        " wiring exact."
    )


def core_observation(doc, stats):
    """Describe the size, table writes and importers of server/domain/cases."""
    mods = stats["mods"]
    core = "server/domain/cases"
    if core not in mods:
        return None
    writes_by = fan(doc, "write", "source")
    callers = fan(doc, "call", "target")
    return (
        f"{core} ({mods[core]['loc']:,} lines) writes"
        f" {len(writes_by[core])} tables, including cases, clearances and"
        f" transmittals, and has {len(callers[core])} direct importers."
        " Case work, supervisory review and the transmittal sit in one"
        " class. The transmittal part (with server/export/snapqcs) is"
        " the cleanest service to split out first."
    )


def shared_tables_observation(doc, _stats):
    """Describe the two tables read by the most modules."""
    readers = fan(doc, "read", "target")
    writers = fan(doc, "write", "target")
    busiest = sorted(readers, key=lambda t: -len(readers[t]))[:2]
    return (
        "Most shared tables: "
        + "; ".join(
            f"{t} is read by {len(readers[t])} modules and"
            f" written by {len(writers[t])}"
            for t in busiest
        )
        + ". A change to either table's columns reaches every reader."
    )


def unresolved_observation(_doc, stats):
    """Describe what the extractor could not resolve or suppressed."""
    return (
        "Unresolved by the extractor: "
        + (", ".join(stats["dyn_sql"]) or "none")
        + " builds table names at run time (FROM ${...}), so its table reads"
        f" are missing; {stats['unmatched_api']} portal /api strings match no"
        " declared route. Dead-end claims were suppressed for "
        + "; ".join(f"{k} ({len(v)})" for k, v in stats["suppressed"].items())
        + "."
    )


def test_only_observation(doc, stats):
    """Describe dead-end modules that only tests import."""
    test_users = stats["test_users"]
    only_tests = [m for m in doc["deadEnds"] if test_users[m]]
    if not only_tests:
        return None
    count = sum(test_users[m] for m in only_tests)
    return (
        f"{', '.join(only_tests)} has no importer outside test/; only"
        f" the test suite uses it ({count}"
        " test imports). It can move under test/ or be marked test-only."
    )


def ml_observation(doc, _stats):
    """Describe how many edges join ml_pipeline to the rest of the system."""
    py = [e for e in doc["edges"] if e["source"].startswith("ml_pipeline/")]
    return (
        f"ml_pipeline has {len(py)} edges to the rest of the system. The"
        " Extra check list runs on the rule list in"
        " server/domain/second_look_rules, not on a model built by"
        " ml_pipeline."
    )


def handoff_observation(_doc, _stats):
    """Describe the two hand-offs that leave the platform as files."""
    return (
        "Two hand-offs leave the platform as files with no sending code:"
        " the SNAP-QCS transmittal file (server/export/snapqcs) is never"
        " uploaded to FNA, and letter batches go to a mail house as CSV and"
        " PDF files."
    )


OBSERVATIONS = [
    hub_observation,
    core_observation,
    shared_tables_observation,
    unresolved_observation,
    test_only_observation,
    ml_observation,
    handoff_observation,
]


def observations(doc, stats):
    """Return up to 7 observation sentences that have something to say."""
    found = (make(doc, stats) for make in OBSERVATIONS)
    return [o for o in found if o is not None][:7]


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
        "name": "A supervisor checks a finding before it goes to FNA",
        "persona": "QC supervisor",
        "description": (
            "A supervisor reviews a finished case, clears it or sends it"
            " back, then approves the transmittal file for FNA."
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
                "Upload to FNA SNAP-QCS: no code; staff upload the file"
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


def checked_flows(leaf_ids):
    """Flows with unknown node ids dropped, and the sorted unknown ids."""
    out = []
    missing = set()
    for f in FLOWS:
        steps = []
        for label, nodes in f["steps"]:
            missing.update(n for n in nodes if n not in leaf_ids)
            steps.append(
                {"label": label, "nodes": [n for n in nodes if n in leaf_ids]}
            )
        out.append(
            {
                **{k: f[k] for k in ("name", "persona", "description")},
                "steps": steps,
            }
        )
    return out, sorted(missing)


def kind_counts(items):
    """'kind count' pairs, sorted by kind."""
    counts = defaultdict(int)
    for x in items:
        counts[x["kind"]] += 1
    return ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))


def print_domains(doc):
    """Print each domain with its leaf count and lines of code."""
    print(f"domains: {len(doc['root']['children'])}")
    for d in doc["root"]["children"]:
        loc = sum(x["loc"] for x in d["children"] if x["kind"] != "datastore")
        print(f"  {d['name']:<34} {len(d['children']):>4} leaves {loc:>7} loc")


def print_flows(doc, missing):
    """Print each persona flow, its steps and any flow ids not found."""
    print("flows:")
    for f in doc["flows"]:
        print(f"  {f['name']} ({len(f['steps'])} steps)")
        for s in f["steps"]:
            print(f"    - {s['label']}")
    if missing:
        print(f"flow ids not found: {missing}")


def summary(doc, stats, out_dir):
    """Print the counts, dead ends, observations and flows of the map."""
    leaves = [x for d in doc["root"]["children"] for x in d["children"]]
    routes = stats["routes"]
    print(f"wrote {out_dir / 'topology.json'}")
    print_domains(doc)
    print("leaves by kind: " + kind_counts(leaves))
    print("edges by kind: " + kind_counts(doc["edges"]))
    print(f"fastify routes: {sum(routes.values())} in {len(routes)} modules")
    print(f"entry points: {len(doc['entryPoints'])}")
    print(f"dead-end candidates: {len(doc['deadEnds'])} {doc['deadEnds']}")
    for k, v in stats["suppressed"].items():
        print(f"  suppressed, {k}: {', '.join(v)}")
    print("observations:")
    for o in doc["observations"]:
        print(f"  - {o}")
    print_flows(doc, stats["missing_flow_ids"])


def build_doc(tree, edges, entries, leaf_ids, dead):
    """The topology.json document, with observations and flows left empty."""
    children = [
        {
            "id": "dom:" + dom,
            "name": dom,
            "kind": "domain",
            "children": sorted(leaves, key=lambda x: x["id"]),
        }
        for dom, leaves in sorted(tree.items())
    ]
    return {
        "system": "qc_platform",
        "root": {
            "id": "sys",
            "name": "qc_platform",
            "kind": "system",
            "children": children,
        },
        "edges": [
            {"source": s, "target": t, "kind": k} for s, t, k in sorted(edges)
        ],
        "entryPoints": sorted(entries & leaf_ids),
        "deadEnds": sorted(dead),
        "observations": [],
        "flows": [],
    }
