#!/usr/bin/env bash
# One side-by-side walk:  run.sh <label> <old family dir> <new family dir> [who ...]
# Builds both databases at the same moment (each from its own checkout's migrations), serves the
# old build on :3100 and the new on :3200 (built once; FORCE=1 rebuilds), walks, judges.
# WALK_DB_OLD, WALK_DB_NEW (tod_before, tod_after), WALK_PORT_OLD and WALK_PORT_NEW (3100, 3200)
# change the names and the ports, so two walks can run side by side (give each its own WALK_OUT).
# LANA_DAYS and DAYS are passed on to db.sh. Results: $WALK_OUT/runs/<label>/, the report on stdout.
# SEED_FROM=new is for a change to the seeds that the old side's migrations cannot load (a seed
# that calls a new function): one database is built from the new side's migrations and seeds,
# copied, and the old build is served on the copy. Both builds then read the same homes, so what
# differs is the code alone. The old build must be able to live with the new migrations.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${WALK_OUT:-/tmp/elnunu-walk}"; mkdir -p "$OUT"
LABEL="${1:?label}"; OLD="${2:?old family dir}"; NEW="${3:?new family dir}"; shift 3
DB_OLD="${WALK_DB_OLD:-tod_before}"; DB_NEW="${WALK_DB_NEW:-tod_after}"
export WALK_PORT_OLD="${WALK_PORT_OLD:-3100}" WALK_PORT_NEW="${WALK_PORT_NEW:-3200}"
if [ "${SEED_FROM:-}" = "new" ]; then
  "$HERE/db.sh" "$NEW" "$DB_NEW" "$DB_OLD" > "$OUT/db-after.log" 2>&1 || { tail -3 "$OUT/db-after.log"; echo "the database did not build from the new side"; exit 1; }
  tail -1 "$OUT/db-after.log"
elif [ -n "${SEED_FROM:-}" ]; then
  echo "SEED_FROM is \"new\" or not set (each side then builds its own database)"; exit 1
else
  "$HERE/db.sh" "$OLD" "$DB_OLD" > "$OUT/db-before.log" 2>&1 & a=$!
  "$HERE/db.sh" "$NEW" "$DB_NEW" > "$OUT/db-after.log" 2>&1 & b=$!
  # A bare "wait" answers 0 whatever the two did: a side with no toddler homes would read as a pass.
  wait "$a" || { tail -3 "$OUT/db-before.log"; echo "the old side's database did not build"; exit 1; }
  wait "$b" || { tail -3 "$OUT/db-after.log"; echo "the new side's database did not build"; exit 1; }
  tail -1 "$OUT/db-before.log"; tail -1 "$OUT/db-after.log"
fi
"$HERE/serve.sh" "$OLD" "$WALK_PORT_OLD" "$DB_OLD"
"$HERE/serve.sh" "$NEW" "$WALK_PORT_NEW" "$DB_NEW"
node "$HERE/walk.cjs" "$LABEL" "$@" > "$OUT/walk-$LABEL.log" 2>&1
python3 "$HERE/judge.py" "$LABEL"
