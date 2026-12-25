#!/usr/bin/env bash
#
# Back up UEP: the database, which since UEP-20 also holds every uploaded
# letter, attachment and CPM workbook.
#
#     ./scripts/backup.sh            the nightly backup
#     ./scripts/backup.sh --between  a copy between two nights, kept 2 days
#     ./scripts/backup.sh --test     the nightly backup, and prove it restores
#
# What a run does, in order:
#   1. dumps the database into backups/daily/ (14 days kept; Sundays also into
#      backups/weekly/, 3 months kept), without the uploaded files;
#   2. copies each uploaded file it has not copied before into backups/files/;
#   3. on Sundays, or with --test, checks every copied file, restores the dump
#      into a throwaway PostgreSQL and compares it with the live database;
#   4. encrypts what is new and puts it on another machine (BACKUP_COPY_TO);
#   5. tells UEP, so Admin > Today shows the real state and people are emailed
#      when a night was missed.
#
# Run it automatically -- `crontab -e` on the server, then these two lines:
#     30 2 * * *      cd /path/to/USO-Platform && ./scripts/backup.sh >> backups/backup.log 2>&1
#     0 8-20/4 * * *  cd /path/to/USO-Platform && ./scripts/backup.sh --between >> backups/backup.log 2>&1
#
# Settings are in backup.env beside docker-compose.yml: copy
# scripts/backup.env.example. How to restore is in BACKUP-RUNBOOK.md.
#
# `set -euo pipefail` makes the script stop at the first problem instead of
# carrying on and reporting success. A backup script that lies is worse than no
# backup script.
set -Eeuo pipefail
umask 077   # the files hold everything UEP knows: only this user reads them

cd "$(dirname "$0")/.."
. scripts/backup-lib.sh

MODE="${1:-nightly}"
case "$MODE" in
    nightly|--between|--test) ;;
    *) echo "Usage: ./scripts/backup.sh [--between | --test]" >&2; exit 2 ;;
esac

BETWEEN_DIR="backups/between"
DAILY_DIR="backups/daily"
WEEKLY_DIR="backups/weekly"
BETWEEN_KEEP_DAYS=2
DAILY_KEEP_DAYS=14
WEEKLY_KEEP_DAYS=93          # about three months
TIMESTAMP="$(date +%Y-%m-%d_%H%M)"
IS_SUNDAY=""
[ "$(date +%u)" -eq 7 ] && IS_SUNDAY=yes
TEST=""
if [ "$MODE" = "--test" ] || { [ "$MODE" = "nightly" ] && [ -n "$IS_SUNDAY" ]; }; then TEST=yes; fi

if [ "$MODE" = "--between" ]; then
    TARGET="${BETWEEN_DIR}/uep-${TIMESTAMP}.dump"
else
    TARGET="${DAILY_DIR}/uep-${TIMESTAMP}.dump"
fi
mkdir -p "$BETWEEN_DIR" "$DAILY_DIR" "$WEEKLY_DIR"

# One at a time: a slow night must not meet the next run.
exec 9> backups/.lock
if ! flock -n 9; then
    say "Another backup is still running. This one stops here."
    exit 1
fi

trap 'say "BACKUP FAILED at line $LINENO. UEP emails the admins when no good backup arrives." >&2' ERR

need_database
say "Starting backup of database '${DB_NAME}'..."

[ -z "$TEST" ] || recheck_store

# -Fc is PostgreSQL's own compressed format. It is what restore.sh expects, and
# unlike a plain .sql file it lets you restore selected tables if you ever need
# to. Written to a temporary name first so an interrupted run cannot leave a
# half-written file looking like a real backup.
make_backup "$TARGET"
SIZE_BYTES="$(stat -c%s "$TARGET")"
FILES="$(wc -l < "$(files_list_of "$TARGET")")"
say "Wrote ${TARGET} ($(human "$SIZE_BYTES"))"

if [ "$MODE" != "--between" ] && [ -n "$IS_SUNDAY" ]; then
    cp "$TARGET" "$(files_list_of "$TARGET")" "${WEEKLY_DIR}/"
    say "Also kept as a weekly backup."
fi

TESTED=false
if [ -n "$TEST" ]; then
    test_restore "$TARGET"
    TESTED=true
fi

OFFSITE=false
if [ -n "${BACKUP_COPY_TO:-}" ]; then
    need_offsite
    [ -z "$TEST" ] || recheck_offsite
    copy_offsite "$TARGET"
    OFFSITE=true
else
    say "WARNING: BACKUP_COPY_TO is not set. This backup is only on this server."
fi

# Rotation. -mtime +N deletes files older than N days. Uploads archives written
# before UEP-20 are rotated out the same way.
rotate() {
    find "$1" \( -name 'uep-*.dump' -o -name 'uep-*.files' -o -name 'uep-uploads-*.tar.gz' \) -mtime "+$2" -print -delete | wc -l
}
say "Rotation: removed $(rotate "$BETWEEN_DIR" $BETWEEN_KEEP_DAYS) between, $(rotate "$DAILY_DIR" $DAILY_KEEP_DAYS) daily and $(rotate "$WEEKLY_DIR" $WEEKLY_KEEP_DAYS) weekly file(s)."
prune_store

if [ "$MODE" != "--between" ]; then
    # Last, so UEP only hears of a night that went well from start to end.
    record_in_uep "$OFFSITE" "$TESTED" "$(human "$SIZE_BYTES") and $FILES uploaded files"
fi
say "Backup complete."
