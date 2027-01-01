alter table public.academy_originals add column printed_id text,add column sha256 text unique,alter column number set default ('NSA-C1-'||upper(replace(gen_random_uuid()::text,'-','')));
