# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Hand-transcribed Missouri regression tree from Missouri_reg_2017_2023_any_timeper.png (Georgetown Better Government Lab). Each node is (mean error, n cases, feature, operator, threshold, yes branch, no branch) and each leaf is (mean, n); the left branch is where the split condition is true. Read by check.py and build.py.
# @module tools/trees/MO
# @remarks
# Data handled: none; aggregate averages and case counts from public SNAP QC data, with no individual records or personal data.
# Access: none; plain data file loaded by check.py and build.py, with no credentials.
L=lambda m,n:(m,n)
TREE=(12,3712,'earned_by_hh_size','<',56,
 (5.2,2800,'deductions_by_hh_size','>=',40,
  (4.8,2785,'unearned_by_hh_size','<',43,
   (0.027,1006,'gross_by_hh_size','<',55, L(0,999), L(3.9,7)),
   (7.5,1779,'deductions_by_hh_size','>=',97,
    (5.2,1628,'unearned_by_hh_size','>=',695,
     (1.7,1098,'med_expenses','<',505, L(1.6,1086), L(12,12)),
     (12,530,'unearned_by_hh_size','<',235, L(3.9,202), L(18,328))),
    (32,151,'rawben_rel_max','<',1,
     (22,128,'deductions_by_hh_size','<',92, L(17,118), L(82,10)),
     (89,23,'shelter_expenses','<',56, L(46,16), L(187,7))))),
  L(89,15)),
 (31,912,'deductions_by_hh_size','>=',116,
  (26,831,'deductions_by_hh_size','>=',521,
   (9.8,141,'gross_by_hh_size','<',612,
    (1.4,56,'earned_by_hh_size','<',556,
     (0.19,47,'rawben_rel_max','>=',0.98, L(0,40), L(1.3,7)),
     L(7.7,9)),
    (15,85,'rawben_rel_max','<',0.62,
     (8.4,28,'shelter_expenses','<',650, L(1.3,7), L(11,21)),
     (19,57,'rawben_rel_max','>=',1, L(8,25), L(27,32)))),
   (30,690,'shelter_expenses','<',1093,
    (26,558,'gross_by_hh_size','<',197,
     (8,82,'deductions_by_hh_size','>=',176, L(0.66,56), L(24,26)),
     (29,476,'shelter_to_gross_income_ratio','<',1, L(26,439), L(61,37))),
    (47,132,'cat_elig','<',1,
     (36,104,'deductions_by_hh_size','>=',152, L(32,97), L(102,7)),
     (85,28,'utilities','>=',376, L(55,21), L(173,7))))),
  (82,81,'rawben_rel_max','<',0.85,
   (53,63,'gross_by_hh_size','>=',328,
    (36,37,'utilities','<',387,
     (16,22,'shelter_expenses','<',826, L(9.9,14), L(28,8)),
     L(64,15)),
    (78,26,'deductions_by_hh_size','<',82, L(34,11), L(109,15))),
   L(183,18))))
