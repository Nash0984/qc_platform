# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Hand-transcribed Maryland regression tree from Maryland_reg_2017_2023_any_timeper.png (Georgetown Better Government Lab). Each node is (mean error, n cases, feature, operator, threshold, yes branch, no branch) and each leaf is (mean, n); the left branch is where the split condition is true. Read by check.py and build.py.
# @module tools/trees/MD
# @remarks
# Data handled: none; aggregate averages and case counts from public SNAP QC data, with no individual records or personal data.
# Access: none; plain data file loaded by check.py and build.py, with no credentials.
L=lambda m,n:(m,n)
TREE=(15,2683,'earned_by_hh_size','<',0.42,
 (6.4,2035,'shelter_expenses','<',1618,
  (4.9,1977,'unearned_by_hh_size','<',82, L(0,747),
   (7.9,1230,'unearned_by_hh_size','>=',179,
    (6,1175,'unearned_by_hh_size','>=',719,
     (2.2,765,'shelter_expenses','<',1432, L(1.9,756), L(27,9)),
     (13,410,'utilities','<',418, L(7.2,309), L(32,101))),
    (47,55,'cert_HH_size_FS_n','>=',3,
     (16,30,'deductions_by_hh_size','>=',54, L(6.1,23), L(50,7)),
     (84,25,'unearned_by_hh_size','<',143, L(41,13), L(131,12))))),
  (56,58,'deductions_by_hh_size','>=',217,
   (29,44,'unearned_by_hh_size','<',511, L(0,20),
    (54,24,'unearned_by_hh_size','>=',809, L(17,17), L(141,7))),
   L(139,14))),
 (40,648,'deductions_by_hh_size','>=',62,
  (33,640,'deductions_by_hh_size','>=',139,
   (25,570,'rawben_rel_max','<',0.13,
    (7.2,114,'cert_HH_size_FS_n','<',3,
     (0.85,100,'utilities','>=',20, L(0.062,65), L(2.3,35)),
     L(52,14)),
    (30,456,'earned_by_hh_size','<',1302,
     (28,444,'shelter_expenses','<',1315, L(22,317), L(43,127)),
     L(89,12))),
   (97,70,'rawben_rel_max','<',0.99,
    (67,58,'shelter_expenses','<',665,
     (50,42,'cert_HH_size_FS_n','>=',5, L(19,17), L(71,25)),
     L(111,16)),
    L(241,12))),
  L(625,8)))
