// Who sees which photos, and who may save them (migration 7140). The database enforces the
// seeing; this file only says it in words and decides whether the app offers "Save".
// The defaults by role match private.photo_scope(): a parent sees and saves everything; a
// relative too; the helper and the babysitter see the days they logged and are not offered Save.
// The nanny is a family carer (migration 7230), so the role's default is the wide one: a nanny is
// narrowed on their own row when added ("Nanny or relative?", migration 7250).

export type PhotoView = "all" | "own_days";

interface RulesOf {
  role_id: string;
  photo_view?: PhotoView | null;
  photo_save?: boolean | null;
}

const NARROW_ROLES = new Set(["home_carer", "sitter"]);

export function defaultPhotoView(role: string): PhotoView {
  return NARROW_ROLES.has(role) ? "own_days" : "all";
}

export function defaultPhotoSave(role: string): boolean {
  return !NARROW_ROLES.has(role);
}

/** The rules in force for a person: their own where a parent set them, else the role's. */
export function photoRules(m: RulesOf): { view: PhotoView; save: boolean } {
  if (m.role_id === "admin") return { view: "all", save: true };
  return {
    view: m.photo_view ?? defaultPhotoView(m.role_id),
    save: m.photo_save ?? defaultPhotoSave(m.role_id),
  };
}

/** What the member page's row says before it is opened: "Every photo · can save". */
export function photoRulesLine(m: RulesOf): string {
  const r = photoRules(m);
  return `${r.view === "all" ? "Every photo" : "The days they logged"} · ${r.save ? "can save" : "no saving"}`;
}
