-- How much one reader may ask of lookup-book (take_lookup, lookup_usage). now() stands still
-- inside a transaction, so every use here falls into the same period.
begin;
select plan(17);

create function pg_temp.reader(name text) returns uuid language sql security definer as
  $$ select id from public.profiles where username = name $$;
grant execute on all functions in schema pg_temp to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- only the function's own role counts
-- ---------------------------------------------------------------------------
select ok(
  (select relrowsecurity from pg_class where oid = 'public.lookup_usage'::regclass),
  'RLS is on');
select ok(
  not has_table_privilege('anon', 'public.lookup_usage', 'select, insert, update, delete')
  and not has_table_privilege('authenticated', 'public.lookup_usage', 'select, insert, update, delete'),
  'readers neither see nor change the counts');
select ok(
  not has_function_privilege('anon', 'public.take_lookup(uuid, text, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.take_lookup(uuid, text, jsonb)', 'execute'),
  'readers cannot count for anybody');

set local role authenticated;
select throws_ok(
  $$ select public.take_lookup(pg_temp.reader('boban'), 'import', '[{"seconds": 60, "most": 1}]') $$,
  '42501', null, 'a signed-in reader is refused');
reset role;

-- ---------------------------------------------------------------------------
-- one reader
-- ---------------------------------------------------------------------------
set local role service_role;

create function pg_temp.take(name text, kind text, rules jsonb) returns int language sql as
  $$ select public.take_lookup(pg_temp.reader(name), kind, rules) $$;

select is(pg_temp.take('boban', 'import', '[{"seconds": 3600, "most": 2}]'), 0, 'the first use');
select is(pg_temp.take('boban', 'import', '[{"seconds": 3600, "most": 2}]'), 0, 'the last one allowed');
select ok(
  pg_temp.take('boban', 'import', '[{"seconds": 3600, "most": 2}]') between 1 and 3600,
  'one more has to wait, at most until the period ends');
select is(
  (select used from public.lookup_usage where reader_id = pg_temp.reader('boban') and kind = 'import'),
  2, 'a refused use is not counted');
select is(pg_temp.take('boban', 'search', '[{"seconds": 3600, "most": 2}]'), 0,
  'another kind has a count of its own');
select is(pg_temp.take('ana.cita', 'import', '[{"seconds": 3600, "most": 2}]'), 0,
  'and so has another reader');

-- ---------------------------------------------------------------------------
-- the next period, several rules, the whole site
-- ---------------------------------------------------------------------------
update public.lookup_usage set started_at = started_at - interval '1 hour'
  where reader_id = pg_temp.reader('boban') and kind = 'import';
select is(pg_temp.take('boban', 'import', '[{"seconds": 3600, "most": 2}]'), 0,
  'the next period starts from nothing');
select is(
  (select used from public.lookup_usage where reader_id = pg_temp.reader('boban') and kind = 'import'),
  1, 'in the same row');

select is(
  pg_temp.take('boban', 'manual', '[{"seconds": 60, "most": 5}, {"seconds": 86400, "most": 1}]'),
  0, 'every rule allows it');
select ok(
  pg_temp.take('boban', 'manual', '[{"seconds": 60, "most": 5}, {"seconds": 86400, "most": 1}]') > 0,
  'one rule is enough to refuse');
select is(
  (select used from public.lookup_usage
   where reader_id = pg_temp.reader('boban') and kind = 'manual' and seconds = 60),
  1, 'and then no rule counts it');

select ok(
  pg_temp.take('ana.cita', 'manual', '[{"seconds": 86400, "most": 10, "site": 1}]') > 0,
  'what all readers did together counts too');
select is(
  pg_temp.take('ana.cita', 'manual', '[{"seconds": 86400, "most": 10, "site": 2}]'),
  0, 'while the site has room, she may');

select * from finish();
rollback;
