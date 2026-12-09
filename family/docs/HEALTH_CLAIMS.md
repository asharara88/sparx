# Health claims: the register

Every sentence elnunu shows about what a baby should eat, and every rule it follows when it
proposes a meal, with where it comes from. It exists for one reader: the paediatrician who
reads this text before a family sees it (`AGES.md`: "New health text: none until a
paediatrician has read it").

**Status, 9 December 2026: Mido says the review is done** and that the switch can go on. Who
read it, on which day, and whether any line was to change are not written here yet: the last
column of the table still reads as it did on 4 December, and wants the reader's name against
each row. The food guide and
the meal ideas are built and switched off. They are shown only when `MEAL_IDEAS` is set on the
server (Vercel, Environment Variables): `parents` shows them to a home's parents, `all` to
everyone who sees the plan; unset, or any other word, shows them to nobody. Mido chose
"parents first" on 1 December. They end at 12 months: a toddler's food needs its own reading.

How the rows were checked: against what a web search returned from the NHS pages named below,
on 4 December 2026. The pages themselves could not be opened from the session that built
this, so **no line here is a quotation**. The reader checks each against the page.

The unit tests hold the code to this file: a sentence of the guide or a line of an idea that
is not here, word for word, fails `npm test` (`lib/food/guide.test.ts`,
`lib/food/recipes.test.ts`). Change the words in one place and the other must follow.

## The sources

| Short name | Page |
|---|---|
| NHS first foods | "Your baby's first solid foods", nhs.uk/baby/weaning-and-feeding/babys-first-solid-foods/ |
| NHS 6 months | Best Start in Life, "From around 6 months", nhs.uk/best-start-in-life/baby/weaning/what-to-feed-your-baby/from-around-6-months/ |
| NHS 7 to 9 | Start for Life, "7 to 9 months", nhs.uk/start-for-life/baby/weaning/what-to-feed-your-baby/7-to-9-months/ |
| NHS 10 to 12 | Start for Life, "10 to 12 months", nhs.uk/start-for-life/baby/weaning/what-to-feed-your-baby/10-to-12-months/ |
| NHS allergies | "Food allergies in babies and young children", nhs.uk/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/ |
| NHS avoid | "Foods to avoid giving babies and young children", nhs.uk/baby/weaning-and-feeding/foods-to-avoid-giving-babies-and-young-children/ |
| NHS choking | Best Start in Life, "Safe weaning", nhs.uk/best-start-in-life/baby/weaning/safe-weaning/ (the cut for round foods was found on NHS local-service pages, not on this one) |
| Ours | No source gives it. The app's own choice, said so in its row. |

## The rows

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
| P9 | While a reaction is on record in her log (after any food, for good), or the child's card names an allergy, no idea with an allergen that is not already in her log is offered, and the guide says to ask the doctor. NHS says to talk to a GP or health visitor first for a baby with eczema or a diagnosed food allergy; holding on any logged reaction is ours, and stricter. A card whose Allergies line says there is none ("None", "None known", "N/A") names no allergy; any other words do. A food she has logged is not proposed again when a reaction is on record after it, after a meal with its allergen, or after a food with a like name ("Eggs" for "Scrambled egg", "Yoghurt" after a reaction to a meal logged with milk): ours. A reaction on record points at an allergen in three ways: the meal it followed was logged with it; the same food was logged with it on another day ("French toast" with egg last week, and today left at "None", where the Meal entry starts); or the food's own name tells it, by the allergen's own name or a word the ideas know it by (egg, omelette, peanut, yoghurt, pasta, fish, tahini, sesame, milk, wheat), give or take its ending, and not when the name says it is left out ("egg-free", "without egg"). A rash after "Omelette fingers" logged with "None" points at egg: every egg idea is held, egg is no longer kept in by "Fill the week", and Log it opens the sheet instead of saving an egg meal in one tap. It reads too much rather than too little ("Coconut yoghurt" points at milk), and it knows only those words: a reaction after "Cheese" logged with no allergen points at none. Names are read however they were typed: "Sweet-potato", "Crêpe" and "Crepe", "Zucchini" for courgette. Ours. | NHS allergies; ours | No |
| P10 | A meal counts as eaten with no reaction only the day after, and once it is 12 hours old. No source gives a number of hours. | Ours | No |
| P11 | Eggs are cooked until the white and the yolk are firm. NHS allows runny eggs with the British Lion stamp; that stamp does not exist here, so the app says firm, always. | NHS avoid | No |
| P12 | Peanut is given as smooth peanut butter stirred into food, never alone, never whole or chopped. Whole nuts not before 5 years. | NHS avoid, NHS allergies | No |
| P13 | Honey not before 12 months. | NHS avoid | No |
| P14 | Cows' milk in food from around 6 months (plain full-fat pasteurised yoghurt with no sugar; milk in cooking), not as a drink before 12 months. | NHS allergies, NHS avoid | No |
| P15 | Small round foods are cut lengthways into quarters, hard raw foods are cooked until soft, and someone stays with the baby for the whole meal. | NHS choking | No |
| P16 | Fish: every bone out; no shark, swordfish or marlin. | NHS avoid | No |
| P17 | Breast milk or formula stays the main drink until 12 months. | NHS 10 to 12 | No |
| P18 | On the "Not yet" list without an idea of their own: mould-ripened and unpasteurised cheese, and rice drinks. | NHS avoid | No |
| P19 | The rules of "Fill the week" that no source gives: one new food a day at most, and not on two days running (a new food a parent planned for the day after counts, and a row stays empty before the rule is broken); a new allergen only as the day's first meal, at least 3 days from any other new one, and only once three foods are in her log; an allergen counts as "in" once a meal with it is clean (P10), and until then it is not planned again; nothing logged today is proposed again for today. "New" is a food not logged under this name, or a meal whose allergen is not in her log; a food or an allergen first logged today or yesterday is that day's new thing. A food she logged is proposed again only when every allergen it carries is in: all it was ever logged with, and the allergen of the idea it is named after ("Plain yoghurt" logged with soy carries both, so it is not proposed as either). An idea whose name is near a reaction on record is not proposed. (The CDC says to wait 3 to 5 days between new foods; the NHS gives no number.) | Ours | No |
| P20 | Cooking times and the tests for "done" in the ideas: vegetables until very soft, chicken cooked through with no pink, fish white all through and flaking. Ordinary kitchen practice; no page was read for the minutes. | Ours | No |
| P21 | Cooked food is served lukewarm, not hot. Ordinary practice; no page was read for it. An idea that is not cooked, or is left to cool, does not say it. | Ours | No |
| P22 | A new allergen goes in on a day with no illness. Common advice from allergy clinics; it was not found on the NHS pages named here. | Ours | No |
| P23 | A first taste of an allergen comes with a food already in her log: an idea that would bring an allergen and another food that are both new (banana with peanut butter before banana) is not proposed, not offered and not planned from its page. It follows from "one at a time" (P6); the rule itself is ours. | NHS allergies; ours | No |
| P24 | The guide's Allergens card says of each allergen what her log holds, as a fact: a reaction on record (only when the meal it followed was logged with that allergen); logged with no reaction on record (only once a meal with it is clean, P10); logged too lately to say; not logged yet. An allergen that a reaction only points at (P9: by the food's name, or by the same food on another day) is in no line: the card does not say it has a reaction, and does not say it has none. | Ours | No |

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
| From NHS guidance on first foods. It is general, and the doctor knows this child. | all |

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
