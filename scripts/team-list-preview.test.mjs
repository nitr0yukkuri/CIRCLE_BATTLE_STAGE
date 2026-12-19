import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("team list includes only the caller's latest message previews", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table public.teams(id uuid primary key, idea_id uuid, leader_id uuid, status text, created_at timestamptz);
    create table public.ideas(id uuid primary key, title text, description text, background text, max_members int);
    create table public.profiles(user_id uuid primary key, public_id uuid, anonymous_name text);
    create table public.private_profiles(user_id uuid primary key, share_full_name_with_team bool, full_name text);
    create table public.team_members(team_id uuid, user_id uuid, left_at timestamptz);
    create table public.idea_tags(idea_id uuid, tag_id uuid);
    create table public.tags(id uuid, name text);
    create table public.idea_images(idea_id uuid, position int);
    create table public.messages(id uuid, team_id uuid, sender_id uuid, body text, created_at timestamptz, deleted_at timestamptz);
    insert into public.profiles values
      ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','匿名1'),
      ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000012','匿名2'),
      ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000013','匿名3');
    insert into public.private_profiles values
      ('00000000-0000-0000-0000-000000000002',true,'共有名'),
      ('00000000-0000-0000-0000-000000000003',false,'非公開名');
    insert into public.ideas values
      ('00000000-0000-0000-0000-000000000021','A','説明',null,4),
      ('00000000-0000-0000-0000-000000000022','B','説明',null,4),
      ('00000000-0000-0000-0000-000000000023','C','説明',null,4),
      ('00000000-0000-0000-0000-000000000024','D','説明',null,4);
    insert into public.teams values
      ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000001','active',now()),
      ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000001','active',now()),
      ('00000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-000000000023','00000000-0000-0000-0000-000000000003','active',now()),
      ('00000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-000000000024','00000000-0000-0000-0000-000000000001','active',now());
    insert into public.team_members values
      ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000001',null),
      ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000002',null),
      ('00000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-000000000001',null),
      ('00000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-000000000003',null),
      ('00000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-000000000001',null);
    insert into public.messages values
      ('00000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000002','最新',now(),null),
      ('00000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-000000000003','非公開',now(),null),
      ('00000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-000000000003','削除前',now(),now());
  `);
  const source = await readFile(new URL("../backend/app/api/routes/teams.py", import.meta.url), "utf8");
  const route = source.slice(source.indexOf('@router.get("/me/teams"'));
  const sql = route.split('"""')[1]?.replace("%s", "$1");
  assert.ok(sql?.includes("preview.message"));
  const { rows } = await db.query(sql, ["00000000-0000-0000-0000-000000000001"]);
  const teams = new Map(rows.map(row => [row.idea_title, row]));
  assert.deepEqual([...teams.keys()].sort(), ["A", "B", "D"]);
  assert.equal(teams.get("A").member_count, 2);
  assert.equal(teams.get("A").latest_message.sender_name, "共有名");
  assert.equal(teams.get("A").latest_message.body, "最新");
  assert.equal(teams.get("B").latest_message, null);
  assert.equal(teams.get("D").latest_message.sender_name, "匿名3");
  assert.equal(teams.get("D").latest_message.deleted, true);
  assert.doesNotMatch(teams.get("D").latest_message.body, /削除前/);
});
