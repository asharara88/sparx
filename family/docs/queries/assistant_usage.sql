-- The helper's model calls from the audit log: per day (the home's own day), home, tier and
-- the model that answered: how many calls, and the tokens in and out. Read-only; run it in
-- the Supabase SQL editor. Rows written before routing existed have no tier and show as
-- "before routing". tokens_in is what was sent fresh; cache_read and cache_write were sent
-- through the prompt cache and are billed at their own rates. A chat read (the memory
-- suggester) keeps its own small model and shows under the action "remember".
select (a.at at time zone h.timezone)::date                                    as day,
       h.name                                                                  as home,
       h.id                                                                    as home_id,
       coalesce(a.detail #>> '{usage,tier}', 'before routing')                 as tier,
       a.detail #>> '{usage,model}'                                            as model,
       count(*)                                                                as calls,
       sum(coalesce((a.detail #>> '{usage,input_tokens}')::bigint, 0))         as tokens_in,
       sum(coalesce((a.detail #>> '{usage,cache_read}')::bigint, 0))           as cache_read,
       sum(coalesce((a.detail #>> '{usage,cache_write}')::bigint, 0))          as cache_write,
       sum(coalesce((a.detail #>> '{usage,output_tokens}')::bigint, 0))        as tokens_out,
       -- What the rules would have picked, counted while routing is still off: the saving to expect.
       count(*) filter (where a.detail #>> '{usage,rule_tier}' = 'light')      as rules_say_light,
       count(*) filter (where a.detail #>> '{usage,rule_tier}' = 'standard')   as rules_say_standard
  from public.audit_log a
  join public.household h on h.id = a.household_id
 where a.module_id = 'assistant'
   and a.detail -> 'usage' ? 'model'
   and a.at > now() - interval '30 days'
 -- By the home's id, not its name: two homes may share a name.
 group by 1, 2, 3, 4, 5
 order by 1 desc, 2, 3, 4, 5;
