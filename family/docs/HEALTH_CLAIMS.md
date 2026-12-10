# Health claims: the register

Every sentence elnunu shows about what a baby should eat, and every rule it follows when it
proposes a meal, with where it comes from. It exists for one reader: the paediatrician who
reads this text before a family sees it (`AGES.md`: "New health text: none until a
paediatrician has read it").

**Status, 9 December 2026: Mido says the review is done** and that the switch can go on. Who
read it, on which day, and whether any line was to change are not written here yet: the last
column of the table still reads as it did on 4 December, and wants the reader's name against
each row. That review was of the register as it stood on main then (24 rows, P1 to P24). The
rules below, rows P25 to P34, the questions and every line changed since 7 December came after
it and **have not been read by anyone**: they want the same reading before the switch goes on.
P19 changed after the review of 9 December (with the watch on: one new food every 3 days, and
the watch's limits) and wants reading again. The new-food watch (P30 to P34) has its own switch, `FOOD_WATCH`, and
stays off until P30 to P34 are read; setting `MEAL_IDEAS` does not turn it on.
The food guide and
the meal ideas are built and switched off. They are shown only when `MEAL_IDEAS` is set on the
server (Vercel, Environment Variables): `parents` shows them to a home's parents, `all` to
everyone who sees the plan; unset, or any other word, shows them to nobody. Mido chose
"parents first" on 1 December. They end at 12 months: a toddler's food needs its own reading.
Until a reader signs the rows, the guide and every idea's page say so in one line (P28).

**What to read, in this order.** "What the app decides on its own": the rules, in plain
sentences. "Questions for the reader": what is yours to rule on. Then the 34 rows, the same
rows against the pages that were opened, every sentence as its screen shows it, and the 23
ideas in full.

**How the rows were checked.** Twice, and neither was a paediatrician's reading.

- On 4 December 2026, against what a web search returned from the NHS pages named under "The
  sources". The pages themselves could not be opened from the session that built this, so
  **no sentence the app shows is a quotation**.
- On 7 December 2026, each row was set beside another register: one written for a second
  build of these screens, which was not shipped and is not in this repository. For that
  register 46 pages were opened on 2 December 2026, and each of its lines was read against
  them by two readers. Where one of its lines covers a row here, the page's address and that
  register's own words stand beside the row, copied letter for letter ("The rows against the
  opened pages"). That reading held its lines to the pages, not ours. It shows which page
  speaks to a row. It does not show that our sentence says what the page says. No page was
  opened for this register on 7 December either.
- On 10 December 2026, the words of the saved pages were read against our own sentence for
  the new-food watch's five rows (P30 to P34), by one reader and by no paediatrician: they
  are the first rows read that way.

The reader checks each row against the page.

The unit tests hold the code to this file: a sentence of the guide or a line of an idea that
is not here, word for word, fails `npm test` (`lib/food/guide.test.ts`,
`lib/food/recipes.test.ts`). Change the words in one place and the other must follow.

**The vaccine card (December 2026) adds no health text, and so no row here.** Reading a photo
of the card into the vaccine book (`docs/DESIGN.md`, "The vaccine card") says only what was
read and what to check about the reading: "check the date", "day and month could be swapped",
"hard to read", "Not a date the app can use. Type it in.", "That date is in the future.", "The
card's date is before {Name} was born.", "Already in the book", "Not in the book's list". It
says nothing about timing, lateness, catching up, what is due or what a vaccine does, and the
model is told not to comment on timing. The brand-to-family list in
`lib/vaccines/card-match.ts` (Hexyon is a 6-in-1, Prevenar is pneumococcal) is naming, never
shown as advice. The unit tests hold the reasons and the check screen's sentences free of
"late", "overdue", "catch", "should" and "must" (`card-match.test.ts`, `card-steps.test.ts`).
The book's own words, its due and overdue states and its footer, are as they were.

## What the app decides on its own

What the app does by itself once the switch is on. Each rule was checked against the code on
7 December 2026, by reading it and by running it. The row named holds the detail. Each rule ends by saying whose
it is: **Ours** means that no page gives it, and that it is the reader's to accept or change.

Four words are used in one sense each.

- **Picked.** The answer to "Allergen in it" when a meal is saved: None, Egg, Peanut, Milk,
  Wheat, Fish, Sesame, Tree nuts, Soy or Shellfish. One answer a meal.
- **Settled.** A meal has settled when its day is over, in the home's time, and it is at
  least 12 hours old. A meal at 08:00 settles at midnight. A meal at 22:00 settles at 10:00
  the next morning.
- **Clean.** A meal is clean when it has settled and no reaction counts against it (rule 3).
- **Held.** The app does not bring a held food forward: "Fill the week" does not propose it,
  it is not offered as a chip or an idea, it is not planned from its page, and "Log it" does
  not save it in one tap. Nothing is ever locked. A person can still type any food on the
  plan and log any meal. Of a food that is not held: "Log it" saves a planned food in one tap
  once that food is in her log under that name with the same pick, clean or not; a first time
  under a name always opens the sheet (question 11).

An allergen stands in one of three places, and each rule names the one it means.

- **Not in her log.** No meal was saved with it picked under a name that counts (rule 1). A
  meal with it is a first taste (rule 6).
- **Logged, too soon to say.** Such a meal is saved, and none is clean yet.
- **Tried.** Such a meal is clean.

1. **What counts as tried** (P25, P10, P24). An allergen is tried only when a meal was saved
   with that allergen picked, and that meal is clean. One clean meal is enough. Whoever logs
   the meal picks, a parent or a carer. From a planned meal the sheet opens with the idea's
   allergen, or the one this food was last saved with; otherwise it starts at None. A food's
   name never makes an allergen tried: "Cheese on toast" or "Peanut butter toast" saved with
   None leaves milk, wheat and peanut under "Not logged yet:". A name can take a pick away:
   "Egg yolk", "Custard" or "Egg-free pasta" saved with Egg, and "Oat milk" or "Dairy-free
   yoghurt" saved with Milk, do not count, because the name says the allergen was left out, or
   was not whole. Such a meal stays in her log as saved, and the Allergens card lists the
   allergen under "Logged, too soon to say:" until a meal under another name is clean. For the
   rules below that allergen is not in her log: the first meal under a name that counts is a
   first taste, on its own day (rule 6). **Ours** (Mido's rule of 4 December).
   A meal saved with "How it went: Refused" (migration 7145) is never clean: it stays in her
   log and on her foods ("refused twice"), and no allergen saved on it counts as tried, since
   she may not have eaten any. Nor does it put that allergen in her log: while new allergens
   are held (rule 4), an allergen only ever refused stays new, and its ideas stay held. A
   reaction never counts against a refused meal it was not saved on (rule 3). It holds nothing
   back either: it is no reaction, and the food can be planned again. **Ours** (9 December, following Mido's "a refusal never blocks
   anything").
2. **Where a reaction is read from** (P9, P10). Only from a meal's "Any reaction" answer:
   None, Rash, Vomiting, Swelling or Other. A reaction is always saved on a Meal entry, and
   the entry always asks what was eaten. So a reaction logged alone carries whatever was typed
   there ("Rash"), which the app reads as a food it does not know (rule 8); an entry with no
   food is read the same way. A note, a diaper or a feed is never read. A sign saved from the
   new-food watch is the meal's "Any reaction" answer like any other (P30); its time is when
   it was seen. Breast and formula feeds
   are not meals, so they never count milk as tried. The health card's Allergies line is read
   too: any words but "None", "None known", "N/A" and the like hold every idea with a new
   allergen, as a reaction does (rule 4). **Ours.**
   "Tummy after" (migration 7145: Gas, Tummy ache, Constipation, Loose stool) is not read as a
   reaction: it is shown on her foods and on the doctor's printout, and holds nothing back.
   Whether it should, as a rash does, is open for Mido and the paediatrician.
3. **The meals a reaction counts against** (P10). A reaction counts against the meal it was
   saved on, and against every earlier meal that had not settled when it came. A first egg at
   08:00 and a rash saved at 10:30, logged alone (rule 2) or on "Banana", is a reaction on
   record after egg: the card says "A reaction on record: egg." By the hour of the reaction (the
   meal's, or, for a sign saved from the new-food watch, when it was seen, kept on the meal: an
   edit that keeps the reaction keeps it) this reaches back 12 to 24 hours, never further. A
   sign saved while foods are being watched also counts against the first meal of each of
   those watches. The same rash saved the next morning does not count
   against that egg. Every food in that reach is held, a plain one too, whatever its name:
   a pear at 08:00, or "PB", is held after a rash on banana at 10:30. A meal eaten after the
   reaction is not touched.
   **Ours**: no page gives the hours.
4. **What a reaction holds** (P9). For good. The app never lifts a hold by itself, and a later
   clean meal does not lift it; only changing or deleting the entry does. A sign saved from the
   new-food watch is a reaction like any other: after one, no first taste is offered, for good,
   and after a food the app cannot place, nothing with an allergen is proposed (rule 8). Three things are
   held. First, the food it followed, foods with a like name, and every food it counts against
   (rule 3). A like name is read wide here, by its first letters: "Pear" is held after a rash
   on "Peas" or on "Peanut butter". A word of one or two letters is read whole: "PB" is held
   after a rash on "PB toast". Joining words, measures and numbers are not read as foods
   ("w/", "g", "ml", "pm", "x2"; "مع", "في"), and neither is an amount however it is written
   ("100g", "2 tsp", "50 grams"): "Rice 50 g" is not held after a rash on "Egg 30 g", and
   "Banana 100g" is not marked or left off the list to buy after a rash on "Carrot 100g". An idea is held as a food is: "Sweet potato mash" is not
   offered, as a chip, in the guide or from its page, after a rash on "Mashed potato". Second,
   every allergen it points at: the one picked on a meal it counts against,
   one the same food was saved with on another day, and any the food's name may hold (rule 5).
   For such an allergen no idea is offered, "Fill the week" plans none, and any food whose name
   may hold it is held, whatever it was saved with ("Labneh" after a reaction that points at
   milk). Third, every allergen that is not in her log: while any reaction is on record, or the
   health card names an allergy, no idea with such an allergen is offered, "Fill the week"
   plans none, and the guide says "Ask the doctor before a new allergen: a reaction or an
   allergy is on record." Once a meal is saved with that allergen picked it is in her log, and
   its ideas are offered again before that meal is clean; "Fill the week" waits until it is
   clean (question 12). An allergen already tried, which the reaction does not point at,
   carries on: after a rash on banana, yoghurt is still planned once a week. **From a source**:
   asking the doctor first, with eczema or a known allergy. **Ours**, and stricter than any
   page: the rest.
5. **A food's name only adds care** (P25). The app reads a food's name in three ways, and
   each can only hold something back. None is shown to a person. (a) The allergens a name may
   hold, from a list of words given in full below: "Cheese on toast" may hold milk and wheat,
   "Hummus" sesame, "Samak" fish. It is used after a reaction (rule 4) and for the three days
   (rule 6). (b) A name that takes a pick away (rule 1). (c) A food the guide's own "Not yet"
   list rules out before 12 months (rule 7). The list reads wide on purpose: "Coconut
   yoghurt" and "Butter beans" read as milk. It knows only its words: a name typed in Arabic
   script is not read (the words for honey and for milk as a drink apart), nor is a food the
   list does not have.
   **Ours.**
6. **Three days between first tastes** (P19, P27). A first taste is a meal with an allergen
   that is not in her log. The app plans or offers one only on a day at least three days from
   every other first taste, logged or planned: after a first on Monday, the next is offered
   from Thursday. This holds in three places. "Fill the week" keeps to it. On a day of the
   plan, the idea is not among the chips on a day that is too near. On an idea's page, "Plan
   it" shows such a day as "too soon", it cannot be tapped, and one line says why: "A day
   within three days of another first taste of an allergen is not offered." A food whose name
   may hold an allergen that is not in her log counts as a first taste on its day, logged or
   typed on the plan ("Peanut butter toast" saved with None): "Fill the week" does not propose
   that food again, under 12 months the day's sheet has no chip of it among her own foods (a
   tap on a chip would plan it on any day; the reading runs as rule 7's does, and from 12
   months, where the three days end with the guide, the chip is back), and the allergen is
   still not in her log. After a meal whose name
   took the pick away ("Egg yolk" saved with Egg three weeks ago), the first meal that counts
   ("Scrambled egg") is a first taste on its own day. The three days do not hold what a person
   types on the plan, and they never hold logging. For a first taste, the page reads her log
   again as the day's sheet or "Plan it" opens; a first taste logged on another phone while
   that sheet stays open is not seen until it is opened again. "Fill the week" alone has three more rules:
   a first taste only as the day's first meal, only once three foods are in her log, and one
   new food a day at most, never on two days running; with the new-food watch on, none within
   2 days of another new food (one every 3 days), none before the next new food's day (P30)
   and never a meal with two new foods (P34). **Ours**: in the other reading 3 is the
   low end of the AAP's and the Dubai leaflet's "3 to 5 days"; the NHS gives no number.
7. **What "Fill the week" never brings back** (P19, P25). "Fill the week" proposes her own
   logged foods again, and ideas for her age. It never proposes a food a reaction holds (rule
   4); of her own foods, one whose name may hold an allergen that is not tried, or one saved
   with an allergen that is not tried (an idea with such an allergen is a first taste: rule
   6); anything with an allergen while a reaction cannot be placed (rule 8); or a food the
   "Not yet" list rules out by its name. That last reading holds: honey in any form
   ("Toast with honey", "Asal", and the word in Arabic script; a honeydew melon is none); a
   whole nut, which is any nut that the word beside it does not say is ground or made into
   something ("Peanuts", "Chopped nuts", "Flaked almonds", "Porridge with milk and walnuts",
   "Peanut butter and peanuts"; "Peanut butter", "Almond milk" and "Ground almonds" are none);
   milk as a drink, which is a food that is itself milk ("Milk", "Cow's milk", "Full cream
   milk", "Camel milk", "Milk 60ml", "Milk in a cup", "Haleeb"; "Porridge with milk", breast
   milk, formula and "Oat milk" are none), and a rice drink ("Rice milk"); a round food named
   whole ("Whole grapes"; "Grapes" alone is proposed again, as the list says to cut them, not
   to leave them out); popcorn; a food named raw; a food named salted or salty, crisps and
   gravy; a runny, dippy or soft-boiled egg; shark, swordfish and marlin; Brie, Camembert and a
   cheese named unpasteurised. The words for nuts and for milk are given in full below. Such a
   food is also left out of the chips of her own foods on a day of the plan, and "Log it" opens
   the sheet instead of saving it in one tap. The reading runs under 12 months: also for a baby
   of less than 24 weeks whose meals are logged, and for a child with no birth date, whom the
   app reads as a baby. It stops at 12 months, with the guide. **From a source**: the list (P4,
   P11 to P16, P18). **Ours**: reading a name against it.
8. **A reaction the app cannot place** (P26). A reaction saved with an allergen picked is
   placed by that pick, whatever else was eaten that day; the earlier meals it counts against
   are still held (rule 3). Saved with None, it cannot be placed when a meal it counts against
   was also saved with None and its name does not tell what was in it. Every word of the name
   is read, a short one too, a number apart. The name does not tell when it has: no food at
   all; no word the app knows ("Mango", "Tomato", "Orange", "Rice", "Porridge", "Peas", "Red
   pepper", "Sweets", and what was typed for a reaction logged alone, "Rash": rule 2); a word
   the app does not know beside one it does
   ("Toast with jam", "PB toast": the toast does not place what "PB" may be); a dish
   ("Pancake"); or fingers or sticks of fish or chicken, whose crumb may hold wheat, egg and
   milk ("Fish fingers"). After a plain food the ideas know (apple, banana, carrot, pear,
   potato, chicken) it can, and after a name whose every word is such a food, a word of rule
   5's list, or a word of how a food is made or served ("Carrot sticks", "Scrambled egg on
   toast"): only that food, and what its name may hold, is in doubt. The words are given in
   full below. While a reaction that cannot be placed is on record, "Fill the week" plans
   nothing with an allergen, no idea with an allergen is offered or planned from its page, her
   own foods that carry or name an allergen have no chip on the day's sheet, nothing that
   carries or names an allergen is saved in one tap, and the guide's Allergens card puts no
   allergen under "Logged, no reaction on record:" and says: "A reaction is on record after a
   meal that may have held an allergen. Nothing with an allergen is offered: ask the doctor
   first." The line does not say "planned": a meal already on the plan keeps its row as it was
   and its place on "To buy this week" (rule 9). Foods with no allergen carry on. It stays for
   good: a later clean meal of that food does not lift it. Changing an entry does: picking an
   allergen on the reaction's own entry; or, for the meal whose name does not tell, naming its
   food in words the app knows or picking its allergen. That meal may be an earlier one of the
   same day (rule 3), not the entry the reaction was saved on. **Ours.**
9. **The mark on a planned meal** (P9). A meal planned before a reaction stays on the plan.
   When the reaction rules it out, its row says so where "New" would stand: "Rash on record",
   "Vomiting on record", "Swelling on record", or "A reaction on record" for Other. The meal is
   left off "To buy this week" and is never saved in one tap. The mark and the list follow only
   a reaction that rules the meal out: one on record after that very food, however its name is
   written ("PB" after a rash on "PB"), or counted against it (rule 3); one after a food that
   shares a whole word with it, give
   or take the word's ending ("Carrots", "Apple sauce" and "Chicken soup" after carrot, apple
   and chicken; not a word the name says is left out, "Egg-free pasta" after "Scrambled
   egg"), or that the ideas know by another name ("Courgette" after "Zucchini"); one
   that points at an allergen the meal carries or names, by rule 5's list or by a word of its
   own, give or take the ending ("Eggy bread"), and not by a word the name says is left out
   ("Oat milk", "Egg-free pasta"; a name that sets the allergen aside in another way, "Egg
   yolk", "Custard", "Dairy-free yoghurt", still wears it); or one that points at the idea the
   meal is. This is narrower than the hold (rule
   4), which reads a like name by its first letters: "Pear" after a rash on "Peanut butter",
   or "Coriander" after "Corn", is held, wears no mark and stays on the list, since no
   reaction is on record after it. A row typed after the reaction wears the mark too. A
   meal that is only held keeps its row as it was, "New" too, and its place on the list, and
   loses only its one tap: a first taste of another allergen while a reaction is on record
   (rule 4, third), and any meal with an allergen while a reaction cannot be placed (rule 8).
   The page of the idea it came from says "Not offered: a reaction or an allergy is on record.
   Ask the doctor first." all the same (question 14). The mark is a fact from her log: the
   reaction's word and no advice. On the plan it shows to everyone who sees the row, a carer
   too, at any age; on Meals, to whoever may log the meal. The Calendar shows the meal's name
   with no mark. With the switch off, as now, the older rule stands: the mark shows only on a
   food with a reaction on record after that very food. **Ours.**
10. **Who sees it, and the line that says it is unread** (P28). Nothing of the guide or the
    ideas shows while `MEAL_IDEAS` is unset. Set to `parents`, a home's parents see the
    guide, the ideas and "Fill the week". Carers see none of them, except the new-food watch:
    its sheet (P31 to P33, P34's two-foods line and the reader line), Home's watch line and
    reaction line, and Meals' watch row, so that whoever is with her can tick it (P30), once
    the watch's own switch is on. A meal a parent planned
    from an idea reads "Nothing planned" to a carer and is left off the carer's Calendar, and
    the parent's plan says "Only parents see a meal planned from an idea, for now." Set to
    `all`, everyone who sees the plan sees the guide and the ideas; "Fill the week" stays a
    parent's. The guide and the ideas show from 24 weeks to 12 months. Once the switch is on
    for anyone, the mark and the holds on one tap (rules 4, 8 and 9) run for everyone who may
    log a planned meal, at any age; the "Not yet" reading (rule 7), and the chip held back for
    a first taste by its name (rule 6), run under 12 months, also before 24 weeks and with no
    birth date.
    Until a paediatrician has read this register the guide ends "NHS first foods guidance. Not
    yet read by a paediatrician. The doctor knows this child." and every idea's page says "Not
    yet read by a paediatrician." **Ours.**
11. **What the app does not do.** It does not ask about eczema. It does not correct a baby's
    age for an early birth. The guide and the ideas do not say to watch a baby after a first
    taste, what a reaction looks like, or when to call an ambulance; the new-food watch does,
    for 3 days after each new food (P30 to P33). "{Name}'s foods" lists
    her reactions with the way to the Emergency card, and saving a meal with a reaction shows
    no more than saving any meal. It never stops a person: any food can be typed on the plan
    and any meal logged. Each is a question below.
12. **What the helper may change on the plan** (P29). A parent may ask the helper, in a few
    words, to change the week ("Change the week" on This week's plan; two examples to tap, "No
    fish" and "No new foods"). It shows only where the guide and the ideas show, to a parent,
    and not while her log is incomplete, the card names an allergy, a reaction cannot be placed
    (rule 8), or fewer than 3 foods are in her log. The helper picks only by number from a list
    the server makes: the ideas "Fill the week" may use, and her own foods with no reaction on
    record and nothing holding them (rules 4, 5 and 8), each eaten at least once in a meal that
    has settled with no reaction, whose allergens are all kept in, none of them on the "Not
    yet" list. Never a first taste. It never changes today, a day that holds a first taste, a
    food typed that is not in her log, a row whose allergen is not the food's own, or a day of
    more than 3 meals. Its answer is checked against the limits of "Fill the week" (one new
    food a day, no new food two days running, a food once a day): it is refused whole if a meal
    it puts in breaks one, or if the changed week breaks one that it did not break before (a
    day cleared can make a later one new). Nothing is saved until the parent takes the days,
    and they can be put back. **Ours.**
13. **Clean and watched** (P10, P30). Different words. An allergen can be tried after one
    clean meal and not yet watched; a food can be watched and its allergen not tried. The
    watch never makes an allergen tried, and a clean meal never marks a food watched.
    **Ours.**

Whose rule each row is:

| Whose | Rows |
|---|---|
| From a source | P1 (around 6 months), P2, P3, P4, P5 (one meal to start, three from 10 months), P6, P7 (keep it in), P8 (egg and peanut early), P9 (ask the doctor first), P11 to P18, P22 |
| Ours, on top of a source | P1 (day 168), P5 (two meals at 7 months), P7 (once a week), P8 (egg before peanut), P19 (the 3 of "3 to 5 days"), P23 |
| Ours, on no page | P9 (all it holds, and for good), P10, P19 (the rest), P20, P21, P24 to P30, the check times and the stricter line of P33 |

The words a name is read by (rule 5a), in full. Whole words, give or take a final "s" or
"es": "eggs" and "nuts" count; "eggplant", "coconut" and "butternut" do not.

| Allergen | Words that may name it |
|---|---|
| Egg | egg, omelette, omelet, yolk, mayonnaise, mayo, bayd, beid, baid, anda, custard, brioche, pancake |
| Milk | milk, dairy, yoghurt, yogurt, zabadi, labneh, labne, labna, laban, kefir, cheese, cheddar, parmesan, feta, halloumi, mozzarella, paneer, ricotta, jibneh, jibna, gebna, haleeb, halib, doodh, dahi, cream, ghee, butter, buttermilk, milkshake, custard, brioche, pancake |
| Peanut | peanut, groundnut, nut |
| Tree nuts | nut, almond, cashew, walnut, pistachio, hazelnut, pecan, macadamia |
| Wheat | wheat, pasta, bread, toast, flour, couscous, semolina, bulgur, burghul, freekeh, pitta, pita, khubz, roti, chapati, paratha, naan, spaghetti, macaroni, brioche, pancake |
| Fish | fish, salmon, cod, hake, bream, tuna, sardine, trout, mackerel, haddock, tilapia, hammour, hamour, kingfish, bass, anchovy, anchovies, samak, seabass |
| Sesame | sesame, tahini, tahina, simsim, semsem, hummus, houmous, hommus |
| Soy | soy, soya, tofu |
| Shellfish | shellfish, shrimp, prawn, crab, lobster, mussel, clam, oyster, scallop, squid, calamari |

A word does not name its allergen, and takes a pick of that allergen away (rule 1), when it
stands:

- straight before "free" ("egg-free"), or straight after "no", "non" or "without";
- for "milk", straight after breast, coconut, oat, rice, almond, soy, soya, cashew, hemp, pea or hazelnut;
- for "flour", straight after rice, corn, maize, oat, coconut, chickpea or almond;
- for "butter", straight after peanut, nut, almond, cashew, hazelnut, pistachio, seed, sunflower, pumpkin, apple, cocoa or shea.

These words take a pick away wherever they stand in a name: yolk, mayo, mayonnaise, custard,
eggplant and eggless (egg); vegan (egg and milk); plant (milk); GF (wheat). Nothing else does:
"Coconut yoghurt" saved with Milk, "Gluten-free bread" saved with Wheat and "Sesame oil" saved
with Sesame still count as tried (question 15).

The "Not yet" reading of nuts and of milk (rule 7), in full.

- A nut word (peanut, groundnut, nut, almond, cashew, walnut, pistachio, hazelnut, pecan,
  macadamia) is a whole nut unless the word straight after it is butter, flour, milk, paste,
  powder, oil, puff or ground, or the word straight before it is ground or smooth. One nut
  word that is not so excused holds the food, whatever else its name says.
- A food is milk as a drink when its name has "milk", "haleeb" or "halib", or the word in
  Arabic script, in one of two ways. Either every word of the name is that word, a word a
  drink of milk is typed with (cow, cows, goat, goats, whole, full, fat, semi, skimmed, fresh,
  warm, cold, cup, glass, bottle, drink, of, a) or an amount ("60ml"). Or that word is the last
  of the name, or the last before "with", "and", "in", "on", "at", "for", "before", "after", a
  comma, "+", "&" or "/", an amount left out; this second way does not hold a name with one of
  breast, breastmilk, mother, mum, mom, mama, expressed, formula, baby, infant, follow, plant,
  vegan, coconut, oat, rice, almond, soy, soya, cashew, hemp, pea, hazelnut, or a nut word. It
  reads wide: "Banana milk", "Milk and banana", "Goat's milk" and "Camel milk" are held as a
  drink, though the list names cows' milk (question 18).

The words a reaction is placed by (rule 8), in full. The plain foods the ideas know: apple,
avocado, banana, broccoli, butternut, carrot, cauliflower, chicken, courgette, egg, fish,
lentil, omelette, omelet, pasta, peanut, pear, potato, pumpkin, sesame, spinach, squash,
tahini, yoghurt, yogurt, zucchini. The words of rule 5's list, a dish apart (pancake). And
words of how a food is made, served or joined, which tell nothing and stop nothing: and,
with, the, on, in, of, a, an, or; mash, mashed, puree, pureed, plain, soft, hard, chopped,
fingers, sticks, pieces, sliced, slices, grated, stewed, boiled, cooked, steamed, baked,
scrambled, fried, poached, roasted, grilled, toasted; sweet, ripe, fresh, warm, cold, small,
little, some, first, taste; cow, cows. Any other word leaves the reaction unplaced.

## Questions for the reader

The app's answer to each is what it does today. Each is yours to change. Words between « and »
are the other register's, copied letter for letter (see "How the rows were checked").

1. **Which authority the months follow** (P1, P3, P14, and every idea's month). The guide
   follows the NHS pages. The other reading found the Dubai Health Authority's leaflet later
   on several foods, and this home is in Dubai: «The leaflet: purees only at 6 months; egg yolk, chicken and lamb at 7 to 8; beef, fish and milk products at 9 to 12; shellfish and fresh cows' milk after 12; no spices.»
   Here, from around 6 months, the guide says soft finger foods, and the ideas give whole
   egg, chicken, white fish, yoghurt, pasta, tahini and peanut butter. The NHS months, the
   leaflet's, or the leaflet's for some foods?
2. **The day it starts, and a baby born early** (P1). The guide and the ideas open 24 weeks
   after the birth date (day 168), read as "around 6 months". «WHO says six months (180 days).»
   The app does not correct for an early birth: a baby born at 32 weeks is offered egg and
   peanut at about 4 months of corrected age. Keep day 168? Should a baby born early count
   from her due date, or should the guide tell her parents to ask first?
3. **Which food first, and how many meals** (P2, P5). The guide starts with vegetables that
   are not sweet. The other reading: «Which food first: NHS, a vegetable that is not so sweet (it names carrot and sweet potato as sweeter); the Dubai leaflet, boiled vegetables, carrots among them; AAP, iron-rich foods among the first.»
   The plan gives one meal a day to start, two from 7 months and three from 10: «The 2 at 7 to 9 months is ours, inside "gradually move towards 3". WHO gives 2 to 3 meals at 6 to 8 months and 3 to 4 from 9.»
   Accept both?
4. **The days between first tastes** (P19, P27). Three days between first tastes of
   allergens. For other new foods "Fill the week" plans one a day at most and never on two
   days running, and an idea that mixes foods ("Spinach and potato mash") counts as one new
   food. The other reading: «AAP's allergen page says at least a day; another AAP page, several days; BSACI, not 2 new foods on the same day. NHS gives no number.»
   Set the two numbers, and say whether a mixed idea may count as one new food.
5. **Three foods first, and egg before peanut** (P8, P19). "Fill the week" plans a first
   allergen only once three foods are in her log («AAP says "a few first foods".»), and
   offers egg, then peanut, then the others. «BSACI gives this order only for babies at higher risk (eczema, or a food allergy already), from 4 months. NHS and AAP give none.»
   The three foods are a rule of "Fill the week" alone: a parent can plan the egg idea from
   its own page before any other food is in her log. Keep 3, and the order? Should an idea's
   page wait for the three foods too?
6. **A first taste a person types** (P27). The three days hold what the app proposes and
   offers. A food of hers whose name may hold an allergen that is not in her log ("Hummus"
   saved with None) has no chip on a day's sheet under 12 months, so it can only be typed;
   from 12 months, where the guide ends, the chip is back. A parent can still type "Scrambled
   egg" on the day after a first peanut: it is saved, and then counts as a first taste for the
   days around it. Should a typed food be held to the three days? Should the chip stay away
   after 12 months? Should a first taste read her log once more at the tap, not only as the
   sheet opens (rule 6)?
7. **Eczema or a known allergy** (P9). The app does not ask. The guide says "With eczema or a
   known food allergy, ask the doctor before a new one.", and words on the health card's
   Allergies line hold every idea with a new allergen. The other reading: «BSACI disagrees on the family part: a family member's food allergy alone is not a higher risk.»
   BSACI also «says asking "should not delay introduction of allergenic foods beyond 12 months of age"».
   Should the app ask about eczema before it offers egg and peanut? Should the line say not
   to wait long?
8. **How a first taste is given** (P6, P19, P22). The lines say "a small taste", "early in
   the day" and "on a day with no illness". The other reading: «BSACI says "Start low e.g. ¼-½ teaspoon"»;
   «the BSACI leaflet: "Choose a day when your baby is well."»; and
   «"early in the day, at home" is on no opened page». Show an amount? Keep "early in the
   day"?
9. **Watching, and what a reaction looks like** (P30 to P33). The new-food watch says it: what
   to look for in the first 2 hours and over the next days (P31), the ambulance signs above
   everything (P32), and what to do after a sign (P33). Are those lines right? The Log sheet
   is unchanged by the watch: saving a meal with Swelling or Vomiting there shows no more than
   saving any meal. Should saving a reaction show the way to Emergency at once, to whoever
   logs it?
10. **When a meal settles, and how far back a reaction reaches** (P10). A meal settles when
    its day is over and it is 12 hours old, and a reaction reaches back 12 to 24 hours. So a
    rash saved on banana the morning after a first egg at 08:00 does not count against the egg,
    and the card still reads "Logged, no reaction on record: egg." The other reading: «NHS: reactions usually come within a few minutes, may take up to 2 hours, and in some allergies, such as cows' milk allergy, up to 3 days.»
    Is the reach right, and should it be longer for milk? And the other way: a rash on banana
    two hours after a first egg puts "A reaction on record: egg." on the card and holds egg
    for good. Is that right? It also counts against an allergen she has eaten many times
    with none: yoghurt for the twentieth time at 08:00, a rash on banana at 10:30, and milk
    is held for good and no longer kept in, where P7 says to keep it in. Should a meal of an
    allergen already tried be left out of the reach?
11. **One clean meal, and one tap** (P7, P10). One clean meal makes an allergen tried: "Fill
    the week" then plans it once a week. Is one meal enough, for milk too?
    And once a week: «BSACI says "e.g. at least once per week".»
    "Log it" does not wait for a clean meal. It saves a planned food in one tap once that food
    is in her log under that name with the same pick, clean or not: after a first "Scrambled
    egg" saved with Egg at 20:00, the same food planned for the next morning is saved in one
    tap, while the card still reads "Logged, too soon to say: egg." A
    first time under a name always opens the sheet. Should one tap wait until the allergen is
    tried?
12. **What a reaction holds, and for how long** (P9, P10). For good: the food, every food
    eaten in the 12 to 24 hours before it, every allergen it points at, and every idea with
    an allergen that is not in her log. Nothing lifts a hold but changing the entry. The other reading: «The core is BSACI's "Avoid the causative food, do NOT reintroduce." A block for good is stricter than the pages: BSACI allows another try 1 to 2 weeks later after a slow reaction that is not severe, and says a red rash round the mouth from tomato or citrus is not an allergy.»
    And: «No opened page says to hold other first tastes after a reaction to one food.»
    Should a hold lift, and how: never, when her doctor says, or after a time? Should first
    tastes of other allergens wait? As it is, such an allergen is held only until one meal is
    saved with it picked: its ideas are then offered again, before that meal is clean. Should
    it wait until the meal is clean?
13. **A reaction the app cannot place** (P26). A rash logged alone, or after "Tomato",
    "Orange", "Mango", "Rice", "Porridge", "Peas", "PB toast" or "Fish fingers" saved with
    None, holds every allergen for good: nothing with an allergen is proposed, offered or saved
    in one tap. That stops the allergens she already eats with no reaction too, where P7 says
    to keep them in. It lifts only when someone changes an entry: picks an allergen on the
    reaction's, or names the unread food in words the app knows. These are everyday foods. Keep
    it, hold less, or ask the parent at once what the meal held? The Meal entry always asks
    what was eaten, so a rash logged alone carries whatever was typed ("Rash"), and the app
    reads that as a food it does not know (rule 2). Should a reaction be loggable on its own,
    or should the sheet say to add it to the meal it followed? And the other side of the rule:
    a rash saved with a pick is placed by the pick, whatever was eaten earlier. After "Fish
    fingers" saved with None at 08:00 and a rash on "Plain yoghurt" saved with Milk at 12:00,
    milk, fish and the fish fingers are held, and egg already tried is still kept in, though
    the crumb may hold egg. Should the unread food hold every allergen then too?
14. **The mark on a planned meal** (P9). The row shows the reaction's word alone ("Rash on
    record"), with no advice, to everyone who sees the plan. The Calendar shows the same meal
    with no mark. Is the word enough? Should the Calendar carry it? The mark follows only a
    reaction that rules the meal out (rule 9): a food held only because its name starts as the
    reaction's food does ("Pear" after "Peanut butter") wears none. A first egg planned for
    Wednesday keeps "New", and its
    place on the list to buy, after a rash on banana on Monday, while the egg idea's own page
    says "Not offered: a reaction or an allergy is on record. Ask the doctor first." So does
    every meal with an allergen while a reaction cannot be placed (rule 8). Only "Log it"
    changes: it opens the sheet. Should such a row say so too?
15. **What counts as tried** (P25). Only a pick. So a baby who eats "Cheese" saved with None
    is still offered yoghurt as a first taste of milk, and each cheese day counts as a first
    taste too: it keeps the yoghurt idea back for the two days after. Anyone who logs can
    pick, a carer too.
    The names that take a pick away are few: "Egg yolk" and "Oat milk" do; "Coconut yoghurt"
    saved with Milk and "Gluten-free bread" saved with Wheat do not. After "Egg yolk" saved
    with Egg the card says "Logged, too soon to say: egg." until a whole egg is clean. The
    Meal entry takes one allergen a meal: after a rash on "Pancake" saved with Egg, the app
    holds egg, milk and wheat by the name alone. Is the rule right? Is a name missing? Should
    the entry take more than one allergen?
16. **Formula and breast milk** (P24). Feeds are not read. A baby on a cows'-milk formula
    every day keeps milk under "Not logged yet:", and yoghurt is offered to her as a first
    taste. A reaction after a feed is not read either. Should a formula feed count milk as
    tried, or should the app ask which formula she takes?
17. **Names the app cannot read** (P9, P25). Latin letters only, the Arabic words for honey
    and for milk as a drink apart, and only the words of its list. After a sesame reaction, "حمص" saved with None is
    not held, and is saved in one tap. The list also reads wide: "Butter beans" and "Coconut
    yoghurt" count as milk after a milk reaction. Must Arabic script be read before the
    switch goes on? Is a word missing, or wrong?
18. **The "Not yet" list** (P4, P11 to P16, P18, P25). Is the list right, and complete? Where
    the other reading differs. Nuts: «NHS also allows crushed or flaked nuts, and nut butter spread on toast»;
    here chopped, crushed and flaked nuts are held. Eggs: «NHS lets an egg with the UK red lion stamp be runny; the app gives one rule for every egg, as AAP does.»
    Fish: «Shark, swordfish and marlin: NHS. King mackerel: AAP.»; king mackerel is not on
    the list here. Mould-ripened cheese, rice drinks and the cut for round foods were not
    held to an opened page. The reading knows only its words ("Brie", not "Blue cheese";
    "Salted", not sugar or a stock cube; "Whole grapes", not "Grapes"), and it stops at 12
    months, though the list says no whole or chopped nuts before 5 years. Is that enough? It
    holds any milk named as a drink, a goat's or a camel's too, and "Banana milk". It runs
    before 24 weeks and with no birth date as well. And a person can still type or log a
    "Not yet" food, honey too, and the app says nothing. Should it?
19. **Pulses** (P6). «NHS's page on food allergies in babies names beans, lentils and peas among the foods that can trigger a reaction, to be given one at a time; the two Best Start in Life lists leave them out.»
    The app treats none of them as an allergen, and has two lentil ideas, one from 6 months.
    Should lentils get a first taste of their own?
20. **Each of the 23 ideas** (below, in full). The month, the amounts, the texture and the
    test for "done". The other reading on those tests. Meat: «No pink: NHS (poultry and minced products; red meat in its baby recipe). AAP names ground beef and tests with a thermometer, not by colour.»
    Minutes: «NHS gives minutes for boiled, chopped vegetables only.» "Serve lukewarm." rests
    on no page (P21).
21. **What the guide does not say** (no row). Nothing on iron, on water, on vitamin D, or on
    keeping and reheating cooked food. Should any of it be there before families read the
    guide?
22. **Carers and a meal planned from an idea** (rule 10). Under `parents`, a carer sees no
    guide and no ideas, and a meal a parent planned from an idea reads "Nothing planned" on
    the carer's plan and is left off the carer's Calendar. The carer may be the one who feeds
    the baby that day. Should a carer see the meal's name, with "Log it"? Its page too? Or
    nothing, as now? Carers do see the new-food watch (question 32).
23. **The helper's solids skill** (not behind the switch). The helper already answers
    questions about solids, for anyone who may use it, and is told: "Common allergens (egg,
    peanut, dairy, wheat, fish) early and often once solids start, one new one at a time,
    unless the doctor says otherwise." No row here holds it, and `MEAL_IDEAS` does not switch
    it off. Should it be read with this register?
24. **The line "Not yet read by a paediatrician."** (P28). It stands on the guide and on
    every idea's page until this register is read. It is taken out by hand. Say what should
    stand there after: your name and the date, or nothing.
28. **Watch days for a food that is not an allergen** (P30). 3 is ours; AAP 3 to 5, "at least
    a day" and "several days"; BSACI only "not 2 new foods on the same day"; NHS none. The
    Dubai leaflet: "no more than one new food every three to five days" and "Continue with
    that one food for 3-7 days before introducing another new food". Counted in home days.
    Should the food be given again on days 2 and 3 before it counts as watched?
29. **The checks** (P30). 2 hours, 18:00 that day for a meal by 14:00, 18:00 on days 2 and 3;
    a tick covers the 24 hours before it. Enough, or too strict?
30. **Every sign is a reaction, for good** (P31, P9). A rash round the mouth from tomato, a
    vaccine fever or an eczema flare saved as a sign holds every first taste for good (rule 4).
    BSACI: "Delayed-type allergy cannot trigger anaphylaxis", "you can try giving the food
    again 1-2 weeks later". Keep every sign a reaction, or save the "later" signs to the note
    only? Keep, add or drop which signs (left to the ambulance line: swollen lips, cough,
    wheeze; left out: crying, food refusal, blood in the stool, constipation)?
31. **Loose stool, twice** (P31, rule 2). "Tummy after: Loose stool" on a meal is not a
    reaction; the watch's "Loose stool, much more often than usual." is. Should the two meet:
    one held, both, or neither?
32. **Carers and the watch** (P30 to P34, rule 10). Carers see these lines and tick once the
    watch's own switch is on. "Ask the doctor": should a carer read "tell the parents"? The
    lines are English only; the simple screen shows no watch; Home shows only the child on
    screen, so a check due for a twin not on screen shows nowhere on Home. DHA: "Monitor your
    baby's nutrition yourself, and do not depend on the caregiver."
33. **How urgent a sign is** (P31 to P33). AAP's Symptom Checker says "Go to ER Now" for hives
    all over, major face swelling or vomiting within 2 hours of a high-risk food (nuts, fish,
    shellfish, eggs); BSACI calls the same "Mild-moderate symptoms ... not dangerous"; skin
    and gut signs together within 2 hours is how anaphylaxis is often described. The app ships
    the stricter line for a sign in the first 2 hours, or two signs together (P33). May it be
    softened to "ask the doctor", and for which signs?
34. **What "watched" may say** (P30). "watched 3 days" and "watched 3 days, nothing logged"
    are records of checks, not a test; the sheet's ready state says "It is not an allergy
    test." Enough, or say it elsewhere too?
35. **A mix: one food or several** (P30, P34, P19). Split at commas, "and", "with"; some idea
    titles do not name their foods ("Soft-cooked vegetable sticks"). Fill now plans one new
    food every 3 days and never two new parts in one meal.
36. **The wait after a reaction** (P33). 3 days from the day a reaction was seen; then the
    plan names a day again. Longer, or until the doctor says?
37. **Watching again** (P30). A food she has had but not watched is watched again in its next
    mix; a food whose watch saw a reaction, whenever she has it. Right?
25. **Every row marked "Ours"** (P10, P19 to P21, P23 to P30, and the parts of P1, P5, P7, P8
    and P9 that are ours): accept or change each. Most have a question above.
26. **The helper is stricter than "Fill the week"** (P29). It offers nothing while the card
    names an allergy or a reaction cannot be placed, where "Fill the week" still fills the
    plain rows; and it moves a food of hers only once a meal of it has settled with no
    reaction, which "Fill the week" does not ask. Keep both, or match "Fill the week"?
27. **"No fish" against keeping an allergen in** (P29, P7). "Fill the week" plans fish once a
    week once fish is in (P7). The example "No fish this week." asks for the opposite, and the
    helper will do it, as a parent can already clear fish by hand. Keep the example, drop it,
    or have the helper keep one meal of each allergen that is in?

## The sources

The short names the rows use, as they were written on 4 December, and whether the other
reading opened the page on 2 December 2026.

| Short name | Page | Opened on 2 December 2026 |
|---|---|---|
| NHS first foods | "Your baby's first solid foods", nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/ | Yes: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/ |
| NHS 6 months | Best Start in Life, "From around 6 months", nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/ | Yes: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/ |
| NHS 7 to 9 | Start for Life, "7 to 9 months", nhs.uk/start-for-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/ | Not at this address. The page that was opened: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/ |
| NHS 10 to 12 | Start for Life, "10 to 12 months", nhs.uk/start-for-life/baby/weaning/what-to-feed-your-baby/10-to-12-months/ | Not at this address. The page that was opened: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/10-to-12-months/ |
| NHS allergies | "Food allergies in babies and young children", nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/ | Yes: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/ |
| NHS avoid | "Foods to avoid giving babies and young children", nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/ | Yes: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/ |
| NHS choking | Best Start in Life, "Safe weaning", nhs.uk/best-start-in-life/baby/weaning/safe-weaning/ (the cut for round foods was found on NHS local-service pages, not on this one) | Not opened. Its page "Preparing food safely" was: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/ |
| CDC | Named in P19 only, for "3 to 5 days" between new foods; found by search | Not opened |
| Ours | No source gives it. The app's own choice, said so in its row. | No page |

The other pages that reading opened and "The rows against the opened pages" names:

| Page | Address |
|---|---|
| NHS Best Start in Life, Introducing foods that could trigger an allergic reaction | https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/ |
| NHS, Food allergy | https://www.nhs.uk/conditions/food-allergy/ |
| NHS, Drinks and cups for babies and young children | https://www.nhs.uk/baby/weaning-and-feeding/drinks-and-cups-for-babies-and-young-children/ |
| NHS Best Start in Life, Food and drinks to avoid | https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/ |
| NHS, Children's food: safety and hygiene | https://www.nhs.uk/baby/weaning-and-feeding/childrens-food-safety-and-hygiene/ |
| NHS Best Start in Life, Storing and reheating food | https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/storing-and-reheating-food/ |
| NHS, Help your baby enjoy new foods | https://www.nhs.uk/baby/weaning-and-feeding/help-your-baby-enjoy-new-foods/ |
| NHS, Meat in your diet | https://www.nhs.uk/live-well/eat-well/food-types/meat-nutrition/ |
| NHS Best Start in Life recipe, Tender lamb strips (6 months or older) | https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/tender-lamb-strips/ |
| NHS Best Start in Life recipe, Simple baked fish (6 months or older) | https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/simple-baked-fish/ |
| AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens | https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx |
| AAP (healthychildren.org), When can babies start solid foods? | https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/Starting-Solid-Foods.aspx |
| AAP (healthychildren.org), Breastfeeding and solid foods: working together | https://www.healthychildren.org/English/ages-stages/baby/breastfeeding/Pages/Working-Together-Breastfeeding-and-Solid-Foods.aspx |
| AAP (healthychildren.org), Food allergies in children | https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Food-Allergies-in-Children.aspx |
| AAP (healthychildren.org), Peanut allergy: what to know about the latest prevention guidelines | https://www.healthychildren.org/English/health-issues/conditions/allergies-asthma/Pages/Peanut-Allergies-What-You-Should-Know-About-the-Latest-Research.aspx |
| AAP (healthychildren.org), Healthy fish choices for kids | https://www.healthychildren.org/English/safety-prevention/all-around/Pages/Protecting-Your-Children-From-Contaminated-Fish.aspx |
| AAP (healthychildren.org), Salmonella infections in children | https://www.healthychildren.org/English/health-issues/conditions/infections/Pages/Salmonella-Infections.aspx |
| AAP (healthychildren.org), Foodborne illnesses prevention for families | https://www.healthychildren.org/English/health-issues/conditions/prevention/Pages/Food-Borne-Illnesses-Prevention.aspx |
| AAP (healthychildren.org), Baby-led weaning: is it safe? | https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/baby-led-weaning-is-it-safe.aspx |
| BSACI, Early introduction of food allergens | https://www.bsaci.org/resources/allergy-management/food-allergy/allergy-prevention/early-introduction-of-food-allergens/ |
| BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018) | https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf |
| BSACI, Egg allergy patient information leaflet (March 2024) | https://www.bsaci.org/wp-content/uploads/2024/03/Egg-Allergy-PIL.pdf |
| Dubai Health Authority, Infant Nutrition leaflet (2022) | https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf |
| WHO, Child health and development (questions and answers, 2011) | https://www.who.int/news-room/questions-and-answers/item/child-health-and-development |
| WHO, Infant and young child feeding (fact sheet) | https://www.who.int/news-room/fact-sheets/detail/infant-and-young-child-feeding |
| NHS, Anaphylaxis | https://www.nhs.uk/conditions/anaphylaxis/ |
| AAP (healthychildren.org), Causes of vomiting in infants and children | https://www.healthychildren.org/English/health-issues/conditions/abdominal/pages/Infant-Vomiting.aspx |
| AAP (healthychildren.org), Symptom Checker: Food Allergy | https://www.healthychildren.org/English/tips-tools/Symptom-Checker/IFrame/Pages/symptomviewer.aspx?symptom=Food+Allergy |

The rest of its 46 pages are not named here: no line of theirs was set beside a row.

## The rows

The Source column is as it was written on 4 December, from a search. What the opened pages
say of each row is in the next table.

| Row | What the app says or does | Source | Read by a paediatrician |
|---|---|---|---|
| P1 | Meals, the guide and the ideas start at 24 weeks (day 168, the app's line since November) and not before. NHS: solid food from around 6 months. | NHS first foods | No |
| P2 | The first ideas offered are vegetables that are not sweet (broccoli, cauliflower, spinach), before the sweeter vegetables and fruit. | NHS 6 months | No |
| P3 | Texture by age: around 6 months smooth or mashed, with soft finger foods; 7 to 9 months mashed with soft lumps, and finger foods; 10 to 12 months chopped, in soft chunks. | NHS 6 months, NHS 7 to 9, NHS 10 to 12 | No |
| P4 | No salt and no sugar in any idea, and plain water for cooking; no stock cubes or gravy. | NHS avoid | No |
| P5 | Meals a day by age, which is also the plan's rows a day: one to start, two from 7 months, three from 10 months. NHS: once a day to start, moving towards three meals from 7 to 9 months, three a day by 10 to 12. The two at 7 months is ours. | NHS 6 months, NHS 7 to 9, NHS 10 to 12; ours | No |
| P6 | The foods that can cause a reaction (the Meal entry's nine answers: egg, peanut, milk, wheat, fish, sesame, tree nuts, soy, shellfish) go in one at a time, in a small amount, from around 6 months. The app never proposes two new ones on one day. | NHS allergies | No |
| P7 | Once one is in with no reaction, it is kept in: "Fill the week" plans each such allergen once a week. | NHS allergies | No |
| P8 | Egg and peanut are the first two allergen ideas offered. NHS: delaying them beyond 6 to 12 months may raise the risk of an allergy to them. | NHS allergies | No |
| P9 | While a reaction is on record in her log (after any food, for good), or the child's card names an allergy, no idea with an allergen that is not already in her log is offered, and the guide says to ask the doctor. NHS says to talk to a GP or health visitor first for a baby with eczema or a diagnosed food allergy; holding on any logged reaction is ours, and stricter. A card whose Allergies line says there is none ("None", "None known", "N/A") names no allergy; any other words do. A food she has logged is not proposed again when a reaction is on record after it, after a meal with its allergen, or after a food with a like name ("Eggs" for "Scrambled egg", "Yoghurt" after a reaction to a meal logged with milk): ours. A reaction on record points at an allergen in three ways: the meal it followed was logged with it; the same food was logged with it on another day ("French toast" with egg last week, and today left at "None", where the Meal entry starts); or the food's own name tells it, by the allergen's own name, a word the ideas know it by (egg, omelette, peanut, yoghurt, pasta, fish, tahini, sesame, milk, wheat) or a word of the wider list (P25: cheese, labneh, butter, bread, toast, salmon, hummus and the rest), give or take its ending, and not when the name says it is left out ("egg-free", "without egg"). A reaction counts against every meal it may belong to (P10): the one it was saved on, and each earlier meal that had not settled when it came. A rash after "Omelette fingers" logged with "None" points at egg: every egg idea is held, egg is no longer kept in by "Fill the week", and Log it opens the sheet instead of saving an egg meal in one tap. It reads too much rather than too little ("Coconut yoghurt" points at milk), and it knows only its words: a reaction after a food it cannot read holds every allergen (P26). A food whose name may hold an allergen a reaction points at is held the same way whatever it was saved with ("Labneh" and "Cheese on toast" after a reaction that points at milk): not proposed, not a chip, not one tap. A meal planned before a reaction that the reaction rules out says so on its row ("Rash on record", where "New" would stand), is left off the list to buy, and is never saved in one tap. The mark and the list follow only a reaction that rules the meal out: one on record after that very food, however its name is written ("PB"), or counted against it (P10); after a food that shares a whole word with it, give or take the ending ("Carrots", "Apple sauce", "Chicken soup"), or that the ideas know by another name ("Courgette" after "Zucchini"); one that points at an allergen it carries or names, or at the idea it is. The hold reads a like name wider, by its first letters, and a word of one or two letters whole: "Pear" after a rash on "Peanut butter", and "PB" after a rash on "PB toast", are held and wear no mark. An idea is held whenever its own row would wear the mark, or its title is such a like name ("Sweet potato mash" after a rash on "Mashed potato"): not a chip, not in the guide's list, no "Plan it", not proposed. A meal that is only held (a first taste of another allergen while a reaction is on record, or any meal with an allergen while a reaction cannot be placed, P26) keeps its row and its place on the list, and loses its one tap (question 14). Names are read however they were typed: "Sweet-potato", "Crêpe" and "Crepe", "Zucchini" for courgette. In Latin letters only: a name typed in Arabic script is not read, so "حمص" saved with "None" is not held after a sesame reaction (question 17). Ours. | NHS allergies; ours | No |
| P10 | A meal counts as eaten with no reaction only once it has settled: its day is over, in the home's time, and it is 12 hours old. A meal at 08:00 settles at midnight; one at 22:00, at 10:00 the next morning. No source gives a number of hours. Until then a reaction logged later, alone or on another meal, counts against it too (the Meal entry always asks what was eaten, so a reaction logged alone carries whatever was typed: P26): by the meal's hour that reaches back 12 to 24 hours, never further. First egg at 08:00 and a rash logged at 10:30, alone or on "Banana", is a reaction on record after egg. A meal that had settled before the reaction came is not touched by it: the same rash logged the next morning does not count against that egg (question 10). Nor is a meal eaten after the reaction. | Ours | No |
| P11 | Eggs are cooked until the white and the yolk are firm. NHS allows runny eggs with the British Lion stamp; that stamp does not exist here, so the app says firm, always. | NHS avoid | No |
| P12 | Peanut is given as smooth peanut butter stirred into food, never alone, never whole or chopped. Whole nuts not before 5 years. | NHS avoid, NHS allergies | No |
| P13 | Honey not before 12 months. | NHS avoid | No |
| P14 | Cows' milk in food from around 6 months (plain full-fat pasteurised yoghurt with no sugar; milk in cooking), not as a drink before 12 months. | NHS allergies, NHS avoid | No |
| P15 | Small round foods are cut lengthways into quarters, hard raw foods are cooked until soft, and someone stays with the baby for the whole meal. | NHS choking | No |
| P16 | Fish: every bone out; no shark, swordfish or marlin. | NHS avoid | No |
| P17 | Breast milk or formula stays the main drink until 12 months. | NHS 10 to 12 | No |
| P18 | On the "Not yet" list without an idea of their own: mould-ripened and unpasteurised cheese, and rice drinks. | NHS avoid | No |
| P19 | The rules of "Fill the week" that no source gives: one new food a day at most, and not on two days running; with the new-food watch on, none within 2 days of another new food (one every 3 days), none before the next new food's day (P30) and never a meal with two new foods (P34) (a new food a parent planned for the day after counts, and a row stays empty before the rule is broken); a new allergen only as the day's first meal, at least 3 days from any other new one, and only once three foods are in her log; an allergen counts as "in" once a meal with it is clean (P10), and until then it is not planned again; nothing logged today is proposed again for today. "New" is a food not logged under this name (with the new-food watch on, a food with a part not in her log), or a meal whose allergen is not in her log; a food or an allergen first logged today or yesterday is that day's new thing. A food she logged is proposed again only when every allergen it carries is in: all it was ever logged with, and the allergen of the idea it is named after ("Plain yoghurt" logged with soy carries both, so it is not proposed as either). An idea whose name is near a reaction on record is not proposed. A food's name is read too (P25): a food whose name may hold an allergen that is not in ("Peanut butter toast" saved with "None", or typed on the plan) is a first taste on its day for the 3 days, and is not proposed again as an ordinary food; an allergen saved only with a food whose name sets it aside ("Egg yolk") is not in, and its first taste is still to come, never while that meal is too new to be clean; after such a meal the first meal that counts ("Scrambled egg") is a first taste on its own day for the 3 days; a food the "Not yet" list rules out is never proposed; and while a reaction cannot be placed (P26) nothing with an allergen is proposed at all. (The CDC says to wait 3 to 5 days between new foods; the NHS gives no number. The CDC page was found by search and never opened; the pages that were opened are in the next table.) The three foods and the day's first meal are rules of "Fill the week" alone: an idea's chip and "Plan it" do not ask for them (question 5). | Ours | No |
| P20 | Cooking times and the tests for "done" in the ideas: vegetables until very soft, chicken cooked through with no pink, fish white all through and flaking. Ordinary kitchen practice; no page was read for the minutes. | Ours | No |
| P21 | Cooked food is served lukewarm, not hot. Ordinary practice; no page was read for it. An idea that is not cooked, or is left to cool, does not say it. | Ours | No |
| P22 | A new allergen goes in on a day with no illness. Common advice from allergy clinics; it was not found on the NHS pages named here. The other reading found it in a BSACI leaflet (next table). | Ours; a BSACI leaflet, by the other reading | No |
| P23 | A first taste of an allergen comes with a food already in her log: an idea that would bring an allergen and another food that are both new (banana with peanut butter before banana) is not proposed, not offered and not planned from its page. It follows from "one at a time" (P6); the rule itself is ours. | NHS allergies; ours | No |
| P24 | The guide's Allergens card says of each allergen what her log holds, as a fact: a reaction on record (only when a meal it counts against was logged with that allergen: the meal it was saved on, or one that had not settled, P10); logged with no reaction on record (only once a meal with it is clean, P10, under a name that does not set it aside, P25); logged too lately to say (also an allergen saved only with such a name: "Egg yolk" with egg); not logged yet. An allergen that a reaction only points at (P9: by the food's name, or by the same food on another day) is in no line: the card does not say it has a reaction, and does not say it has none. While a reaction cannot be placed (P26) no allergen stands under "Logged, no reaction on record:": one that would is in no line either. | Ours | No |
| P25 | A food's name is read with care, and only ever to hold something back (Mido, 4 December 2026: "Only the allergen a parent picks when logging a meal counts as tried. A food's name can make the app more careful, never less."). Three readings, none of them shown to a person. (1) The allergens a name may hold, by a list of words: egg (egg, omelette, yolk, mayonnaise, custard, bayd, anda), milk (milk, dairy, yoghurt, labneh, laban, kefir, cheese and its kinds, jibneh, haleeb, cream, ghee, butter), peanut, tree nuts (almond, cashew, walnut, pistachio, hazelnut, pecan), wheat (wheat, pasta, bread, toast, flour, couscous, semolina, bulgur, freekeh, pitta, khubz, roti, chapati, naan), fish (fish, salmon, cod, tuna, sardine, hammour, samak and others), sesame (sesame, tahini, simsim, hummus), soy (soy, tofu), shellfish (shrimp, prawn, crab and others); a pancake and brioche are wheat, egg and milk. The words in full are under "What the app decides on its own". Whole words, give or take a final "s" or "es"; home words as they are typed in Latin letters, not in Arabic script. Breast milk and plant milks are no cows' milk, a flour of rice or corn no wheat, a nut or seed butter no milk. (2) A name that sets aside the allergen saved with it: "Egg yolk", "Mayo sandwich" or "Egg-free pasta" saved with egg, "Oat milk" saved with milk. Such a meal stays in her log as saved and does not count that allergen as tried, kept in or in. The names it knows are few: "Coconut yoghurt" or "Oat yoghurt" saved with milk, "Gluten-free bread" or "Rice bread" saved with wheat, and "Sesame oil" saved with sesame still count (question 15). (3) A food the "Not yet" list rules out before 12 months, by its name: honey in any form ("Toast with honey", "asal", and the word in Arabic script; a honeydew melon is none); a whole nut: any nut word, unless the word straight after it says it is made into something (butter, flour, milk, paste, powder, oil, puff) or "ground" or "smooth" stands beside it ("Peanuts", "Almonds", "Cashews", "Chopped nuts", "Crushed peanuts", "Flaked almonds", and "Porridge with milk and walnuts" or "Peanut butter and peanuts" too; "Peanut butter", "Almond milk" and "Ground almonds" are none); milk as a drink (the food itself is milk: "Milk", "Cow's milk", "Warm milk", "Full cream milk", "Camel milk", "Milk 60ml", "Milk in a cup", "Haleeb"; not breast milk, formula or a plant's milk, and not milk that goes into a food, "Porridge with milk") or a rice drink ("rice milk", "rice drink"); the words for both are under "What the app decides on its own"; a round food named whole ("Whole grapes", and the same for cherries, tomatoes, blueberries and olives; "Grapes" alone is none, as the list says to cut them); popcorn; a food named raw; a food named salted or salty, crisps and gravy (sugar and stock cubes are not read); a runny, dippy or soft-boiled egg; shark, swordfish and marlin; Brie, Camembert and a cheese named unpasteurised (no other cheese is read). It reads under 12 months, also before 24 weeks and for a child with no birth date, and stops at 12 months with the guide, though the list keeps whole and chopped nuts back until 5 years (question 18). "Fill the week" never proposes one, the day's sheet holds its chip back, and Log it opens the sheet instead of saving it in one tap. It reads too much rather than too little, and no reading ever counts an allergen as tried. | NHS avoid (the list); ours (the reading) | No |
| P26 | A reaction that cannot be placed: it was saved with no allergen picked, and one of the meals it counts against (P10) was saved with no allergen, is none of the ideas, and has a name that does not tell what was in it. Every word of the name is read, a short one too, a number apart. It does not tell when it has no food; no word that is a plain food the ideas know or a word of P25's list ("Red pepper", "First taste", "Sweets", and whatever was typed for a reaction logged alone, "Rash": the Meal entry always asks what was eaten); beside such a word, one that is neither, nor a word of how a food is made or served ("Toast with jam", "PB toast": the toast does not place what "PB" may be); a dish (a pancake: its name does not tell all that is in it); or fingers or sticks of fish or chicken, whose crumb may hold wheat, egg and milk ("Fish fingers"; "Toast fingers" and "Carrot sticks" are placed). The plain foods it knows are the ideas' own (apple, banana, carrot, pear, potato, chicken and the like; in full under "What the app decides on its own"): "Mango", "Tomato", "Orange", "Rice", "Porridge" and "Peas" saved with "None" cannot be placed either (question 13). A reaction saved with its allergen picked is placed by that pick, whatever else was eaten that day; the earlier meals still count for what it holds (P9, P10). It may have been to anything in that meal, so while it is on record "Fill the week" plans nothing with an allergen, no allergen idea is offered or planned from its page, her own foods that carry or name an allergen have no chip on the day's sheet, nothing that carries or names an allergen is saved in one tap, the Allergens card says of no allergen that it has no reaction on record (P24), and the guide says why in one line. A meal that is only held this way keeps its row and its place on the list to buy (P9). For good, as every hold here: only a changed entry places it, by an allergen picked on the reaction's own entry, or by the food named, or the allergen picked, on the meal whose name does not tell. | Ours | No |
| P27 | The 3 days between first tastes of allergens (P19) hold wherever the app proposes or offers a first taste, not only in "Fill the week": the day's sheet offers an allergen idea that is not in her log only on a day 3 days or more from every other first taste, logged or planned (a food whose name may hold such an allergen counts, P25; so does the first meal that counts after one whose name set the allergen aside, "Scrambled egg" after "Egg yolk"), and "Plan it" on the idea's page shows a day nearer than that as "too soon": it cannot be tapped, and one line under the days says why. On the day's sheet the idea is not among the chips on such a day, and no line says so. A first taste on Monday leaves out the two days before it and the two after: Thursday is offered. Under 12 months, also before 24 weeks and with no birth date (as the "Not yet" reading, P25), the day's sheet has no chip of a food of hers whose name may hold an allergen that is not in her log ("Peanut butter toast" saved with "None"): a tap on a chip would plan a first taste on any day. From 12 months, where the 3 days end with the guide, the chip is back ("Toast" always saved with "None"). What a person types on the plan is not held to the 3 days, though it then counts as a first taste for the days around it (question 6). If the week changed between the reading and the tap, nothing is saved and the week is read again. Her log is read again as the day's sheet or "Plan it" opens for a first taste; what another phone logs while that sheet stays open is not seen until it is opened again. | Ours | No |
| P28 | Until a paediatrician has read this register, the guide's last line and every idea's page say that none has. The line goes when the last column of these rows says yes: by hand, in a change to the code (question 24). | Ours | No |
| P29 | "Change the week" (a parent asks the helper in a few words; the examples "No fish", "No fish this week.", "No new foods" and "No new foods this week."): it shows only where the ideas show, to a parent, and not while her log is incomplete, the card names an allergy, a reaction cannot be placed (P26), or fewer than 3 foods are in her log. The helper answers only with numbers from a list the server makes: the ideas "Fill the week" may use (no first taste, nothing held, P9, P25, P26), and her own foods with no reaction on record and nothing holding them, each with at least one settled meal with no reaction (P10), every allergen it carries or may hold kept in (P7), none on the "Not yet" list (P25), at most 30 of them. It never changes today, a day with a first taste, a typed food that is not in her log, a row whose allergen is not the food's own, or a day of more than 3 meals; they are given to it as counts only. Every meal it puts in is read against these rules again, and the changed week against the limits of "Fill the week" (P19: one new food a day, no new food two days running, or with the new-food watch on none within 2 days of another, a food once a day): the answer is refused whole if a meal it put in breaks one, or if the week breaks one it did not break before (clearing a day can make a later meal new). A day a parent planned past a limit and the helper leaves alone stays as it is. Nothing is saved until the parent takes the days ("Use these days"), and "Undo" puts them back. Her name, her birth date, the card, her reactions and the dates never leave the server; the helper reads the parent's words, the list's names and the weekdays. | Ours | No |
| P30 | The new-food watch (in plain sentences): a food new to her log, eaten before 12 months, is watched for 3 home days from its first meal she ate; checks 2 hours after it, at 18:00 that day for a meal by 14:00, and at 18:00 on days 2 and 3; a tick covers the 24 hours before it, a check no tick covered is missed and the food is not marked watched (the first tick saved for her also covers the checks before it); a food is split into its parts at commas, "and", "with", "+", "&" and "/"; checks and signs can be saved until 18:00 on day 4; a parent marks it watched once every check is covered, day 3 is over and no reaction was logged on any meal in that time, and the app then says "It is not an allergy test."; a sign is saved as the reaction on the first meal of the newest running watch, timed when it was seen, with a line in its note, and counts against every food being watched at that time; the next new food waits until the day after day 3 of a watch of a new food, or 3 days after a reaction; "Fill the week" and "Change the week" place at most one new food every 3 days; a meal of watched foods starts no watch, a mix with a food she has had but not watched starts its watch, and so does a food whose last watch saw a reaction; a refused meal starts none; a re-watch of a food she has had holds no new food back. It has its own switch and shows only where the guide's switch is on too, to carers too. Allergens keep P9, P10, P19, P25 and P26. | Ours (3 is the low end of AAP's and the Dubai leaflet's "3 to 5 days"; the check times are ours) | No |
| P31 | What to look for after a new food: in the first 2 hours, hives or a red, itchy rash, a swollen face or eyes, being sick; later and over the next days, being sick again and again or reflux worse, loose stool much more often than usual, eczema much worse than usual or new red, itchy skin. Each is saved as a reaction (Rash, Swelling, Vomiting, Other). | NHS allergies; NHS, Food allergy; BSACI and BDA booklet; AAP, When to introduce egg…; AAP, Symptom Checker: Food Allergy; AAP, Causes of vomiting | No |
| P32 | The ambulance signs, shown above everything on the watch sheet: lips or tongue suddenly swollen, struggling to breathe, limp or floppy. | NHS allergies; NHS, Anaphylaxis | No |
| P33 | After a sign: stop that food and ask the doctor; being sick again and again: call the doctor now; a sign in the first 2 hours after the food, or two different signs within 2 hours: "Soon after the food, or two signs together: call the doctor now, or an ambulance for any sign at the top." (the stricter line ships until question 33 is answered); on the plan, for 3 days after a reaction seen in a watch, "Reaction logged: ask the doctor." instead of the next new food's day. | NHS allergies; AAP, Causes of vomiting; AAP, Symptom Checker: Food Allergy; BSACI and BDA booklet | No |
| P34 | One new food at a time; two new foods at once leave a reaction with no known cause. | AAP, When to introduce egg…; AAP, When can babies start solid foods?; AAP, Breastfeeding and solid foods; AAP, Food allergies in children; Dubai Health Authority leaflet; BSACI and BDA booklet | No |

## The rows against the opened pages

One entry for each row above. The second column names every page the other reading opened
for the lines that cover the row, with its address. In the third column, words between « and »
are copied letter for letter from the other register, and "Its G4" names that register's own
line, with how it marks the line: "page opened, 2 December 2026" or "our own rule". Every
other word in this table is this register's. "Not opened" means that no page was opened for
that row, or for that part of it.

| Row | Pages opened on 2 December 2026, each with its address | What the other register records of them | What no opened page covers |
|---|---|---|---|
| P1 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS Best Start in Life, Feeding at 7 to 9 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf<br>WHO, Child health and development (questions and answers, 2011): https://www.who.int/news-room/questions-and-answers/item/child-health-and-development | Its P4 (marked "our own rule"): «NHS: solids from around 6 months; more mashed, lumpier and finger foods at 7 to 9 months.» «168 days is read as "around 6 months" (WHO: 180 days).» | The 24 weeks (day 168) are the app's own line. Covered: "around 6 months". |
| P2 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS Best Start in Life, Feeding your baby from around 6 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf | Its P8 (marked "our own rule"): «NHS: you might start with single vegetables and fruits; what matters is a wide variety.»<br>Its question on the first food: «Which food first: NHS, a vegetable that is not so sweet (it names carrot and sweet potato as sweeter); the Dubai leaflet, boiled vegetables, carrots among them; AAP, iron-rich foods among the first.» | Not opened for the three examples: that register does not say that a page names broccoli, cauliflower and spinach. It does not say which AAP page speaks of iron. |
| P3 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS Best Start in Life, Feeding at 7 to 9 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf<br>WHO, Child health and development (questions and answers, 2011): https://www.who.int/news-room/questions-and-answers/item/child-health-and-development<br>NHS Best Start in Life, Feeding your baby from around 6 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/<br>NHS Best Start in Life, Preparing food safely: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/<br>AAP (healthychildren.org), Baby-led weaning: is it safe?: https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/baby-led-weaning-is-it-safe.aspx | Its P4 (marked "our own rule"): «NHS: solids from around 6 months; more mashed, lumpier and finger foods at 7 to 9 months.»<br>Its S15 (marked "page opened, 2 December 2026"; NHS): «Soft ripe fruit. Harder fruit is cooked to soften it first.»<br>Of the Dubai Health Authority leaflet: «smooth purees only at 6 months» | Not opened for two of the three ages: that register records no line on the texture at around 6 months or at 10 to 12 months, though both pages were opened. The Dubai leaflet differs (question 1). |
| P4 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS, Foods to avoid giving babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/<br>NHS Best Start in Life, Food and drinks to avoid: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf | Its S1 (marked "page opened, 2 December 2026"; NHS): «No salt, no stock cube, no sugar, no honey.»<br>Its G11 (marked "page opened, 2 December 2026"; NHS; Dubai Health Authority): «No added salt or sugar. No honey before 12 months.» | Not opened for gravy, nor for plain water in the cooking: that register has no line on either. |
| P5 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS Best Start in Life, Feeding your baby from around 6 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/<br>NHS Best Start in Life, Feeding at 7 to 9 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/<br>NHS Best Start in Life, Feeding at 10 to 12 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/10-to-12-months/<br>WHO, Infant and young child feeding (fact sheet): https://www.who.int/news-room/fact-sheets/detail/infant-and-young-child-feeding | Its P5 (marked "page opened, 2 December 2026"): «NHS: "To start with, your baby only needs a small amount of solid food, once a day"; "From about 7 months, your baby will gradually move towards eating 3 meals a day"; "From about 10 months, your baby should be having 3 meals a day". The 2 at 7 to 9 months is ours, inside "gradually move towards 3". WHO gives 2 to 3 meals at 6 to 8 months and 3 to 4 from 9.»<br>Its S19: «For the first meals NHS, AAP and the Dubai leaflet start at teaspoons or a few spoons.» | Covered. The two meals at 7 months are the app's own, in both registers. |
| P6 | NHS Best Start in Life, Introducing foods that could trigger an allergic reaction: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/ | Its G4 (marked "page opened, 2 December 2026"; NHS; BSACI; AAP): «Give new allergen foods one at a time, a very small amount first.»<br>Its G3 (marked "page opened, 2 December 2026"; NHS): «Egg and peanut can be given from around 6 months. Leaving them past 6 to 12 months may raise the chance of an allergy to them.»<br>Of two new foods on one day: «BSACI: "don't give 2 new foods on the same day"»<br>Of the list of allergens: «NHS's page on food allergies in babies names beans, lentils and peas among the foods that can trigger a reaction, to be given one at a time; the two Best Start in Life lists leave them out.» | Not opened for the list itself: that register does not set the Meal entry's nine answers against a page. The NHS list is longer (question 19). |
| P7 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>NHS Best Start in Life, Introducing foods that could trigger an allergic reaction: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/ | Its G6 (marked "page opened, 2 December 2026"; NHS): «Once she takes a food well, keep it in her meals.»<br>Of how often: «BSACI says "e.g. at least once per week".» | Once a week in "Fill the week" is the app's own. That register does not say which BSACI page holds the words on once a week. |
| P8 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>NHS Best Start in Life, Introducing foods that could trigger an allergic reaction: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/<br>BSACI, Early introduction of food allergens: https://www.bsaci.org/resources/allergy-management/food-allergy/allergy-prevention/early-introduction-of-food-allergens/ | Its G3 (marked "page opened, 2 December 2026"; NHS): «Egg and peanut can be given from around 6 months. Leaving them past 6 to 12 months may raise the chance of an allergy to them.»<br>Its P2 (marked "our own rule"): «BSACI gives this order only for babies at higher risk (eczema, or a food allergy already), from 4 months. NHS and AAP give none. Nothing opened contradicts egg before peanut.» | Egg before peanut is the app's own order, in both registers. |
| P9 | NHS Best Start in Life, Introducing foods that could trigger an allergic reaction: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-allergies/<br>NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>AAP (healthychildren.org), Food allergies in children: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Food-Allergies-in-Children.aspx<br>BSACI, Early introduction of food allergens: https://www.bsaci.org/resources/allergy-management/food-allergy/allergy-prevention/early-introduction-of-food-allergens/<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx | Its G5 (marked "page opened, 2 December 2026"; NHS; AAP): «Eczema or a food allergy, in her or the family: ask her doctor first.» «BSACI disagrees on the family part: a family member's food allergy alone is not a higher risk.»<br>Its G1 (marked "page opened, 2 December 2026"; BSACI; AAP): «Stop that food and ask her doctor.»<br>Its G17 (marked "our own rule"): «No opened page says to hold other first tastes after a reaction to one food. The pages say to stop the food and see the doctor after a reaction (G1); holding every first taste for good after any reaction is ours»<br>Its P11 (marked "our own rule"): «The core is BSACI's "Avoid the causative food, do NOT reintroduce." A block for good is stricter than the pages: BSACI allows another try 1 to 2 weeks later after a slow reaction that is not severe, and says a red rash round the mouth from tomato or citrus is not an allergy.» | Covered: asking the doctor first, and stopping the food. No page for the rest: holding for good, what a reaction points at, how names are read, the mark on a planned meal and the list to buy are the app's own. |
| P10 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>NHS, Food allergy: https://www.nhs.uk/conditions/food-allergy/<br>AAP (healthychildren.org), Food allergies in children: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Food-Allergies-in-Children.aspx<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx | Its P10 (marked "our own rule"): «The 12 hours keep a meal late in the evening from counting at midnight. NHS: reactions usually come within a few minutes, may take up to 2 hours, and in some allergies, such as cows' milk allergy, up to 3 days. A longer wait for milk, and how far back a reaction should reach (now: every meal not yet settled when it came), are the reader's.»<br>Its G13 (marked "page opened, 2 December 2026"; NHS; AAP): «Watch her after. A reaction can take up to 2 hours to show, sometimes days.» | No page gives the 12 hours, or which meals a reaction counts against: the app's own, in both registers. |
| P11 | NHS, Foods to avoid giving babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/<br>AAP (healthychildren.org), Salmonella infections in children: https://www.healthychildren.org/English/health-issues/conditions/infections/Pages/Salmonella-Infections.aspx<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf | Its S2 (marked "page opened, 2 December 2026"; NHS; AAP): «Egg cooked until the white and yolk are solid.» «NHS lets an egg with the UK red lion stamp be runny; the app gives one rule for every egg, as AAP does.» | Covered. |
| P12 | BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>NHS, Foods to avoid giving babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/<br>AAP (healthychildren.org), Peanut allergy: what to know about the latest prevention guidelines: https://www.healthychildren.org/English/health-issues/conditions/allergies-asthma/Pages/Peanut-Allergies-What-You-Should-Know-About-the-Latest-Research.aspx<br>NHS Best Start in Life, Preparing food safely: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/ | Its S3 (marked "page opened, 2 December 2026"; BSACI; NHS; AAP): «Never whole or coarsely chopped nuts. Nut and seed ground fine, or as a smooth paste, thinned. Never a lump or a spoonful of peanut butter.» «NHS's Preparing food safely says to chop or flake nuts; BSACI and AAP bar coarse pieces, and the line follows them.»<br>In its almond recipe: «No whole or coarsely chopped nuts before 5 years. (S3)»<br>Its question on nuts: «NHS also allows crushed or flaked nuts, and nut butter spread on toast» | Covered, and stricter here than the NHS page as that register reads it: "never whole or chopped", and the reading of a name holds chopped, crushed and flaked nuts back (question 18). |
| P13 | NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS Best Start in Life, Food and drinks to avoid: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/<br>NHS, Foods to avoid giving babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf | Its G11 (marked "page opened, 2 December 2026"; NHS; Dubai Health Authority): «No added salt or sugar. No honey before 12 months.» «Only the honey carries the age.» | Covered. |
| P14 | NHS Best Start in Life, Feeding your baby from around 6 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/<br>NHS Best Start in Life, Food and drinks to avoid: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/food-and-drinks-to-avoid/<br>NHS, Drinks and cups for babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/drinks-and-cups-for-babies-and-young-children/<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf | Its S11 (marked "page opened, 2 December 2026"; NHS): «Yoghurt full-fat, pasteurised, unsweetened. Cows', goats' or sheep's milk in cooking only: not a drink before 12 months.»<br>Of the Dubai Health Authority leaflet: «The leaflet: purees only at 6 months; egg yolk, chicken and lamb at 7 to 8; beef, fish and milk products at 9 to 12; shellfish and fresh cows' milk after 12; no spices.» | Covered by the NHS pages. The Dubai leaflet gives milk products later (question 1). |
| P15 | NHS Best Start in Life, Preparing food safely: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS, Help your baby enjoy new foods: https://www.nhs.uk/baby/weaning-and-feeding/help-your-baby-enjoy-new-foods/<br>NHS, Children's food: safety and hygiene: https://www.nhs.uk/baby/weaning-and-feeding/childrens-food-safety-and-hygiene/ | Its S7 (marked "page opened, 2 December 2026"; NHS): «Hard vegetables cooked until soft. Sticks the size of an adult finger.» «"Raw carrot" is NHS, Your baby's first solid foods.»<br>Its S8 (marked "page opened, 2 December 2026"; NHS): «Seated upright, never left alone.»<br>Its S13: «NHS says to mash chickpeas for very young children and that small round foods are more risky» | Not opened for the cut: that register has no line on cutting round foods lengthways into quarters, and this register found it by search on NHS local-service pages. The page this row names, "Safe weaning", is not among the 46; its page "Preparing food safely" is. |
| P16 | NHS Best Start in Life, Preparing food safely: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/<br>NHS Best Start in Life recipe, Simple baked fish (6 months or older): https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/simple-baked-fish/<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS, Foods to avoid giving babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/<br>AAP (healthychildren.org), Healthy fish choices for kids: https://www.healthychildren.org/English/safety-prevention/all-around/Pages/Protecting-Your-Children-From-Contaminated-Fish.aspx | Its S4 (marked "page opened, 2 December 2026"; NHS): «Check for bones.»<br>Its S5 (marked "page opened, 2 December 2026"; NHS; AAP): «Not shark, swordfish, marlin or king mackerel.» «Shark, swordfish and marlin: NHS. King mackerel: AAP.» | Covered. King mackerel is not on the list here (question 18). |
| P17 | NHS Best Start in Life, Feeding at 7 to 9 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/<br>NHS Best Start in Life, Feeding your baby from around 6 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/<br>NHS Best Start in Life, Feeding at 10 to 12 months: https://www.nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/10-to-12-months/<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/ | Its G8 (marked "page opened, 2 December 2026"; NHS): «Breast milk or formula is still her main drink until 12 months.» | Covered. |
| P18 | None. | Nothing. | Not opened. That register has no line on mould-ripened or unpasteurised cheese, or on rice drinks. The page this row names (NHS avoid) was opened for other lines; nobody held this row against it. |
| P19 | AAP (healthychildren.org), When can babies start solid foods?: https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/Starting-Solid-Foods.aspx<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>AAP (healthychildren.org), Breastfeeding and solid foods: working together: https://www.healthychildren.org/English/ages-stages/baby/breastfeeding/Pages/Working-Together-Breastfeeding-and-Solid-Foods.aspx<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>BSACI, Early introduction of food allergens: https://www.bsaci.org/resources/allergy-management/food-allergy/allergy-prevention/early-introduction-of-food-allergens/ | Its P1, the three days (marked "page opened, 2 December 2026"): «AAP; Dubai Health Authority. Choosing 3 is ours: the low end of AAP's "every 3 to 5 days" and the Dubai leaflet's "three to five days". AAP's allergen page says at least a day; another AAP page, several days; BSACI, not 2 new foods on the same day. NHS gives no number.»<br>Its P6, one new food a day (marked "our own rule"): «AAP: one single-ingredient new food every 3 to 5 days, at least a day, or several days, on three pages; the Dubai leaflet: one new food every 3 to 5 days, not many foods in one meal; NHS asks one at a time for allergen foods only, and its own recipes mix new foods.»<br>Its P9, other foods first (marked "page opened, 2 December 2026"): «BSACI; AAP. The 3 is ours: AAP says "a few first foods".»<br>Of the time of day: «"early in the day, at home" is on no opened page» | Not opened: the CDC page this row names is not among the 46. No page for "only as the day's first meal", nor for the words "early in the day" on an idea's page (question 8). The numbers are the app's own, in both registers. |
| P20 | NHS, Meat in your diet: https://www.nhs.uk/live-well/eat-well/food-types/meat-nutrition/<br>NHS Best Start in Life recipe, Tender lamb strips (6 months or older): https://www.nhs.uk/best-start-in-life/baby/recipes-and-meal-ideas/tender-lamb-strips/<br>NHS, Children's food: safety and hygiene: https://www.nhs.uk/baby/weaning-and-feeding/childrens-food-safety-and-hygiene/<br>AAP (healthychildren.org), Salmonella infections in children: https://www.healthychildren.org/English/health-issues/conditions/infections/Pages/Salmonella-Infections.aspx<br>AAP (healthychildren.org), Foodborne illnesses prevention for families: https://www.healthychildren.org/English/health-issues/conditions/prevention/Pages/Food-Borne-Illnesses-Prevention.aspx<br>NHS Best Start in Life, Preparing food safely: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/preparing-food-safely/<br>NHS, Your baby's first solid foods: https://www.nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/<br>NHS, Help your baby enjoy new foods: https://www.nhs.uk/baby/weaning-and-feeding/help-your-baby-enjoy-new-foods/ | Its S6 (marked "page opened, 2 December 2026"; NHS; AAP): «Meat and chicken cooked right through, no pink.» «No pink: NHS (poultry and minced products; red meat in its baby recipe). AAP names ground beef and tests with a thermometer, not by colour.»<br>Its S7 (marked "page opened, 2 December 2026"; NHS): «Hard vegetables cooked until soft. Sticks the size of an adult finger.»<br>Of the minutes: «NHS gives minutes for boiled, chopped vegetables only.» | Not opened for fish "white all through and flaking", nor for any of the minutes: the app's own. |
| P21 | NHS, Children's food: safety and hygiene: https://www.nhs.uk/baby/weaning-and-feeding/childrens-food-safety-and-hygiene/<br>NHS Best Start in Life, Storing and reheating food: https://www.nhs.uk/best-start-in-life/baby/weaning/safe-weaning/storing-and-reheating-food/ | The nearest, its K5, on food that is reheated (marked "page opened, 2 December 2026"; NHS): «If you reheat it: once only, until steaming hot. Cool before serving.» | Not opened: no page was read for serving fresh food lukewarm. That register's own recipes say to cool to lukewarm, with no page named. |
| P22 | BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>BSACI, Egg allergy patient information leaflet (March 2024): https://www.bsaci.org/wp-content/uploads/2024/03/Egg-Allergy-PIL.pdf | Of the day: «the BSACI leaflet: "Choose a day when your baby is well."» | Covered by a BSACI leaflet. That register says "the BSACI leaflet" and not which; the two BSACI papers it opened are named. It is not on the NHS pages, as this row says. |
| P23 | BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx | Its G14 (marked "our own rule"): «Mix it only with a food she has eaten before.» «No opened page gives it as a rule and none contradicts it; it follows from one new food at a time (BSACI: "don't give 2 new foods on the same day"; AAP gives it once as an example).» | The rule is the app's own, in both registers. |
| P24 | None. | Its G15 (marked "our own rule"): «A fact from her log, held with the advice because it reads as a list to work through. No opened page says to work through every allergen.» | No page: the card states facts from her log. |
| P25 | None. | Its P11 (marked "our own rule"): «What counts as tried: only the allergen picked when a meal is logged.» «Names only add care: a food's words are read wide wherever they can make the app more careful, and nowhere else» | No page: the three readings are the app's own. The "Not yet" list they read a name against is P4, P11 to P16 and P18, each with its own entry here. |
| P26 | BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf | Its P11 (marked "our own rule"): «Such a reaction may have been to any allergen: so it blocks every recipe with an allergen» «says a red rash round the mouth from tomato or citrus is not an allergy» | No page: the app's own, in both registers. A rash after tomato or orange, saved with "None", is one the app cannot place (question 13). |
| P27 | AAP (healthychildren.org), When can babies start solid foods?: https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/Starting-Solid-Foods.aspx<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>AAP (healthychildren.org), Breastfeeding and solid foods: working together: https://www.healthychildren.org/English/ages-stages/baby/breastfeeding/Pages/Working-Together-Breastfeeding-and-Solid-Foods.aspx<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf | Its P1 (marked "page opened, 2 December 2026"): «NHS gives no number.» The rest as P19. | No page for where the three days hold: the app's own. |
| P28 | None. | Nothing. | No page: the app's own line. That register's screens end with the same words. |
| P29 | None. | Nothing. | Not opened: the app's own. The helper is held to the rules of P7, P9, P10, P19, P25 and P26, each with its own entry here. |
| P30 | AAP (healthychildren.org), When can babies start solid foods?: https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/Starting-Solid-Foods.aspx<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf | AAP solids: «Introduce one "single-ingredient" new food from any food group every 3 to 5 days.» DHA: «Introducing a new food at a rate of no more than one new food every three to five days.» These pages were opened and saved on 2 December 2026 for the other register; their words are copied here letter for letter. | The 3 days are the low end of "3 to 5"; the checks, their times and everything else of the watch are the app's own. |
| P31 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>NHS, Food allergy: https://www.nhs.uk/conditions/food-allergy/<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf<br>AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>AAP (healthychildren.org), Symptom Checker: Food Allergy: https://www.healthychildren.org/English/tips-tools/Symptom-Checker/IFrame/Pages/symptomviewer.aspx?symptom=Food+Allergy<br>AAP (healthychildren.org), Causes of vomiting in infants and children: https://www.healthychildren.org/English/health-issues/conditions/abdominal/pages/Infant-Vomiting.aspx | NHS babies: «a red, itchy rash», «swollen lips or face», «feeling or being sick», «tummy pain, diarrhoea or constipation», «worsening of eczema symptoms». NHS Food allergy: «itchy skin or a raised rash ( hives )», «swelling of the lips, face and eyes ( angioedema )». BSACI: «Itchy skin rash e.g. "hives", urticaria», «Swollen lips, face or eyes», «Abdominal pain, vomiting»; delayed type: «Skin reddening or itch over body», «Worsening eczema», «Loose/frequent stools (more than 6-8 times per day)», «Recurrent abdominal pain, worsening vomiting/reflux». AAP: «watch for any allergic reactions such as diarrhea, rash or vomiting». AAP Symptom Checker: «Hives all over and swelling of the face are the most common symptoms.», «Major face swelling (not just lips)», «Vomiting and diarrhea». AAP vomiting (FPIES): «It causes episodes of severe, repeated vomiting, followed by diarrhea, starting several hours after eating the food that triggered it.» These pages were opened and saved on 2 December 2026 for the other register; their words are copied here letter for letter. | "much worse than usual" (eczema) and "much more often than usual" (stool) are ours, so a skin or a stool that comes and goes is not read as a reaction. Swollen lips are left to P32 on purpose. |
| P32 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>NHS, Anaphylaxis: https://www.nhs.uk/conditions/anaphylaxis/ | The other register's ambulance line, from these two pages: swelling of the lips or tongue, struggling to breathe, a baby limp or floppy. These pages were opened and saved on 2 December 2026 for the other register; their words are copied here letter for letter. | Our sentence puts the three in one line, above everything on the sheet. |
| P33 | NHS, Food allergies in babies and young children: https://www.nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/<br>AAP (healthychildren.org), Causes of vomiting in infants and children: https://www.healthychildren.org/English/health-issues/conditions/abdominal/pages/Infant-Vomiting.aspx<br>AAP (healthychildren.org), Symptom Checker: Food Allergy: https://www.healthychildren.org/English/tips-tools/Symptom-Checker/IFrame/Pages/symptomviewer.aspx?symptom=Food+Allergy<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf | AAP vomiting: «call your pediatrician immediately if they occur: ... Strenuous, repeated vomiting ... Signs or symptoms of dehydration»; FPIES: «Vomiting and diarrhea from FPIES can lead to dehydration, so intravenous (IV) fluids may be needed.» AAP Symptom Checker: "Go to ER Now" for hives all over, major face swelling or vomiting within 2 hours of a high-risk food. BSACI: «Mild-moderate symptoms» are «not dangerous». These pages were opened and saved on 2 December 2026 for the other register; their words are copied here letter for letter. | The stricter line (a sign in the first 2 hours, or two signs together) and the 3 days after a reaction are ours (questions 33 and 36). |
| P34 | AAP (healthychildren.org), When to introduce egg, peanut butter and other common food allergens: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/when-to-introduce-egg-peanut-butter-and-other-common-food-allergens-to-your-baby-food-allergy-prevention-tips.aspx<br>AAP (healthychildren.org), When can babies start solid foods?: https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/Starting-Solid-Foods.aspx<br>AAP (healthychildren.org), Breastfeeding and solid foods: working together: https://www.healthychildren.org/English/ages-stages/baby/breastfeeding/Pages/Working-Together-Breastfeeding-and-Solid-Foods.aspx<br>AAP (healthychildren.org), Food allergies in children: https://www.healthychildren.org/English/healthy-living/nutrition/Pages/Food-Allergies-in-Children.aspx<br>Dubai Health Authority, Infant Nutrition leaflet (2022): https://www.dha.gov.ae/uploads/102022/Infant%20Nutrition_EN20221055173.pdf<br>BSACI and BDA, Preventing food allergy in your baby (parents' booklet, May 2018): https://www.bsaci.org/wp-content/uploads/2020/02/pdf_Infant-feeding-and-allergy-prevention-PARENTS-FINAL-booklet.pdf | AAP allergens: «Give your baby one new food at a time, and wait at least a day before starting another.» AAP solids: «Introduce one "single-ingredient" new food from any food group every 3 to 5 days.» AAP breastfeeding: «Introduce only one new food at a time and wait several days before you add another new food.» AAP food allergies: «This can be tricky if the meal had lots of ingredients.» DHA: «Introduce one type of food each time, do not mix many foods in one meal.» and «to easily identify the cause of food allergy if one should occur». BSACI: «Introduce each new food one at a time (don't give 2 new foods on the same day)». These pages were opened and saved on 2 December 2026 for the other register; their words are copied here letter for letter. | NHS asks it for allergens only (P19). |

## The guide's sentences

As the screen "Food guide" shows them. The band's name is its heading.

| Sentence | Row |
|---|---|
| Around 6 months | P1 |
| One meal a day to start, a few spoons at a time. | P5 |
| Smooth or mashed food, and soft finger foods. | P3 |
| Vegetables that are not sweet come first: broccoli, cauliflower, spinach. | P2 |
| 7 to 9 months | P3 |
| Moving towards three meals a day. | P5 |
| Mashed food with soft lumps, and finger foods. | P3 |
| 10 to 12 months | P3 |
| Three meals a day. | P5 |
| Chopped food and soft chunks, and more finger foods. | P3 |
| No salt or sugar in the food or in the cooking water. | P4 |
| Breast milk or formula stays the main drink until 12 months. | P17 |
| One new one at a time, a small taste, on a day with no illness. Once one is in with no reaction, keep offering it. | P6, P7, P22 |
| With eczema or a known food allergy, ask the doctor before a new one. | P9 |
| Ask the doctor before a new allergen: a reaction or an allergy is on record. | P9 |
| A reaction is on record after a meal that may have held an allergen. Nothing with an allergen is offered: ask the doctor first. | P26 (in place of the line above) |
| NHS first foods guidance. Not yet read by a paediatrician. The doctor knows this child. | all, P28 |

On an idea's page:

| Sentence | Row |
|---|---|
| At this age: smooth or mashed. | P3 |
| At this age: mashed, with soft lumps. | P3 |
| At this age: chopped, in small soft pieces. | P3 |
| Serve lukewarm. | P21 |
| Stay with the baby for the whole meal. | P15 |
| The first time: a small taste, early in the day, and no other new food that day. | P6, P19 |
| Not offered: a reaction or an allergy is on record. Ask the doctor first. | P9 |
| The other food in it is not in the log yet. Offer that one on its own first, so that only one thing is new. | P23 |
| Not yet read by a paediatrician. | P28 (under how it is served) |
| A day within three days of another first taste of an allergen is not offered. | P27 (in "Plan it", under the days, while one says "too soon") |

The age's texture line is left out under an idea whose texture is its own (yoghurt, omelette
fingers), and "Serve lukewarm." under one that is not served warm; each idea below says which.

The closed list "Not yet":

| Sentence | Row |
|---|---|
| Honey: not before 12 months. | P13 |
| Whole or chopped nuts: not before 5 years. Smooth nut butter stirred into food is fine. | P12 |
| Salt, sugar, stock cubes and gravy. | P4 |
| Cows' milk as a drink: not before 12 months. In cooking or mixed with food it is fine. | P14 |
| Runny eggs: cook until the white and the yolk are firm. | P11 |
| Grapes, cherry tomatoes and other small round foods: cut lengthways into quarters. | P15 |
| Hard raw foods like carrot or apple: cook until soft. | P15 |
| Shark, swordfish and marlin. | P16 |
| Mould-ripened and unpasteurised cheese. | P18 |
| Rice drinks. | P18 |

The Allergens card, from her own log. Each line is followed by the allergens' names, in the
Meal entry's words ("A reaction on record: egg."). They are facts, not advice:

| Line | Row |
|---|---|
| A reaction on record: | P24 |
| Logged, no reaction on record: | P24, P10 |
| Logged, too soon to say: | P24, P10 |
| Not logged yet: | P24 |

## The new-food watch's sentences

As the watch's sheet and the plan show them (`watchLines()` in `lib/food/guide.ts`). State words
("Zucchini · watching", "Nothing seen", "Mark as watched") are not health text and are not
listed. "Not yet read by a paediatrician." ends the sheet too (P28, above).

| Sentence | Row |
|---|---|
| Lips or tongue suddenly swollen, struggling to breathe, limp or floppy: call an ambulance. | P32 |
| In the first 2 hours | P31 |
| Later, and over the next days | P31 |
| Hives or a red, itchy rash. | P31 |
| Swollen face or eyes. | P31 |
| Being sick. | P31 |
| Being sick again and again, or reflux worse. | P31 |
| Loose stool, much more often than usual. | P31 |
| Eczema much worse than usual, or new red, itchy skin. | P31 |
| Another sign | P31 |
| Two foods at once: if there is a reaction, you will not know which. | P34 |
| Stop that food and ask the doctor. | P33 |
| Being sick again and again: call the doctor now. | P33 |
| Soon after the food, or two signs together: call the doctor now, or an ambulance for any sign at the top. | P33 |
| It is not an allergy test. | P30 |
| Reaction logged: ask the doctor. | P33 |
| One new food at a time. | P34 |

## The ideas

Each as its page shows it (`lib/food/recipes.ts`): what is needed, how it is made, and the
lines it adds to "To buy this week". An idea holds one allergen at most. Every idea also leans
on P4 (no salt, no sugar, plain water) and P20 (the cooking). The list to buy leaves out what a
kitchen holds: water, a few drops of oil, the baby's usual milk.

### Broccoli mash

`broccoli-mash` · from 6 months · no allergen · leans on P2, P3, P4

You need:

- 3 or 4 broccoli florets

How:

1. Steam or boil in plain water until very soft, 8 to 10 minutes.
2. Mash or blend until smooth, with a little breast milk, formula or cooking water.

To buy:

- Broccoli

### Cauliflower mash

`cauliflower-mash` · from 6 months · no allergen · leans on P2, P3, P4

You need:

- 3 or 4 cauliflower florets

How:

1. Steam or boil in plain water until very soft, 8 to 10 minutes.
2. Mash or blend until smooth, with a little breast milk, formula or cooking water.

To buy:

- Cauliflower

### Spinach and potato mash

`spinach-potato-mash` · from 6 months · no allergen · leans on P2, P3, P4

You need:

- 1 small potato
- A handful of spinach leaves, washed

How:

1. Peel and dice the potato. Boil in plain water until soft, about 12 minutes.
2. Add the spinach for the last 2 minutes, then drain.
3. Mash or blend until smooth, with a little breast milk, formula or cooking water.

To buy:

- Potato
- Spinach

### Courgette mash

`courgette-mash` · from 6 months · no allergen · leans on P2, P3, P4

You need:

- Half a courgette

How:

1. Peel and slice. Steam or boil in plain water until very soft, about 8 minutes.
2. Mash or blend until smooth.

To buy:

- Courgette

### Carrot mash

`carrot-mash` · from 6 months · no allergen · leans on P3, P4, P15

You need:

- 1 carrot

How:

1. Peel and slice. Steam or boil in plain water until very soft, 12 to 15 minutes.
2. Mash or blend until smooth, with a little breast milk, formula or cooking water.

To buy:

- Carrot

### Sweet potato mash

`sweet-potato-mash` · from 6 months · no allergen · leans on P3, P4

You need:

- Half a small sweet potato

How:

1. Peel and dice. Steam or boil in plain water until very soft, about 12 minutes.
2. Mash or blend until smooth, with a little breast milk, formula or cooking water.

To buy:

- Sweet potato

### Pumpkin mash

`pumpkin-mash` · from 6 months · no allergen · leans on P3, P4

You need:

- A slice of pumpkin or butternut squash

How:

1. Peel, take out the seeds and dice. Steam or boil in plain water until very soft, about 12 minutes.
2. Mash or blend until smooth.

To buy:

- Pumpkin or butternut squash

### Avocado mash

`avocado-mash` · from 6 months · no allergen · leans on P3, P4 · not served warm

You need:

- Half a ripe avocado

How:

1. Scoop out the flesh.
2. Mash with a fork until smooth. Serve at once.

To buy:

- Avocado

### Banana mash

`banana-mash` · from 6 months · no allergen · leans on P3, P4 · not served warm

You need:

- Half a ripe banana

How:

1. Peel.
2. Mash with a fork until smooth. Serve at once.

To buy:

- Banana

### Pear mash

`pear-mash` · from 6 months · no allergen · leans on P3, P4, P15

You need:

- 1 ripe pear

How:

1. Peel, core and dice. Simmer in a little plain water until soft, about 8 minutes.
2. Mash or blend until smooth.

To buy:

- Pear

### Stewed apple

`stewed-apple` · from 6 months · no allergen · leans on P3, P4, P15

You need:

- 1 apple

How:

1. Peel, core and dice. Simmer in a little plain water until soft, about 10 minutes.
2. Mash or blend until smooth. No sugar.

To buy:

- Apple

### Potato mash

`potato-mash` · from 6 months · no allergen · leans on P3, P4

You need:

- 1 small potato

How:

1. Peel and dice. Boil in plain water until soft, about 12 minutes.
2. Mash until smooth, with a little breast milk, formula or cooking water.

To buy:

- Potato

### Red lentil mash

`red-lentil-mash` · from 6 months · no allergen · leans on P3, P4

You need:

- 2 tablespoons of red lentils

How:

1. Rinse the lentils. Simmer in plain water until very soft, about 20 minutes.
2. Drain and mash until smooth.

To buy:

- Red lentils

### Chicken and carrot mash

`chicken-carrot-mash` · from 6 months · no allergen · leans on P3, P4, P20

You need:

- A small piece of chicken breast, skin off
- 1 small carrot

How:

1. Dice the chicken; peel and slice the carrot.
2. Simmer both in plain water for about 15 minutes, until the carrot is very soft and the chicken is cooked through, with no pink.
3. Blend until smooth, with a little of the cooking water.

To buy:

- Chicken breast
- Carrot

### Hard-boiled egg, mashed

`egg-hard-boiled` · from 6 months · allergen: Egg · leans on P4, P6, P8, P11

You need:

- 1 egg

How:

1. Boil for 10 minutes, until the white and the yolk are firm.
2. Peel and mash with a fork, with a little breast milk or formula.

To buy:

- Egg

### Banana with peanut butter

`banana-peanut-butter` · from 6 months · allergen: Peanut · leans on P4, P6, P8, P12 · not served warm

You need:

- Half a ripe banana
- Half a teaspoon of smooth peanut butter, with no salt or sugar added

How:

1. Mash the banana until smooth.
2. Stir the peanut butter in until no lump is left.
3. Never a spoon of peanut butter alone, and never whole or chopped nuts.

To buy:

- Banana
- Smooth peanut butter with no salt or sugar

### Plain yoghurt

`plain-yoghurt` · from 6 months · allergen: Milk · leans on P4, P6, P14 · not served warm, its texture is its own

You need:

- Plain full-fat yoghurt, pasteurised, with no sugar or sweetener

How:

1. Serve a few spoons as it is.
2. Or stir it into a fruit already logged with no reaction.

To buy:

- Plain full-fat yoghurt, pasteurised, with no sugar

### Soft pasta, mashed

`soft-pasta` · from 6 months · allergen: Wheat · leans on P3, P4, P6

You need:

- A small handful of plain dried pasta, made without egg

How:

1. Boil in plain water until very soft, a few minutes longer than the packet says.
2. Drain and mash with a fork, with a little of the cooking water.

To buy:

- Small plain dried pasta, made without egg

### White fish and potato mash

`white-fish-potato-mash` · from 6 months · allergen: Fish · leans on P3, P4, P6, P16, P20

You need:

- A small piece of white fish fillet, skin off
- 1 small potato

How:

1. Peel and dice the potato. Boil in plain water until soft, about 12 minutes.
2. Steam the fish, or poach it in plain water, for about 8 minutes, until it is white all through and flakes.
3. Flake the fish between the fingers and take out every bone.
4. Mash both until smooth, with a little breast milk, formula or cooking water.

To buy:

- White fish fillet
- Potato

### Sweet potato with tahini

`sweet-potato-tahini` · from 6 months · allergen: Sesame · leans on P3, P4, P6

You need:

- Half a small sweet potato
- Half a teaspoon of tahini

How:

1. Peel and dice the sweet potato. Steam or boil in plain water until very soft, about 12 minutes.
2. Mash until smooth, then stir the tahini in until no lump is left.

To buy:

- Sweet potato
- Tahini

### Lentils with carrot and potato

`lentils-carrot-potato` · from 7 months · no allergen · leans on P3, P4

You need:

- 2 tablespoons of red lentils
- 1 small carrot
- 1 small potato

How:

1. Rinse the lentils; peel and dice the carrot and the potato.
2. Simmer together in plain water until everything is very soft, about 20 minutes.
3. Drain and mash with a fork, leaving soft lumps.

To buy:

- Red lentils
- Carrot
- Potato

### Omelette fingers

`omelette-fingers` · from 7 months · allergen: Egg · leans on P3, P4, P6, P11 · not served warm, its texture is its own

You need:

- 1 egg
- A few drops of oil

How:

1. Beat the egg. Cook in a pan with a few drops of oil until set all the way through, with no runny part.
2. Let it cool, then cut into strips the length of a finger.

To buy:

- Egg

### Chicken with soft vegetables, chopped

`chicken-vegetables-chopped` · from 10 months · no allergen · leans on P3, P4, P20

You need:

- A small piece of chicken breast, skin off
- 1 small carrot
- Half a courgette

How:

1. Dice the chicken; peel and dice the carrot and the courgette.
2. Simmer together in plain water for about 15 minutes, until the vegetables are soft and the chicken is cooked through, with no pink.
3. Drain and chop finely, leaving small soft pieces.

To buy:

- Chicken breast
- Carrot
- Courgette
