-- Only the original idea author, while participating in the active team,
-- may request an external AI summary. Other members may read the result.
create function spark_rls.can_generate_team_final_summary(target_team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select spark_rls.is_allowed_ecc_account() and spark_rls.is_team_member(target_team)
    and exists (
      select 1 from public.teams t join public.ideas i on i.id=t.idea_id
      where t.id=target_team and i.author_id=(select auth.uid())
    )
$$;
revoke all on function spark_rls.can_generate_team_final_summary(uuid) from public;
grant execute on function spark_rls.can_generate_team_final_summary(uuid) to spark_api_authenticated;

alter policy api_final_summary_insert on public.team_final_summaries
  with check (spark_rls.can_generate_team_final_summary(team_id) and requested_by=(select auth.uid()));
alter policy api_final_summary_update on public.team_final_summaries
  using (spark_rls.can_generate_team_final_summary(team_id))
  with check (spark_rls.can_generate_team_final_summary(team_id) and requested_by=(select auth.uid()));
