# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Builds one table from the USDA SNAP QC public-use files for FY2020 to FY2023 and profiles it with the ml-pipeline guard (step 1 of the QC prediction work).
# @module ml_pipeline/build_public_qc
# @remarks
# Data handled: USDA public-use QC records, which USDA publishes with identifiers removed; no State case data.
# Access: run by a developer with npm run ml:build-public; reads the downloaded files and writes to the output folder given.
"""
Step 1 (data inspection) for the QC prediction work.

Builds one table from the USDA SNAP Quality Control Database public-use files (FY2020 period 1, FY2021,
FY2022, FY2023), downloaded from Ag Data Commons, and profiles it with the ml-pipeline guard.

Source facts used here, from the FY 2023 technical documentation (FY2023TechDoc.pdf):
- STATUS: 1 = amount correct, 2 = overissuance, 3 = underissuance.
- AMTERR: "the difference between the benefits the State authorized and the benefits the State should have authorized".
- RAWBEN: "Reported amount of SNAP benefits that the unit was certified to receive during the sample month".
- Cases found ineligible (STATUS = 4), cases with unknown eligibility, and overissuances equal to or above the
  reported benefit are dropped from the edited public file.

Usage: python3 -I build_public_qc.py RAW_DIR OUT_DIR
"""

import sys
from pathlib import Path

import pandas as pd

raw = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)

FILES = {
    "FY2020p1": raw / "qc_pub_fy2020_per1.csv",
    "FY2021": raw / "fy2021" / "qc_pub_fy2021.csv",
    "FY2022": raw / "fy2022" / "qc_pub_fy2022.csv",
    "FY2023": raw / "qc_pub_fy2023.csv",
}

frames = []
for label, path in FILES.items():
    df = pd.read_csv(path, low_memory=False)
    df.columns = [c.upper() for c in df.columns]
    df["SOURCE_FILE"] = label
    frames.append(df)
    print(label, df.shape)

common = sorted(set.intersection(*(set(f.columns) for f in frames)))
print("columns in every file:", len(common))
qc = pd.concat([f[common] for f in frames], ignore_index=True)

# Sample month as a real date (YRMONTH is YYYYMM).
qc["SAMPLE_MONTH"] = pd.to_datetime(
    qc["YRMONTH"].astype(int).astype(str), format="%Y%m"
)
# Profiling target only: any payment error the reviewer recorded, of any size. The training label is decided at step 3.
qc["ANY_ERROR"] = qc["STATUS"].isin([2, 3]).astype(int)

qc.to_parquet(out / "snap_qc_public_fy2020p1_fy2023.parquet", index=False)
print("rows", len(qc), "any-error share", round(qc["ANY_ERROR"].mean(), 4))
