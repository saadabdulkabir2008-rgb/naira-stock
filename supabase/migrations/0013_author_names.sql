-- 0013_author_names.sql
-- Students may not read one another's profiles, which hold phone numbers and roles. A
-- discussion is not a conversation between strangers, though: readers should know who is
-- speaking. These views expose exactly one thing about an author, the name, and only to
-- people who may already read the post. The conditions repeat the access rules on the
-- underlying tables; the views add nothing that those rules do not allow.

create view public.discussion_threads_with_author as
select t.id, t.channel_id, t.author_id, t.title, t.body, t.is_pinned, t.is_locked, t.is_announcement, t.is_archived,
       t.created_at, t.updated_at, p.full_name as author_name
from public.discussion_threads t
join public.profiles p on p.id = t.author_id
where public.can_access_channel(t.channel_id) or public.can_moderate_channel(t.channel_id);

create view public.discussion_posts_with_author as
select po.id, po.thread_id, po.author_id, po.body, po.is_answer, po.is_removed, po.created_at,
       p.full_name as author_name
from public.discussion_posts po
join public.discussion_threads t on t.id = po.thread_id
join public.profiles p on p.id = po.author_id
where (public.can_access_channel(t.channel_id) or public.can_moderate_channel(t.channel_id))
  and (not po.is_removed or po.author_id = auth.uid() or public.can_moderate_channel(t.channel_id));

-- Reading only. Writing still goes through the tables and their rules.
revoke all on public.discussion_threads_with_author, public.discussion_posts_with_author from public, anon;
grant select on public.discussion_threads_with_author, public.discussion_posts_with_author to authenticated, service_role;
