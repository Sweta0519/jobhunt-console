-- How far an application got. `interviewed` only says "reached an interview";
-- a rejection after three rounds read the same as one at the CV stage.
-- interview_rounds counts the furthest round reached.
alter table jobhunt.jobs
  add column if not exists interview_rounds smallint not null default 0
  check (interview_rounds between 0 and 10);

comment on column jobhunt.jobs.interview_rounds is
  'Furthest interview round reached. 0 = none, 1 = first call (recruiter/screen), 2 = second round, ...';

update jobhunt.jobs set interview_rounds = 1
  where (interviewed or status = 'interview') and interview_rounds = 0;

-- Column grants are additive and per column; RLS (owner policies from 0012)
-- still scopes which rows she can update.
grant update (interview_rounds) on jobhunt.jobs to authenticated;
grant all on jobhunt.jobs to service_role;

notify pgrst, 'reload schema';
