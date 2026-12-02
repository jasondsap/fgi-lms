-- 12-2-26 (Jason): an admin-only level, per surface. "Internal" always
-- includes FGI staff (and a portal's own Portal Admin); admin_only hides the
-- row on that surface from everyone but users.role = 'admin'.
-- Applied in Neon 12-2-26. Rows flagged the same day: the 32 RCOE newsletters
-- (Sept 2020 - Nov 2024) and Cultural Humility (an4384), all on the fgi surface.
ALTER TABLE resource_visibility ADD COLUMN IF NOT EXISTS admin_only boolean NOT NULL DEFAULT false;

UPDATE resource_visibility rv SET admin_only = TRUE
  FROM resources r, tenants t
 WHERE r.id = rv.resource_id AND t.id = rv.tenant_id AND t.slug = 'fgi'
   AND ((r.type = 'newsletter' AND r.internal AND r.title LIKE 'RCOE %')
        OR r.course_code = 'an4384');
