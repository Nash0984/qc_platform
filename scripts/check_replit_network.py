# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Rejects unexpected public mappings and requires explicit local scanner ports.
# @module scripts/check_replit_network
# @remarks
# Data handled: local port numbers and configuration diagnostics only.
# Access: reads a configuration file; never opens sockets or writes files.

import json
from pathlib import Path
import sys
import tomllib


def check(path: Path) -> list[str]:
    """Return violations of the deliberately limited development network boundary."""
    expected = {3310: None, 3311: None, 5000: 80}
    # Replit may restore forwarding for the registered historical design artifact
    # even when its workflow is stopped. It is not an internal scanner listener.
    optional_artifact_port = 23636
    with path.open("rb") as config_file:
        config = tomllib.load(config_file)
    ports = config.get("ports", [])
    if not isinstance(ports, list):
        return ["ports must be an array of tables"]
    errors = []
    seen = set()
    for entry in ports:
        if not isinstance(entry, dict):
            errors.append("each port entry must be a table")
            continue
        local = entry.get("localPort")
        if type(local) is not int or (
            local not in expected and local != optional_artifact_port
        ):
            errors.append(
                "unexpected local port; review the preview network policy"
            )
            continue
        if local in seen:
            errors.append(f"duplicate local port {local}")
        seen.add(local)
        if entry.get("exposeLocalhost", False) is not False:
            errors.append(f"port {local} must not enable localhost exposure")
        external = entry.get("externalPort")
        if local == optional_artifact_port:
            if "externalPort" in entry and (
                type(external) is not int
                or not 1 <= external <= 65535
                or external in (80, 3310, 3311)
            ):
                errors.append("design artifact has an invalid external mapping")
        elif expected[local] is None:
            if "externalPort" in entry:
                errors.append(
                    f"internal service port {local} must not be mapped externally"
                )
        elif type(external) is not int or external != expected[local]:
            errors.append(
                f"web port {local} has an unexpected external mapping"
            )
    for local in sorted(expected.keys() - seen):
        errors.append(
            f"missing explicit port {local}; auto-detection must not choose it"
        )
    return errors


def main() -> int:
    """Print a machine-readable result and fail closed on invalid configuration."""
    path = Path(sys.argv[1]) if len(sys.argv) == 2 else Path(".replit")
    if len(sys.argv) > 2:
        print(
            "Usage: python3 -I scripts/check_replit_network.py [configuration]",
            file=sys.stderr,
        )
        return 2
    try:
        errors = check(path)
    except (OSError, ValueError):
        errors = ["configuration could not be read as valid TOML"]
    print(
        json.dumps(
            {
                "previewNetwork": "failed" if errors else "passed",
                "errors": errors,
            }
        )
    )
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
