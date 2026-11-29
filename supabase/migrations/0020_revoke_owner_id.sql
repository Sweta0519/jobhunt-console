-- jobhunt.owner_id() is SECURITY DEFINER and, like every function, executable by
-- PUBLIC. With the anon key (which is public) anyone could call it and read the
-- primary owner's user id. Nothing anonymous needs it: it is only a column
-- default, evaluated for the role that inserts (the signed-in console user, or the
-- workers as service_role). No RLS policy calls it; they use is_me().
revoke all on function jobhunt.owner_id() from public, anon;
grant execute on function jobhunt.owner_id() to authenticated, service_role;

notify pgrst, 'reload schema';
