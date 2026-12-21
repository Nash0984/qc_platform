// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Verifies resumable, hash-bound native workbook capture using isolated synthetic connector fixtures.
 * @module rules.sheets_capture.test
 * @remarks
 * Data handled: invented workbook metadata and grid values in temporary directories.
 * Access: local test only; no credentials or external provider calls.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

const setup = String.raw`
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const {captureKnownSheets}=await import(pathToFileURL(path.resolve('tools/dev/capture_known_sheets.mjs')));
const folder=await mkdtemp(path.join(tmpdir(),'qc-sheet-capture-'));process.chdir(folder);
await mkdir('generated-artifacts/queues',{recursive:true});
await writeFile('generated-artifacts/queues/sheets-known-source-ids.json',JSON.stringify({pending:[{id:'synthetic_workbook'}]}));
const body={spreadsheetId:'synthetic_workbook',properties:{title:'Synthetic'},sheets:[{properties:{sheetId:1,gridProperties:{rowCount:1,columnCount:1}},data:[{rowData:[{values:[{userEnteredValue:{formulaValue:'=IF(A1>2000,1,0)'},note:'Synthetic source note',unfamiliar:{keep:true}}]}]}]}],unfamiliarRoot:'retained'};
let sheetRequests=0;
const sheets=async()=>{sheetRequests++;return new Response(JSON.stringify(body));};
const meta=version=>new Response(JSON.stringify({id:'synthetic_workbook',version,size:'10',mimeType:'application/vnd.google-apps.spreadsheet'}));
const destination='generated-artifacts/source-census/sheets/portfolio/synthetic_workbook';
`;

test("known native workbook capture preserves all fields and reuses verified bytes", () => {
  const output = execFileSync(
    "node",
    [
      "--input-type=module",
      "-e",
      setup +
        String.raw`
try{
 const drive=async()=>meta('1');
 const first=await captureKnownSheets({drive,sheets,limit:1});
 assert.equal(first.captured,1);
 const manifest=JSON.parse(await readFile(destination+'/manifest.json','utf8'));
 const observation=manifest.observations[0];
 const raw=await readFile(destination+'/'+observation.sha256+'.json');
 assert.deepEqual(JSON.parse(raw),body);
 assert.equal(createHash('sha256').update(raw).digest('hex'),observation.sha256);
 assert.equal(observation.inspection,'discovered_unread');
 assert.equal((await captureKnownSheets({drive,sheets,limit:1})).reused,1);
 assert.equal(sheetRequests,1);
 await writeFile(destination+'/'+observation.sha256+'.json','tampered capture');
 await assert.rejects(captureKnownSheets({drive,sheets,limit:1}),/do not match/);
 assert.equal(sheetRequests,1);
 console.log('full-field and hash-bound reuse verified');
}finally{await rm(folder,{recursive:true,force:true});}
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /full-field and hash-bound reuse verified/);
});

test("changing native workbook versions cannot become coherent source claims", () => {
  const output = execFileSync(
    "node",
    [
      "--input-type=module",
      "-e",
      setup +
        String.raw`
try{
 let n=0;const drive=async()=>meta(String(++n));
 assert.equal((await captureKnownSheets({drive,sheets,limit:1})).unstable,1);
 assert.equal((await captureKnownSheets({drive,sheets,limit:1})).unstable,1);
 const manifest=JSON.parse(await readFile(destination+'/manifest.json','utf8'));
 assert.equal(manifest.observations.length,2);
 assert.ok(manifest.observations.every(x=>x.coherent===false));
 assert.equal((await readdir(destination)).filter(x=>x.endsWith('.metadata.json')).length,2);
 assert.equal(sheetRequests,2);
 console.log('version drift and separate provenance retained');
}finally{await rm(folder,{recursive:true,force:true});}
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );
  assert.match(output, /version drift and separate provenance retained/);
});
