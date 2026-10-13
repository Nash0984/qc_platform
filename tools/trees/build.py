#!/usr/bin/env python3
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Builds config/screening/georgetown-trees.json from the AZ, ME, MD and MO tree files once check.py finds no problems, adding provenance notes and the SHA-256 of each source image.
# @module tools/trees/build
# @remarks
# Data handled: aggregate case-review statistics from public SNAP QC data; the output provenance notes name the author and include his work email address and Drive file IDs; no case-level or client data.
# Access: run by a developer from the repository root; reads the source PNGs from the folder given on the command line and writes under config/screening only with --write; no credentials.
import json,hashlib,sys,os
sys.path.insert(0,os.path.dirname(__file__))
from check import load,walk
if len(sys.argv)<2: sys.exit('usage: build.py <folder holding AZ.png ME.png MD.png MO.png> [--write]')
D=os.path.join(sys.argv[1],'')
OUT='config/screening/georgetown-trees.json'
meta={'AZ':('Arizona','1tFBmHOhVwoBjaB813vORKp47b0kH-Qqp'),'ME':('Maine','1FhYV3_dSzX3VYHJTBT828XsZs5reaSJ7'),
      'MD':('Maryland','11wR1pIa1uUlw0HNd7ZPWZEbXtkQhaw1J'),'MO':('Missouri','1ndzZevCF6C9w6-cwwBJuEOARcMbm6sFv')}
def node(t):
    if len(t)==2: return {'mean':t[0],'n':t[1]}
    m,n,f,op,th,y,no=t
    return {'mean':m,'n':n,'split':{'feature':f,'op':op,'value':th},'yes':node(y),'no':node(no)}
trees=[]
for st,(name,fid) in meta.items():
    t=load(os.path.join(os.path.dirname(__file__),st+'.py')); probs,n,_=walk(t); assert not probs,probs
    trees.append({'jurisdiction':st,'name':name,'n':n,'root':node(t),
      'checks':{'childCountsSumToParent':True,'parentMeanEqualsWeightedChildMean':True},
      'sourceFile':{'driveId':fid,'title':f'{name}_reg_2017_2023_any_timeper.png','sha256':hashlib.sha256(open(D+st+'.png','rb').read()).hexdigest()}})
out={'$comment':'Regression trees for prioritizing SNAP case reviews, built by Eric Giannella (Better Government Lab, Massive Data Institute, McCourt School of Public Policy, Georgetown University) from the public SNAP QC data, FY2017-2023. Transcribed from the PNGs he shared. Screening aid only; not a determination rule.',
 'provenance':{'author':'Eric Giannella, Georgetown University (Better Government Lab)','sharedBy':'eric.giannella@georgetown.edu, email of 2026-02-27 to Graham O\'Neill with the Drive folder 1yjPiOaC4W3TKfrv7ccrF1enjlGfNAZFb',
  'scope':'Errors related to earned or unearned income only; public QC data, ineligible cases excluded (as stated on each image).',
  'outcome':'Mean error amount in dollars per leaf, with n cases.','convention':'Left branch (yes) = split condition true, as drawn by rpart.plot.',
  'transcribedBy':'Claude session 2026-10-11 from the images; automatic checks passed on every split (child n sums to parent n; parent mean equals weighted child mean within rounding)',
  'status':'transcribed_checked_not_reviewed_by_human','reuseTerms':'Shared with Graham O\'Neill by the author; no license text. Written permission for use in a white-label product not yet requested.',
  'featureDefinitions':'Not stated on the images (earned_by_hh_size, rawben_rel_max, etc.). Ask the author before computing features.',
  'jurisdictionsAvailable':['AZ','ME','MD','MO'],'jurisdictionsMissing':'49 of 53; the zip (Drive id 1ni8XCUXNHpY3xO2EVqj3FBBMuhQpTH0l) is over the connector download limit'},
 'trees':trees}
if '--write' not in sys.argv: sys.exit('checked '+str(len(trees))+' trees; run again with --write to save '+OUT)
json.dump(out,open(OUT,'w'),indent=1); print('written',[ (t['jurisdiction'],t['n']) for t in trees])
