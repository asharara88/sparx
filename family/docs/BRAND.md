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
- Minimum size: the tile 20 px (the favicon is drawn with a larger bear so the face stays
  open at 32 px), the name 14 px high. Clear space around either: the width of the bear's ear.
- Do not redraw the bear, swap it for an emoji or a stock teddy, recolour it, give it a
  mouth, or put it on a busy photo. Do not set the name in a font.

The Arabic name is set in Baloo Bhaijaan 2 in the same colour; it has not been drawn to match
the Latin letters.

## Colour

Each colour has one job. Light theme tokens (`app/globals.css`, the source of truth); the
dark and night themes carry the same names.

| Role | Token | Value | Use |
|---|---|---|---|
| Blush | `--bg` | `#FFF4F6` | The page. Warm, never grey. |
| Plum | `--fg` | `#4B203F` | Text and titles. |
| Rose | `--accent` | `#C2476A` | Primary buttons, the active tab, links. Rose does the work. |
| Rose soft | `--accent-soft` | `#FBE1E8` | Tinted chips and notices. |
| Apricot | `--apricot` | `#F29B78` | Decoration only. Never a button, never body text. |
| Cocoa and ivory | `--brand`, `--mark-bg`, `--mark-fg` | `#6C381B`, `#F9EEE0` | The logo only. The app's screens keep the colours above. |
| Amber | `--warn` | `#9A5B00` | Needs a look. |
| Brick | `--danger` | `#B8322F` | Stop, delete, call. |
| Feature tints | `--feed`, `--sleep`, `--diaper`, `--meds`, `--milk`, `--pump`, `--house`, `--cal`, `--notes`, `--guide` | pastel, each with its own dark `-fg` | One per feature, so a card says what it is before it is read. How to use them: `DESIGN.md`. |

Dark theme: deep plum ground (`#2A1526`), ivory text, a lighter rose accent. The night
theme (3 am, and the hours the family sets) goes darker still, with apricot as the accent.

## Type

- **Display, Latin:** Fredoka (self-hosted, `public/fonts/`), weights 300 to 700, for page
  titles. The name is drawn, not typed (see Logo).
- **Display, Arabic:** Baloo Bhaijaan 2 (self-hosted, Arabic subset), the rounded Arabic
  companion to Fredoka, for the Arabic name and Arabic titles.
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

Sign-in screen (icon, name, line). The landing page at `/welcome` (icon, name, the bear large and faint behind the hero, the line, and the second line in its footer; the page is in the logo's colours, see DESIGN.md, "The landing page"). Home: the icon beside the date, small; the
screen belongs to the child. Me page: the icon and the name in both scripts. Installed app:
icon, name, splash colours, push notification title. Everywhere else the brand is the
colour and the type, not a logo.
