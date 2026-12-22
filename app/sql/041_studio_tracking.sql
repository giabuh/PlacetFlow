-- SPDX-License-Identifier: Apache-2.0
-- Customer history belongs to the account that submitted it. Link expiry stops new submissions.
CREATE OR REPLACE FUNCTION api.studio_customer_history(p_customer text, p_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid, course text, received timestamptz, heading text, revision integer, state text,
              run text, definition text) LANGUAGE sql STABLE AS $$
  SELECT i.id,i.course,i.received,coalesce(i.public_heading,'Đăng ký khóa học'),i.revision,
    CASE WHEN e.run IS NOT NULL AND placement.source ? 'payment' THEN 'processing'
      WHEN e.run IS NOT NULL THEN 'placement' WHEN i.enrollment IS NOT NULL THEN 'processing'
      WHEN i.phone IS NULL THEN 'closed' ELSE 'received' END,
    CASE WHEN p_id IS NOT NULL THEN e.run END,CASE WHEN p_id IS NOT NULL THEN placement.definition END
  FROM api.studio_interest i
  LEFT JOIN api.studio_enrollment e ON e.app_id=i.app_id AND e.id=i.enrollment
  LEFT JOIN api.studio_release placement ON placement.app_id=e.app_id AND placement.revision=e.revision
  WHERE i.customer=p_customer AND (p_id IS NULL OR i.id=p_id)
  ORDER BY i.received DESC,i.id LIMIT 100
$$;
REVOKE ALL ON FUNCTION api.studio_customer_history(text,uuid) FROM PUBLIC,anon,app_user;
GRANT EXECUTE ON FUNCTION api.studio_customer_history(text,uuid) TO app_service;
