-- How a meal went, and her tummy after (Mido, 9 December 2026: "Both, food names first", the
-- second part). Two answers on the Meal entry, both optional and "fresh" (a new meal never starts
-- with the last one's):
--
--   went  "How it went": Ate it, Ate some, Refused. Placed after "How much". A refusal blocks
--         nothing: it is a fact on her foods ("refused twice") and on the doctor's printout. A
--         refused meal is not proof she ate the food (lib/food/log.ts `untouched`), so it never
--         makes an allergen tried; it is no reaction either.
--   tummy "Tummy after": None, Gas, Tummy ache, Constipation, Loose stool. Placed after "Any
--         reaction". Shown on her foods and on the printout. It is not a reaction: whether a
--         tummy answer should hold back new allergens the way a reaction does is Mido's and the
--         paediatrician's call, and until then it holds back nothing.
--
-- `went` and not `eaten`: docs/ages-step2 keeps `eaten` ("How much was eaten") for a toddler's
-- day. The fields are appended where they stand only if the row does not have them yet, so the
-- migration can run twice.
--
-- Numbered 7145: it first went in as 7140, beside photo rules' 7140 (#206), and the live project
-- took that number as applied and never ran it. Nothing of it ran on live under the old number. Labels in Arabic and Russian, as the other answers have.

update public.care_entry_types t
   set fields = (
     select jsonb_agg(f order by n)
       from (
         select f, (o * 10)::numeric as n from jsonb_array_elements(t.fields) with ordinality as x(f, o)
         union all
         select '{"key":"went","label":"How it went","type":"choice","options":["Ate it","Ate some","Refused"],"fresh":true,
                  "labels":{"ar":{"Ate it":"أكلته","Ate some":"أكلت بعضه","Refused":"رفضته"},
                            "ru":{"Ate it":"Съедено","Ate some":"Съедено немного","Refused":"Отказ"}}}'::jsonb,
                (select o * 10 + 5 from jsonb_array_elements(t.fields) with ordinality as y(g, o) where g->>'key' = 'amount')
         union all
         select '{"key":"tummy","label":"Tummy after","type":"choice","options":["None","Gas","Tummy ache","Constipation","Loose stool"],"default":"None","fresh":true,
                  "labels":{"ar":{"None":"لا شيء","Gas":"غازات","Tummy ache":"ألم في البطن","Constipation":"إمساك","Loose stool":"براز ليّن"},
                            "ru":{"None":"Нет","Gas":"Газы","Tummy ache":"Боль в животе","Constipation":"Запор","Loose stool":"Жидкий стул"}}}'::jsonb,
                (select o * 10 + 5 from jsonb_array_elements(t.fields) with ordinality as y(g, o) where g->>'key' = 'reaction')
       ) z
   )
 where t.id = 'lana.meal'
   and not exists (select 1 from jsonb_array_elements(t.fields) f where f->>'key' in ('went', 'tummy'))
   and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'key' = 'amount')
   and exists (select 1 from jsonb_array_elements(t.fields) f where f->>'key' = 'reaction');
