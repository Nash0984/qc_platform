# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Hand-transcribed Arizona regression tree from Arizona_reg_2017_2023_any_timeper.png (Georgetown Better Government Lab). Each node is (mean error, n cases, feature, operator, threshold, yes branch, no branch) and each leaf is (mean, n); the left branch is where the split condition is true. Read by check.py and build.py.
# @module tools/trees/AZ
# @remarks
# Data handled: none; aggregate averages and case counts from public SNAP QC data, with no individual records or personal data.
# Access: none; plain data file loaded by check.py and build.py, with no credentials.
L=lambda m,n:(m,n)
TREE=(16,4253,'earned_by_hh_size','<',53,
 (7.5,3068,'gross_by_hh_size','<',55,
  (0.066,1537,'earned_by_hh_size','<',49,
   (0.031,1527,'unearned_by_hh_size','<',39, L(0,1489),
    (1.3,38,'deductions_by_hh_size','>=',54, L(0,30), L(6,8))),
   L(5.4,10)),
  (15,1531,'rawben_rel_max','<',0.83,
   (6.8,1069,'deductions_by_hh_size','>=',60,
    (5.5,1008,'shelter_expenses','<',784,
     (3.9,801,'deductions_by_hh_size','<',638, L(3.7,794), L(25,7)),
     (12,207,'deductions_by_hh_size','>=',174, L(6.8,171), L(35,36))),
    (29,61,'deductions_by_hh_size','<',56,
     (19,54,'deductions_by_hh_size','>=',41, L(9.8,44), L(57,10)),
     L(109,7))),
   (34,462,'deductions_by_hh_size','>=',89,
    (25,390,'unearned_by_hh_size','<',160,
     (3.4,135,'rawben_rel_max','>=',0.97, L(0.81,125), L(36,10)),
     (36,255,'deductions_by_hh_size','>=',451, L(7.7,100), L(54,155))),
    (84,72,'shelter_expenses','<',384,
     (57,62,'rawben_rel_max','<',1, L(15,42), L(145,20)),
     L(249,10))))),
 (39,1185,'shelter_to_gross_income_ratio','<',2,
  (35,1134,'shelter_expenses','<',1336,
   (29,959,'deductions_by_hh_size','>=',135,
    (23,816,'gross_by_hh_size','<',194, L(0,76),
     (25,740,'earned_by_hh_size','>=',243, L(22,653), L(49,87))),
    (60,143,'utilities','<',391,
     (51,129,'gross_by_hh_size','>=',217, L(32,80), L(80,49)),
     L(149,14))),
   (68,175,'rawben_rel_max','<',0.96,
    (58,159,'deductions_by_hh_size','>=',202,
     (45,132,'utilities','<',420, L(28,96), L(91,36)),
     (124,27,'earned_by_hh_size','<',311, L(35,11), L(185,16))),
    L(165,16))),
  (132,51,'deductions_by_hh_size','>=',170,
   (63,43,'earned_by_hh_size','<',195, L(0,28), L(181,15)),
   L(502,8))))
