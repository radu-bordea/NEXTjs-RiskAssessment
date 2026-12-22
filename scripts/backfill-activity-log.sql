-- ═══════════════════════════════════════════════════════════════════
-- backfill-activity-log.sql — fills the Activity Log with the history of
-- records that existed BEFORE the log was switched on.
--
-- Run ONCE in the Neon SQL Editor, AFTER `npx prisma db push` created the
-- "ActivityLog" table. Running it again does nothing (it checks first).
--
-- What it can rebuild (from the dates every record already has):
--   - when each record was created, and by which user / vessel
--   - its last save / completion (updatedAt), issue (completedAt) and
--     close-out (closedOutAt) for work permits
-- What it cannot know: edits in between, and records deleted before today.
-- All rows get imported = true → the page shows "≈ imported".
--
-- Only events BEFORE the first real log row are added, so nothing is
-- counted twice if people already worked after the new version went live.
-- Toolbox Talk Cards are left out (library, and the creator is not stored).
-- ═══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  cutoff timestamp(3);
  added  integer;
BEGIN
  IF EXISTS (SELECT 1 FROM "ActivityLog" WHERE "imported") THEN
    RAISE NOTICE 'History was already imported — nothing done.';
    RETURN;
  END IF;

  -- First real log row, or now (UTC — Prisma stores times in UTC)
  cutoff := COALESCE(
    (SELECT min("createdAt") FROM "ActivityLog"),
    (now() AT TIME ZONE 'UTC')
  );

  INSERT INTO "ActivityLog"
    ("id", "createdAt", "userId", "userName", "module", "action",
     "recordType", "recordId", "recordLabel", "imported")
  SELECT
    gen_random_uuid()::text,
    e.at,
    u."id",
    COALESCE(u."name", u."email", 'Unknown user'),
    e.module::"ActivityModule",
    e.action::"ActivityAction",
    e.rtype,
    e.rid,
    LEFT(e.label, 300),
    true
  FROM (
    -- ── Risk: created (template = Created, otherwise a draft from a template) ──
    SELECT r."createdAt" AS at, r."createdById" AS uid, 'RISK' AS module,
           CASE WHEN r."state" = 'TEMPLATE' THEN 'CREATED' ELSE 'DRAFT_CREATED' END AS action,
           CASE WHEN r."state" = 'TEMPLATE' THEN 'Risk Template' ELSE 'Risk Assessment' END AS rtype,
           r."id" AS rid, r."ref" AS label
    FROM "Risk" r

    UNION ALL
    -- ── Risk: last change (completed, draft saved, template edited) ──
    SELECT r."updatedAt", COALESCE(r."stateUpdatedById", r."createdById"), 'RISK',
           CASE r."state" WHEN 'TEMPLATE' THEN 'EDITED' WHEN 'DRAFT' THEN 'DRAFT_SAVED' ELSE 'COMPLETED' END,
           CASE WHEN r."state" = 'TEMPLATE' THEN 'Risk Template' ELSE 'Risk Assessment' END,
           r."id", r."ref"
    FROM "Risk" r
    WHERE r."state" = 'COMPLETED' OR r."updatedAt" > r."createdAt" + interval '1 minute'

    UNION ALL
    -- ── Observation: created (submitted straight away = Completed) ──
    SELECT o."createdAt", o."createdById", 'OBSERVATION',
           CASE WHEN o."state" = 'COMPLETED' AND o."updatedAt" <= o."createdAt" + interval '1 minute'
                THEN 'COMPLETED' ELSE 'DRAFT_CREATED' END,
           'Observation Card', o."id", o."title"
    FROM "Observation" o

    UNION ALL
    -- ── Observation: last change ──
    SELECT o."updatedAt", COALESCE(o."stateUpdatedById", o."createdById"), 'OBSERVATION',
           CASE WHEN o."state" = 'COMPLETED' THEN 'COMPLETED' ELSE 'DRAFT_SAVED' END,
           'Observation Card', o."id", o."title"
    FROM "Observation" o
    WHERE o."updatedAt" > o."createdAt" + interval '1 minute'

    UNION ALL
    -- ── Safety Meeting: created ──
    SELECT s."createdAt", s."createdById", 'SAFETY_MEETING',
           CASE WHEN s."state" = 'COMPLETED' AND s."updatedAt" <= s."createdAt" + interval '1 minute'
                THEN 'COMPLETED' ELSE 'DRAFT_CREATED' END,
           'Safety Meeting', s."id", COALESCE(NULLIF(s."activityTask", ''), s."projectSurvey")
    FROM "SafetyMeeting" s

    UNION ALL
    -- ── Safety Meeting: last change ──
    SELECT s."updatedAt", COALESCE(s."stateUpdatedById", s."createdById"), 'SAFETY_MEETING',
           CASE WHEN s."state" = 'COMPLETED' THEN 'COMPLETED' ELSE 'DRAFT_SAVED' END,
           'Safety Meeting', s."id", COALESCE(NULLIF(s."activityTask", ''), s."projectSurvey")
    FROM "SafetyMeeting" s
    WHERE s."updatedAt" > s."createdAt" + interval '1 minute'

    UNION ALL
    -- ── Work Permit: uploaded PDF ──
    SELECT w."createdAt", w."createdById", 'WORK_PERMIT', 'UPLOADED',
           'Work Permit', w."id", w."permitNo" || ' · ' || w."name"
    FROM "WorkPermit" w
    WHERE w."source" = 'MANUAL'

    UNION ALL
    -- ── Work Permit (form): created (issued straight away = Issued) ──
    SELECT w."createdAt", w."createdById", 'WORK_PERMIT',
           CASE WHEN w."state" <> 'DRAFT' AND w."completedAt" <= w."createdAt" + interval '1 minute'
                THEN 'ISSUED' ELSE 'DRAFT_CREATED' END,
           'Work Permit', w."id", w."permitNo" || ' · ' || w."name"
    FROM "WorkPermit" w
    WHERE w."source" = 'FORM'

    UNION ALL
    -- ── Work Permit (form): draft saved later ──
    SELECT w."updatedAt", w."createdById", 'WORK_PERMIT', 'DRAFT_SAVED',
           'Work Permit', w."id", w."permitNo" || ' · ' || w."name"
    FROM "WorkPermit" w
    WHERE w."source" = 'FORM' AND w."state" = 'DRAFT'
      AND w."updatedAt" > w."createdAt" + interval '1 minute'

    UNION ALL
    -- ── Work Permit (form): issued later ──
    SELECT w."completedAt", w."createdById", 'WORK_PERMIT', 'ISSUED',
           'Work Permit', w."id", w."permitNo" || ' · ' || w."name"
    FROM "WorkPermit" w
    WHERE w."source" = 'FORM' AND w."completedAt" > w."createdAt" + interval '1 minute'

    UNION ALL
    -- ── Work Permit (form): closed out ──
    SELECT GREATEST(w."closedOutAt", w."completedAt", w."createdAt"),
           COALESCE(w."closedOutById", w."createdById"), 'WORK_PERMIT', 'CLOSED_OUT',
           'Work Permit', w."id", w."permitNo" || ' · ' || w."name"
    FROM "WorkPermit" w
    WHERE w."source" = 'FORM' AND w."state" = 'CLOSED_OUT' AND w."closedOutAt" IS NOT NULL
  ) e
  LEFT JOIN "User" u ON u."id" = e.uid
  WHERE e.at < cutoff;

  GET DIAGNOSTICS added = ROW_COUNT;
  RAISE NOTICE 'Imported % history rows (before %).', added, cutoff;
END $$;

-- Check: how many rows per module and action
SELECT "module", "action", count(*) AS rows
FROM "ActivityLog"
GROUP BY "module", "action"
ORDER BY "module", "action";