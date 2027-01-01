-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @module db/026_remove_sample_data_reset
-- @see docs/TRAINING_ENVIRONMENT.md
-- @remarks
-- Data handled: drops only the stored sample-reset snapshots and reset counters.
-- Access: qcp_owner removes the reset functions and their tables; active case, user and audit tables are untouched.

DROP FUNCTION public.sample_reset_finish(text, jsonb);
DROP FUNCTION public.sample_reset_record(text, text[], text[]);
DROP TABLE public.sample_reset_rows;
DROP TABLE public.sample_reset_state;
