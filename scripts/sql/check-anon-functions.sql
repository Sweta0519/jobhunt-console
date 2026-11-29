-- Run after applying 0019 and 0020. Lists every function in schema jobhunt that
-- the anon role (the public key) can execute.
-- Expected: exactly ingest_drafts and plan_view.
select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'jobhunt'
  and has_function_privilege('anon', p.oid, 'execute')
order by p.proname;
