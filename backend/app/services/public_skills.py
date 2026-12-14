def public_skill_names_sql(author_column: str) -> str:
    """Return the account's display roles, without skill levels or custom names."""
    # Callers pass a fixed SQL column, never a request value.
    return f"""
        array(
            select s.name
            from public.user_skills us
            join public.skills s on s.id=us.skill_id
            where us.user_id={author_column}
              and s.name in ('フロントエンド', 'バックエンド', 'インフラ')
            order by s.name
        )
    """
