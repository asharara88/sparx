# elnunu (النونو): the brand

elnunu is the family's app for the little one's day. "Nunu" is what the family calls a
baby; "el" is "the". It is private, used one-handed, often at night, by parents,
grandmothers and the helper in three languages. The brand has one job: feel like a calm,
capable pair of hands, never like a dashboard and never like a toy.

## Name

**elnunu** in Latin letters, all lowercase, one word in one colour; **النونو** in Arabic. In
prose: "elnunu" (never "Elnunu App", never an exclamation mark after it). The Latin name is
the primary one; the Arabic appears where the family reads Arabic (the Me page footer, Arabic
simple mode).

**Line:** *Care, together.* Under the name on the sign-in screen.
**Second line:** *A shared view of your baby's day.* For descriptions and the store
listing. Neither is repeated inside the app.

## Logo

Chosen by Mido on 8 December 2026 (it replaced the plum cradle mark and the small "el", big
"nunu" name). A sitting teddy bear, head tilted, round ears, small eyes and nose, arms curved
round an open tummy, rounded feet; the name under it in rounded lowercase letters. The
character is understated luxury, warmth and reassurance: nothing loud, nothing cartoonish.

- **The drawing is `lib/brand/art.json`**: the bear and the name as two vector paths, traced
  from the logo file Mido supplied (794 of 1.57 million pixels differ from it). The letters
  are artwork, not a font: there is no font to install and none to substitute. Change the
  logo there and nowhere else, then run `npm run icons`.
- **Three pieces, used apart:** the bear alone (`Bear`), the app icon (`Mark`: the ivory bear
  on a cocoa tile, a squircle of radius 25%), and the name (`Name`, `NameArabic`,
  `Wordmark`), all in `components/Brand.tsx`. The full lockup, bear above the name, is for
  the share image and print; in a header the tile sits beside the name.
- **Colours:** cocoa `#6C381B` and ivory `#F9EEE0`, and only those. On the dark and night
  themes the tile and the name flip by themselves (ivory tile, cocoa bear, ivory name;
  `--brand`, `--mark-bg`, `--mark-fg` in `app/globals.css`).
- **Files, all written by `npm run icons`** (`scripts/make-icons.mjs`): `public/brand/mark.svg`
  and PNGs, `public/brand/mark-mono.svg` (the bear in one colour), the app icons and the
  one-colour push badge in `public/icons/`, the favicon, the iPhone launch screens in
  `public/splash/`, and the share image `public/welcome/og.png`.
- Minimum size: the bear alone 24 px high (the tab bar), the tile 20 px (the favicon is drawn with a larger bear so the face stays
  open at 32 px), the name 14 px high. Clear space around either: the width of the bear's ear.
- Do not redraw the bear, swap it for an emoji or a stock teddy, recolour it, give it a
  mouth, or put it on a busy photo. Do not set the name in a font.

The Arabic name is drawn too (`wordAr` in `lib/brand/art.json`, 8 December): one line down the
middle of each stroke, stroked as thick as the Latin letters with round ends, the alef and lam as
tall as the Latin "l", the two waws sitting on the same line with their tails below it. It is not
traced from Mido's file (that holds the Latin name only) and not typed in a font: it was drawn
to match, and Mido has not yet approved it. To go back to the typed name, put the text النونو
back in `NameArabic` with `font-family: var(--font-display-ar)`.

## Colour

Each colour has one job. Light theme tokens (`app/globals.css`, the source of truth); the
dark and night themes carry the same names.

| Role | Token | Value | Use |
|---|---|---|---|
| Ivory | `--bg` | `#F9EEE0` | The page. Warm, never grey. |
| Dark cocoa | `--fg` | `#2F170A` | Text and titles. |
| Cocoa | `--accent` | `#6C381B` | Primary buttons, the active tab, links. The logo's brown does the work. |
| Cocoa soft | `--accent-soft` | `#F1DCC6` | Tinted chips and notices. |
| Caramel | `--apricot` | `#C98A4E` | Decoration only. Never a button, never body text. |
| Amber | `--warn` | `#9A5B00` | Needs a look. |
| Brick | `--danger` | `#B8322F` | Stop, delete, call. |
| Feature tints | `--feed`, `--sleep`, `--diaper`, `--meds`, `--milk`, `--pump`, `--house`, `--cal`, `--notes`, `--guide` | warm pastel, each with its own dark `-fg` | One per feature, so a card says what it is before it is read. How to use them: `DESIGN.md`. |

Dark theme: dark cocoa ground (`#1C0E06`), ivory text, caramel as the accent. The night
theme (3 am, and the hours the family sets) goes darker still. The app moved from blush, plum
and rose to these colours on 8 December 2026, with the logo. The feature tints followed on 9
December: the cool ones (lilac sleep, sky diaper, mint milk, periwinkle calendar, lavender guide)
and the pink feed were warmed and quietened (dusk mauve, sea-glass, sage, dusty blue, mauve,
terracotta rose) so the biggest cards on a screen sit with cocoa and ivory. Still one per feature.

## Type

- **Display, Latin:** Fredoka (self-hosted, `public/fonts/`), weights 300 to 700, for page
  titles. The name is drawn, not typed (see Logo).
- **Display, Arabic:** Baloo Bhaijaan 2 (self-hosted, Arabic subset), the rounded Arabic
  companion to Fredoka, for Arabic titles. The Arabic name is drawn, not typed (see Logo).
- **Body:** the phone's system font (SF Pro, SF Arabic, Roboto). It is what the grandmothers
  can read at 19 px with large text on, and it costs nothing to load.
- Titles sit at 1.45 rem (2 rem on top-level screens). Labels in small caps spacing. Numbers
  that line up use tabular figures.

## Voice

Plain, warm, short. Second person. Say what happened and what to do next; never diagnose.
"Next nap around 11:40." "Nothing fed since 10:20. Missed one?" "Woke up, saved."
No exclamation marks, no baby-talk, no emoji in sentences. The helper speaks the same way,
in English, Arabic or Russian.
The one exception is a badge won (Mido, 9 November): its title may end with one ("Gold!"),
because that moment is meant to feel like a win. Only the title, only there.

## Where it shows

Sign-in screen (icon, name, line). The landing page at `/welcome` (icon, name, the bear large and faint behind the hero, the line, and the second line in its footer; the page is in the logo's colours, see DESIGN.md, "The landing page"). The bottom bar: the first tab's icon is the bear alone, in the tab's colour, the size of the
line icons (9 December; the house icon left for it, so no screen grew; `.tab-bear` in
`app/globals.css` draws it from `public/brand/mark-mono.svg`). Home itself carries no logo: the
screen belongs to the child. Me page: the icon and the name in both scripts. Installed app:
icon, name, splash colours, push notification title. Everywhere else the brand is the
colour and the type, not a logo.
