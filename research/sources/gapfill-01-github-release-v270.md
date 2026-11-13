Source: https://github.com/giannella/snap_qc/releases/tag/v2.7.0
Title: Release v2.7.0: Harmonize dollar amounts across years with dollar values in rules · giannella/snap_qc · GitHub
Fetched: 2026-11-11T12:56:55.428Z

[Skip to content](https://github.com/giannella/snap_qc/releases/tag/v2.7.0#start-of-content)

You signed in with another tab or window. [Reload](https://github.com/giannella/snap_qc/releases/tag/v2.7.0) to refresh your session.You signed out in another tab or window. [Reload](https://github.com/giannella/snap_qc/releases/tag/v2.7.0) to refresh your session.You switched accounts on another tab or window. [Reload](https://github.com/giannella/snap_qc/releases/tag/v2.7.0) to refresh your session.Dismiss alert

{{ message }}

# v2.7.0: Harmonize dollar amounts across years with dollar values in rules

[Latest](https://github.com/giannella/snap_qc/releases/latest)

[Latest](https://github.com/giannella/snap_qc/releases/latest)

Compare

# Choose a tag to compare

## Sorry, something went wrong.

Filter

Loading

## Sorry, something went wrong.

### Uh oh!

There was an error while loading. [Please reload this page](https://github.com/giannella/snap_qc/releases/tag/v2.7.0).

## No results found

[View all tags](https://github.com/giannella/snap_qc/tags)

![@giannella](https://avatars.githubusercontent.com/u/8473109?s=40&v=4)[giannella](https://github.com/giannella)

released this

Oct 6
07 Oct 00:55


·
[3 commits](https://github.com/giannella/snap_qc/compare/v2.7.0...main)
to main
since this release


[v2.7.0](https://github.com/giannella/snap_qc/tree/v2.7.0)

[`eedb3f5`](https://github.com/giannella/snap_qc/commit/eedb3f5027d1e22905c69734a96635c46d031033)

Download your state's workbook below (`SNAP_flagging_rules_<ST>.xlsb`) and see the "Start Here" tab for instructions.

**What changed since v2.6.0**

- Using the REVIEW\_FISCAL\_YEAR field, the workbook automatically inflates values for specific case fields (e.g., earned and unearned income, rent) so that they harmonize with the values in rules. This relies on the same CPI-U adjustment that FNA uses for COLA tables.
- Supports pasting in FY27 cases for flagging in the workbook (see the "Start Here" tab for instructions).
- To benchmark how this affected performance relative to v2.6, we mined rules on FY17-19 data and tested them on FY22 (i.e., same gap as FY22-24 to FY27) and found that it raised precision about 7% and error dollars caught 14-16%, depending on the desired number of cases to review.
- Every rule list was re-mined, so rules and rule numbers differ from v2.6.0. Please re-download.
- Thanks to a suggestion from MI, we shifted the workbooks to xlsb format, which makes them much more responsive. Reach out if you still need xlsx format.

DC and Georgia are still not included, for the reason given with v2.6.0. Reach out if you're from DC or Georgia and would like to see the workbooks ( [eric.giannella@georgetown.edu](mailto:eric.giannella@georgetown.edu)).

Code users: see [CHANGELOG.md](https://github.com/giannella/snap_qc/blob/v2.7.0/CHANGELOG.md).

Assets49

- [SNAP\_flagging\_rules\_AL.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_AL.xlsb)



sha256:44026662bc9e0f2c3e60c50682c5b3027d53fd72e13e0f0a037dc14c18e030b9



7.24 MBOct 72026-10-07T23:31:17Z

- [SNAP\_flagging\_rules\_AR.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_AR.xlsb)



sha256:2b580fb3861f80616714dccb10cdf73b04497828149cffca2566104e436a4d84



6.6 MBOct 72026-10-07T23:31:17Z

- [SNAP\_flagging\_rules\_AZ.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_AZ.xlsb)



sha256:cbc5696a65bcdd98632764aa590c5ff5c9a326db453637547149a5b06015f0c6



4.01 MBOct 72026-10-07T23:31:17Z

- [SNAP\_flagging\_rules\_CA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_CA.xlsb)



sha256:da65d930af657b7b71616e6c21c461a5b5038cb70963e238689f6678aa74c9fa



5.48 MBOct 72026-10-07T23:31:17Z

- [SNAP\_flagging\_rules\_CO.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_CO.xlsb)



sha256:20998feae104e0d52068dc7608e0407a2060e0ed5615c1e5289f571423a086a0



6.46 MBOct 72026-10-07T23:31:17Z

- [SNAP\_flagging\_rules\_CT.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_CT.xlsb)



sha256:9a678c3034353aa0c10baa2be82f38129adbf5a2099ffa327178e553fa145a03



5.82 MBOct 72026-10-07T23:31:19Z

- [SNAP\_flagging\_rules\_DE.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_DE.xlsb)



sha256:1fe695a08f27449cde83d5900d0dc9da13273ab4aca18266b2cc2d8ae6d8b3af



2.74 MBOct 72026-10-07T23:31:21Z

- [SNAP\_flagging\_rules\_FL.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_FL.xlsb)



sha256:c12adbc3c0197c92224edcb248a9e4f000d4af324bf0a5ed7f26e413bd7f2b6a



4.28 MBOct 72026-10-07T23:31:22Z

- [SNAP\_flagging\_rules\_IA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_IA.xlsb)



sha256:7f85f1ca42393776aff0fd90e29b613e5c2afd999e952d231022eb8b5cecd2c5



7.59 MBOct 72026-10-07T23:31:22Z

- [SNAP\_flagging\_rules\_ID.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_ID.xlsb)



sha256:6ec63f365785155f2abd69338b817576afb1e4bb75f70b9c6765f619e095e3e2



6.04 MBOct 72026-10-07T23:31:22Z

- [SNAP\_flagging\_rules\_IL.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_IL.xlsb)



sha256:a40013b54e9268d9eb3be05098ab2073433184c15db8bbb97e7a662e0a7c9301



3.98 MBOct 72026-10-07T23:31:22Z

- [SNAP\_flagging\_rules\_IN.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_IN.xlsb)



sha256:3cc44743bc1d5f8a9020245fe9d032469478ae6347278e864130446b1880b467



4.35 MBOct 72026-10-07T23:31:23Z

- [SNAP\_flagging\_rules\_KS.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_KS.xlsb)



sha256:5abc2625b91662427df7aa95ad2421d1f130985df315348ff388bd1ec5a1b7f8



6.74 MBOct 72026-10-07T23:31:24Z

- [SNAP\_flagging\_rules\_KY.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_KY.xlsb)



sha256:5a1ba4cccbed741d68b9a1d13c57d345873cb22ba43c327ef06ab6abf3607860



6.92 MBOct 72026-10-07T23:31:24Z

- [SNAP\_flagging\_rules\_LA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_LA.xlsb)



sha256:59f980b0cc35469b8a38c1bb7981688670bc25deed27a2b7c0f60344ecdc568c



6.88 MBOct 72026-10-07T23:31:25Z

- [SNAP\_flagging\_rules\_MA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MA.xlsb)



sha256:84b8cb878fbd5adb8c615209986f2c011391fc7b5dff6a8422f517f27aaed428



5.11 MBOct 72026-10-07T23:31:25Z

- [SNAP\_flagging\_rules\_MD.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MD.xlsb)



sha256:7e3a346b5bde793421a513c69d234281adc7dca8cebe1a2e24f226863d089a91



3.09 MBOct 72026-10-07T23:31:25Z

- [SNAP\_flagging\_rules\_ME.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_ME.xlsb)



sha256:d8d6a5d1ec159e370a256ba16ff641cf1bf6a9094bb049310cabe089d62ec461



6.31 MBOct 72026-10-07T23:31:26Z

- [SNAP\_flagging\_rules\_MI.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MI.xlsb)



sha256:a1e90cf8a324ea4a284eed66401f6ad238dd609252458f0faba46b09946256f0



5.38 MBOct 72026-10-07T23:31:26Z

- [SNAP\_flagging\_rules\_MN.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MN.xlsb)



sha256:bc0b08998f9f23531d20086eb9ddd514d67ff1d5a3d2e7f28a1df27932187c20



5.55 MBOct 72026-10-07T23:31:27Z

- [SNAP\_flagging\_rules\_MO.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MO.xlsb)



sha256:3f7adcd1028dd5644b34357ef85605c064a3936b45d0b090643a2145af3a43ec



5.41 MBOct 72026-10-07T23:31:27Z

- [SNAP\_flagging\_rules\_MS.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MS.xlsb)



sha256:9426c3b48944af82aba26d8f41f3daa51a13b12ce3a1e0ebe83d6b8bf2303577



4.26 MBOct 72026-10-07T23:31:28Z

- [SNAP\_flagging\_rules\_MT.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_MT.xlsb)



sha256:0b6be5036fcf1d5298694432fab485bc1387ef2d947902e1ec22d6a503ae0921



4.77 MBOct 72026-10-07T23:31:28Z

- [SNAP\_flagging\_rules\_NC.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NC.xlsb)



sha256:4931c799d224d70a45a4ea147daa55cb319b63b49c789fde851224f622c8f767



7.45 MBOct 72026-10-07T23:31:28Z

- [SNAP\_flagging\_rules\_ND.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_ND.xlsb)



sha256:7c4143041e0ccea723816afd97a058fb326971a8310220e396a0e21a6ca2772a



3.49 MBOct 72026-10-07T23:31:29Z

- [SNAP\_flagging\_rules\_NE.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NE.xlsb)



sha256:f7c5ec0b0636eb6b920081c9c026a415934dc63aa059a69d175610388929ed29



7.15 MBOct 72026-10-07T23:31:30Z

- [SNAP\_flagging\_rules\_NH.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NH.xlsb)



sha256:8b0608e6d151400ac201f7e4262fb623dab1bed4487a8590a62f211d4fd3d7bb



4.38 MBOct 72026-10-07T23:31:30Z

- [SNAP\_flagging\_rules\_NJ.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NJ.xlsb)



sha256:dbb16b099b1cf1bc30aca6c1f3d62ef38cd2a0173d4b00d734fb451238666a66



4.4 MBOct 72026-10-07T23:31:31Z

- [SNAP\_flagging\_rules\_NM.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NM.xlsb)



sha256:9dd50ff4b79682f6b6d765fa1a1b5cbfde0fd43fb1ba899f05a012c0cd6310e4



4.48 MBOct 72026-10-07T23:31:31Z

- [SNAP\_flagging\_rules\_NV.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NV.xlsb)



sha256:54ebbbea9f612725fd1ff51c0e432936a748f87984b8d0b1326d940dad784615



7.61 MBOct 72026-10-07T23:31:31Z

- [SNAP\_flagging\_rules\_NY.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_NY.xlsb)



sha256:fe0ea54f90da9dee9ba6a88e94172282ddcaaac343b7104256fa3e2dd6b33839



3.69 MBOct 72026-10-07T23:31:32Z

- [SNAP\_flagging\_rules\_OH.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_OH.xlsb)



sha256:435c3b72f2ddc95c4ef717b344ac92918e3b59e7c5ef24efd798a21b7683503f



6.82 MBOct 72026-10-07T23:31:33Z

- [SNAP\_flagging\_rules\_OK.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_OK.xlsb)



sha256:64c1677200092f6482d914bbab9fca7161daac1f9f867a302266618f7ae1baf2



6.02 MBOct 72026-10-07T23:31:33Z

- [SNAP\_flagging\_rules\_OR.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_OR.xlsb)



sha256:089f85b0ae55d07fd82e2f2aed340d4c962ac249c6b0cbb6f11da3e4e077ae9c



3.58 MBOct 72026-10-07T23:31:34Z

- [SNAP\_flagging\_rules\_PA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_PA.xlsb)



sha256:a8d648271c5e796c513032d687a543985cc68229d87086dc61ff8263f78f9436



5.13 MBOct 72026-10-07T23:31:34Z

- [SNAP\_flagging\_rules\_RI.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_RI.xlsb)



sha256:0fd1422ce7f68c3b85afe011b405d6f006cbb358da54f10e5f7f8689e237115a



3.83 MBOct 72026-10-07T23:31:34Z

- [SNAP\_flagging\_rules\_SC.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_SC.xlsb)



sha256:d1c5430d0519b40ede16058d8e7bd601a75b04e1170b3e5113d24ffef5e11e9d



5.04 MBOct 72026-10-07T23:31:35Z

- [SNAP\_flagging\_rules\_SD.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_SD.xlsb)



sha256:d0c3d46feb9b7ec3df83ea8c377bf8746fc8558f7850f8a368492b6b0f47d8c4



4.55 MBOct 72026-10-07T23:31:35Z

- [SNAP\_flagging\_rules\_TN.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_TN.xlsb)



sha256:f7eeb0b5fe97f1e6124301f0113a5dfcd077016a02f9065fe3bdaa3c872821d9



7 MBOct 72026-10-07T23:31:36Z

- [SNAP\_flagging\_rules\_TX.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_TX.xlsb)



sha256:bef5b75dc0be3dcf6d5f1a750c635528fed62e4d3a6b2b54a48c64b7c4e8e592



5.22 MBOct 72026-10-07T23:31:36Z

- [SNAP\_flagging\_rules\_UT.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_UT.xlsb)



sha256:f805cd0a9c7ba7b0d1f238135d4eb36129403bb3f056d088870ead5e3ce1fd91



7.81 MBOct 72026-10-07T23:31:36Z

- [SNAP\_flagging\_rules\_VA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_VA.xlsb)



sha256:60c4d6191c86ecde5547ecaca1fc7dd614f07a0231c801058b5c3a04670f1876



3.92 MBOct 72026-10-07T23:31:37Z

- [SNAP\_flagging\_rules\_VT.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_VT.xlsb)



sha256:9221720a7ac7efec9b36b3af39dbc6b55fb28cb8060e0abc123396e76b85512d



4.54 MBOct 72026-10-07T23:31:38Z

- [SNAP\_flagging\_rules\_WA.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_WA.xlsb)



sha256:25fa983124adc068c8918c28d2c57f236332e2b5bc41f0cfa4f827e370a9f765



4.99 MBOct 72026-10-07T23:31:40Z

- [SNAP\_flagging\_rules\_WI.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_WI.xlsb)



sha256:ee890836f05adb230c7dd1e5a276096c49565f312b1ef85e2d0aaaa80669d1b2



8.94 MBOct 72026-10-07T23:31:39Z

- [SNAP\_flagging\_rules\_WV.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_WV.xlsb)



sha256:c6df693872c0f5c1a7cbb6aac12e5824685657f1e9ad82179df98f3249d43bb6



5.48 MBOct 72026-10-07T23:31:39Z

- [SNAP\_flagging\_rules\_WY.xlsb](https://github.com/giannella/snap_qc/releases/download/v2.7.0/SNAP_flagging_rules_WY.xlsb)



sha256:199aed824e930b78a308c3cc7d1a4e4750ba14eff965afb49bd2e28fb6ab6ff5



2.25 MBOct 72026-10-07T23:31:40Z

- [Source code (zip)](https://github.com/giannella/snap_qc/archive/refs/tags/v2.7.0.zip)

Oct 62026-10-07T00:52:23Z

- [Source code (tar.gz)](https://github.com/giannella/snap_qc/archive/refs/tags/v2.7.0.tar.gz)

Oct 62026-10-07T00:52:23Z


All reactions

You can’t perform that action at this time.