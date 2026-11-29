# majd-api as actually deployed (plus pending patch)

The Edge Function running in Supabase is NOT the same as ../majd-api (that copy is stale: it lacks the newer Wafdeen operations).
This folder is the deployed code (pulled from the Supabase dashboard on 2026-11-29) with our patches on top:
access.js, list_page.js, date_rule.js (deployed 2026-11-29) and list_scope.js (pending, DB-side narrowing for list).
Deploy from this folder, never from ../majd-api. Rollback copy of the code before any patch: see the backup zip kept by the maintainer.
