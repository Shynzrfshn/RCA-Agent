-- Keep existing items; classify them as "other" until the user edits them.
alter table public.items
  add column if not exists category text not null default 'other';

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'items_category_check' and conrelid = 'public.items'::regclass) then
    alter table public.items add constraint items_category_check
      check (category in ('work', 'personal', 'health', 'finance', 'home', 'study', 'other'));
  end if;
end $$;

create index if not exists items_user_category_open_idx
  on public.items (user_id, category, created_at desc)
  where done = false;

