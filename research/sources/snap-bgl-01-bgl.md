Source: https://www.bettergovernmentlab.org/resources/snap
Title: SNAP Quality Control Resources for States | Better Government Lab
Fetched: 2026-11-11T10:19:36.519Z

top of page

Resource

## SNAP Quality Control Resources for States

![](https://static.wixstatic.com/media/ecfab4_4fa7878a845d401c91858237802b2926~mv2.jpg/v1/fill/w_927,h_425,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/Screenshot%202026-01-23%20154926.jpg)

### Highlights

The One Big Beautiful Bill (HR1) passed in July, 2025 dramatically altered how the supplemental nutrition assistance program (SNAP) is implemented by states. Among the changes, HR1 requires states to pay large penalties based on their SNAP payment error rate (PER). Based on existing error rates, 43 states will face penalties, with two thirds of states facing severe penalties of over $100 million a year.

In an effort to reduce penalties associated with SNAP error rates, Better Government Lab members are working collaboratively with a non-profit coalition to assist states in their response to HR1. Part of this effort includes leveraging analytic models built from historical state SNAP Quality Control (QC) data, to help agencies identify process or system improvements and prioritize cases for review - thereby improving SNAP error rates and reducing impending financial penalties.

This resource page includes data visualization tools, modeling tips, and lessons gathered from States to support the work of QC data modeling nationwide.

## Implementation Resources

#### SNAP Data Modeling Workshops (Safety Net Response Network)

The Better Government Lab, SCALE Lab at Yale, and Aspen Financial Security Program are convening a group of research and data analytics staff involved in SNAP QC data modeling to foster collaboration and share modeling practices among state agencies in response to HR1.

- [March 2, 2026](https://drive.google.com/file/d/1nklEAoV6UoniTCdV15_IiSP_ll6_60n7/view?usp=sharing)\- Predictive Analytics for SNAP PER Reduction

- [March 30, 2026](https://drive.google.com/file/d/1keSJCJnKRLe4YfSdhaauf3RpV4Po0fMX/view?usp=drive_link)\- Feature Engineering for Prioritizing Case Reviews

- [April 20, 2026](https://safetynetresponse.org/blog/promising-practices-in-snap-per-reduction-a-state-case-study/)\- Case study on one state's improvements to their pre-auth review process

- [June 3, 2026](https://docs.google.com/presentation/d/1eCmnpBH7pCfhika7-nVfSYRzbSAMVbCYjpPYQ91uqro/edit?usp=sharing) \- _Evaluation discussion_

- _Also see our summary:_ [Promising Practices in SNAP PER Reduction: Data-Driven Preauthorization Reviews](https://safetynetresponse.org/blog/promising-practices-in-snap-per-reduction-data-driven-preauthorization-reviews/)


If you work at a state agency on predictive modeling, you are welcome to **sign up for these workshops using** [**this form**](https://docs.google.com/forms/d/e/1FAIpQLSemHSFKS1ROPgAxfMCWrEdxfUfugWgBuH7axn2aM2G-SPS7yQ/viewform).

#### State-Specific Excel Workbooks with Flagging Rules for Improving Secondary Review

We've just released our V1 Excel workbooks containing predefined flagging rules for 46 states. They contain rules from predictive models fit on state and national data and the purpose is to have agencies to select among those rules using expertise and by testing them with newer, more comprehensive data. The workbooks contain instructions in the "Start Here" tab, but we'll be releasing slides and a video to accompany them soon. [Go here to download the workbooks](https://github.com/giannella/snap_qc/releases/tag/v2.6.0).

#### Uncapped Benefit Analysis

We've been exploring a variable that is easy to create and that we encourage agencies to explore as an exclusion criterion or simply to improve model performance. The basic idea is to create a variable that reflects an "uncapped benefit calculation". The intuition is that for households where their deductions are higher than their income, the larger that gap is, the less likely it is for that household to have a payment error that counts towards PER.

This variable allows you to identify the households that would require disproportionately large mistakes in their benefits determination before they could affect the PER. We believe this variable is straightforward to create with readily available data, and has the potential to noticeably improve the odds that a flagged case has an error. [Read more about uncapped benefit analysi](https://drive.google.com/file/d/14VplWdvlzZrHv5vDYZbyzOYbg0qXVJea/view?usp=sharing) s including information on how to create this variable.

#### SNAP Error Prediction with Regression Trees

[Open source code implementing regression trees](https://github.com/giannella/snap_qc) to find rules at the [state](https://github.com/giannella/snap_qc/tree/main/state_income_error_trees_any_timeper/using_uncapped_ben_rel_max) and [national](https://github.com/giannella/snap_qc/tree/main/income_error_trees) level that can be optimized using internal state data. The national data, which is probably most helpful for finding general rules, focuses on over- and under-issuance income errors. Modeling "buffers" (i.e., how much a case can change before it has an error), can help to increase precision by excluding cases and examples of that can be found [here](https://github.com/giannella/snap_qc/tree/main/state_income_error_trees_any_timeper/using_uncapped_ben_rel_max)(see end of notes from [March 30 workshop](https://drive.google.com/file/d/1keSJCJnKRLe4YfSdhaauf3RpV4Po0fMX/view?usp=drive_link) for details).

## Resources for Policymakers

#### SNAP QC Error Viewer

This application visualizes Quality Control (QC) errors in Supplemental Nutrition Assistance Program (SNAP) cases, which are sampled and reviewed by state and federal auditors. Note that the underlying data from SNAPQCdata.net excludes cases where the household was found to be ineligible, which means that many errors are not represented here.

Use the **Error Pathways tab** to examine how errors occurred and what caused them, **Error Demographics** to see which groups were most affected, and **Error Severity** to assess the financial impact of different error categories. The **Pivot Table** and **Base Rates tabs** provides a customizable table that summarizes SNAP QC errors by selected categories.

[Click here to use the SNAP QC Error viewer (will open new page).](https://bettergovernmentlab.shinyapps.io/snap-qc-shiny/)

#### SNAP PER Cost Share Projection: Impact of Removing the QC Tolerance Threshold QC Error Viewer

Congress is considering removing the SNAP QC tolerance threshold, which excludes small errors (currently $58 or less) from a state's payment error rate (PER). Beginning in FY28, states with error rates exceeding 6%, 8%, and 10% will need to cover 5%, 10%, and 15% of benefits issued, respectively. This tool uses the most recent available data (FY23 and FY24) to project the potential impact of removing the tolerance threshold in terms of those cost shares.

[Click here to use the SNAP PER Cost Share Projections viewer (will open new page).](https://giannella.github.io/SNAP_estimated_error_rates/)

bottom of page