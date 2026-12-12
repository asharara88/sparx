/**
 * The words a parent agrees to before the home's first photo on the log.
 *
 * Approved by Mido on 12 December 2026 (written 9 December, revised 12 December). Nobody sees
 * this while the switch is off: it shows only when PHOTO_CONSENT=1 is set on the server
 * (docs/HANDOVER.md, "Photos"); switching it on is Mido's step in Vercel. Nobody had agreed to
 * version 1 before the revision, so it kept the number.
 * A parent relies on every line, so each one says only what the code does today:
 *   - "redrawn on the phone": lib/photos.ts `downscale`, checked by lib/jpeg.ts.
 *   - "only signed-in members of your home": the photos bucket is private and its policies
 *     check the home on every read (migrations 4100, 3900).
 *   - who sees which photos and who may save: lib/photo-rules.ts and private.photo_scope()
 *     (migration 7140). Only the babysitter role starts narrowed by name here: a family carer
 *     may be a nanny or a grandparent, so her default is not promised in this text.
 *   - "in Mumbai, India": the live project's region is ap-south-1 (Supabase, 12 December).
 *   - "the helper does not look at them": nothing under lib/assistant reads the bucket. The
 *     vaccine card's photo is sent to the model once and never stored (lib/vaccines/card-read.ts).
 *   - "erased from our storage": migration 7100 and lib/server/photo-removals.ts.
 * Not said, because it is not checked: how long the storage provider's own backups keep an
 * erased file. A lawyer's read of the whole text is still open.
 *
 * Change a line that changes what is agreed → raise CONSENT_VERSION: homes are asked again.
 * Pure: no imports.
 */

export const CONSENT_VERSION = 1;

export const CONSENT_TITLE = "Before the first photo";

export interface ConsentSection {
  heading: string;
  lines: string[];
}

export const CONSENT_SECTIONS: ConsentSection[] = [
  {
    heading: "What is kept",
    lines: [
      "The photos you and your carers add to the log, in your home's private space in elnunu.",
      "Each photo is redrawn on the phone before it is sent. The file we keep holds the picture only: not where it was taken, and not which phone took it.",
      "With each photo we keep which entry it is on, who added it and when.",
      "The photos are stored with our storage provider, Supabase, in Mumbai, India.",
    ],
  },
  {
    heading: "Who can see it",
    lines: [
      "Only signed-in members of your home. There is no public link to a photo.",
      "A parent decides, person by person, whether someone sees every photo or only the days they logged, and whether the app lets them save photos to their phone. A babysitter starts with only the days they logged and no saving.",
      "Someone you take out of the home can no longer open any photo. A photo they already saved or screenshotted stays on their phone.",
      "Photos are shown to your family and used for nothing else: no adverts, no statistics, and the helper does not look at them.",
      "One exception you choose yourself: a photo of the vaccine card is read once by the AI service that reads it, and is not kept.",
    ],
  },
  {
    heading: "Changing your mind",
    lines: [
      "A parent can download every photo, or delete every photo, at any time: Members, then Photos.",
      "Withdrawing this agreement deletes every photo on the log and erases the files from our storage. It cannot be undone.",
    ],
  },
];

export const CONSENT_ACCEPT = "I agree, for our home";

/** Has the home agreed to the wording in use now? */
export function consentCurrent(consent: { version?: number } | null | undefined): boolean {
  return !!consent && typeof consent.version === "number" && consent.version >= CONSENT_VERSION;
}

/** The server's switch: only "1" turns the consent screen on. */
export function consentOn(value: string | undefined): boolean {
  return value === "1";
}
