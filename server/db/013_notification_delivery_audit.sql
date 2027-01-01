-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Records pending audit entries separately from successful notice delivery.
-- @module db/013_notification_delivery_audit
-- Data handled: delivery and audit status only.
-- Access: unchanged from notification_messages.

ALTER TABLE notification_messages ADD COLUMN delivery_audit_pending boolean NOT NULL DEFAULT false;
CREATE INDEX notification_messages_pending_audit
  ON notification_messages (agency_id, sent_at) WHERE delivery_audit_pending;

-- The old retry handler could leave proof of acceptance on a requeued row.
UPDATE notification_messages m
SET status='sent', last_error=NULL, delivery_audit_pending=NOT EXISTS (
  SELECT 1 FROM audit_log a WHERE a.agency_id=m.agency_id AND a.resource_type='notification'
    AND a.resource_id=m.id::text AND a.action='notify.send' AND a.outcome='success'
)
WHERE m.status IN ('scheduled','failed') AND m.sent_at IS NOT NULL AND m.provider_ref IS NOT NULL;
