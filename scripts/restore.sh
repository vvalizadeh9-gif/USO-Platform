#!/usr/bin/env bash
#
# Restore the UEP database from a backup file.
#
#     ./scripts/restore.sh backups/daily/uep-2026-08-14_0230.dump
#     ./scripts/restore.sh /mnt/nas/uep-backups/uep-2026-08-14_0230.dump.enc
#     ./scripts/restore.sh --keep-files uep-export-2026-08-14_0230.dump.enc
#
# --keep-files is for a file downloaded from Admin > System > Backup. It has no
# uploaded files, so the ones now in the database stay.
#
# THIS REPLACES THE CURRENT DATABASE. Everything entered since that backup was
# taken is discarded. The script says exactly what it is about to do and makes
# you type the word "replace" before it does anything.
#
# Before restoring onto the live server, read the "Restoring for real" section
# of BACKUP-RUNBOOK.md. Practising a restore onto a scratch copy is covered
# there too, and is the only way to know your backups actually work.
set -euo pipefail

cd "$(dirname "$0")/.."
umask 077
. scripts/backup-lib.sh

KEEP_FILES=""
if [ "${1:-}" = "--keep-files" ]; then KEEP_FILES=yes; shift; fi
BACKUP_FILE="${1:-}"

if [ -z "$BACKUP_FILE" ]; then
    echo "Usage: ./scripts/restore.sh [--keep-files] <backup file>"
    echo
    echo "Available backups, newest first:"
    find backups -name 'uep-*.dump' -printf '%T@ %p\t%s bytes\n' 2>/dev/null \
        | sort -rn | cut -d' ' -f2- | head -20 \
        || echo "  (none found in backups/)"
    exit 1
fi

if [ ! -f "$BACKUP_FILE" ]; then
    echo "ERROR: no such file: $BACKUP_FILE" >&2
    exit 1
fi

# Uploaded files come from backups/files/, or from the encrypted copies beside
# an encrypted dump (scripts/backup-lib.sh).
FILES_LIST="$(files_list_of "${BACKUP_FILE%.enc}")"
SEALED_FROM=""

# A copy from the other machine is encrypted (scripts/backup.sh). Open it first.
if [[ "$BACKUP_FILE" == *.enc ]]; then
    if [ ! -s "${BACKUP_KEY_FILE:-}" ]; then
        echo "ERROR: this copy is encrypted. Set BACKUP_KEY_FILE in backup.env to its key." >&2
        exit 1
    fi
    mkdir -p backups
    trap 'rm -f backups/.opened.dump backups/.opened.files' EXIT
    SEALED_FROM="$(dirname "$BACKUP_FILE")"
    unseal "$BACKUP_FILE" > backups/.opened.dump
    touch -r "$BACKUP_FILE" backups/.opened.dump
    [ ! -f "$FILES_LIST.enc" ] || unseal "$FILES_LIST.enc" > backups/.opened.files
    BACKUP_FILE="backups/.opened.dump"
    FILES_LIST="backups/.opened.files"
fi

need_database

# Everything that can be missing is looked for before anything is replaced. A
# dump from before UEP-95 holds its files itself and has no list.
if pg_restore_list < "$BACKUP_FILE" | grep 'TABLE DATA public stored_files' > /dev/null; then
    FILES_LIST=""
elif [ -n "$KEEP_FILES" ]; then
    FILES_LIST=""
elif [ ! -f "$FILES_LIST" ]; then
    echo "ERROR: the .files list that lies beside this backup is missing. Without it the" >&2
    echo "       uploaded files cannot be put back. Nothing was changed. If you downloaded this" >&2
    echo "       backup from Admin > System > Backup, use --keep-files." >&2
    exit 1
elif MISSING="$(count_missing "$FILES_LIST" "$SEALED_FROM")"; [ "$MISSING" != 0 ]; then
    echo "ERROR: $MISSING of $(wc -l < "$FILES_LIST") uploaded files are not in ${STORE}${SEALED_FROM:+ or ${SEALED_FROM}/files}." >&2
    echo "       Nothing was changed." >&2
    exit 1
fi

# This script cannot stop UEP in Kubernetes, so there it must be stopped already.
if [ -n "$BACKUP_DB_HOST" ]; then
    CONNECTED="$(pg psql -At -c "SELECT count(*) FROM pg_stat_activity
        WHERE datname = current_database() AND usename = current_user AND pid <> pg_backend_pid()" < /dev/null)"
    if [ "$CONNECTED" != 0 ]; then
        echo "ERROR: UEP is still connected to this database. Scale the backend to 0 in Rancher" >&2
        echo "       first (BACKUP-RUNBOOK.md, \"Restoring IT's database\"). Nothing was changed." >&2
        exit 1
    fi
fi

BACKUP_DATE="$(date -r "$BACKUP_FILE" '+%A %-d %B %Y at %H:%M' 2>/dev/null || echo 'unknown date')"
SIZE="$(stat -c%s "$BACKUP_FILE" 2>/dev/null || stat -f%z "$BACKUP_FILE")"

if [ -n "$KEEP_FILES" ]; then FILES_SAID="the ones in the database now stay"
elif [ -z "$FILES_LIST" ]; then FILES_SAID="inside this file"
else FILES_SAID="$(wc -l < "$FILES_LIST")"; fi

cat <<EOF

  ABOUT TO REPLACE THE DATABASE
  =============================

  Restoring from : $BACKUP_FILE
  Taken          : $BACKUP_DATE
  Size           : $(numfmt --to=iec "$SIZE" 2>/dev/null || echo "$SIZE bytes")
  Uploaded files : $FILES_SAID
  Into database  : $DB_NAME${BACKUP_DB_HOST:+ on $BACKUP_DB_HOST:${BACKUP_DB_PORT:-5432}}

  Everything currently in the database will be replaced by the contents of
  that file. Any work done since it was taken -- CPM imports, health checks,
  acceptances, new users -- will be gone.

EOF

read -r -p '  Type "replace" to continue, or anything else to cancel: ' CONFIRM
if [ "$CONFIRM" != "replace" ]; then
    echo "  Cancelled. Nothing was changed."
    exit 1
fi

echo
SAFETY="(none: the database was empty)"
if [ "$(pg psql -At -c "SELECT to_regclass('stored_files') IS NOT NULL" < /dev/null)" = t ]; then
    echo "[$(date '+%H:%M:%S')] Taking a safety copy of the CURRENT database first..."
    mkdir -p backups/pre-restore
    SAFETY="backups/pre-restore/uep-before-restore-$(date +%Y-%m-%d_%H%M).dump"
    make_backup "$SAFETY"
    [ -z "$KEEP_FILES" ] || FILES_LIST="$(files_list_of "$SAFETY")"
    echo "[$(date '+%H:%M:%S')] Safety copy: $SAFETY"
    echo "           If this restore turns out to be a mistake, that file puts things back."
fi

if [ -z "$BACKUP_DB_HOST" ]; then
    echo "[$(date '+%H:%M:%S')] Stopping the application so nothing writes during the restore..."
    docker compose stop backend frontend >/dev/null 2>&1 || true
fi

echo "[$(date '+%H:%M:%S')] Restoring..."
# --clean --if-exists drops each object before recreating it, so the restore
# does not fail on things that already exist. --no-owner ignores role ownership
# from the source database, which matters when restoring onto a scratch machine.
# pg_restore reports harmless notices on stderr, so its exit code is what counts.
set +e
pg pg_restore -d "$DB_NAME" \
    --clean --if-exists --no-owner < "$BACKUP_FILE" 2> /tmp/uep-restore-errors.log
RESTORE_STATUS=$?
set -e

if [ $RESTORE_STATUS -ne 0 ]; then
    echo
    echo "  The restore reported problems. Details:" >&2
    tail -20 /tmp/uep-restore-errors.log >&2
    echo
    echo "  Some messages from pg_restore are harmless (it complains about" >&2
    echo "  dropping things that were not there). Check the application before" >&2
    echo "  assuming the worst. Your safety copy is at:" >&2
    echo "      $SAFETY" >&2
fi

if [ -n "$FILES_LIST" ]; then
    echo "[$(date '+%H:%M:%S')] Putting back $(wc -l < "$FILES_LIST") uploaded files..."
    if ! load_files "$FILES_LIST" "$SEALED_FROM" pg psql; then
        echo "  Not every uploaded file came back. Your safety copy is at:" >&2
        echo "      $SAFETY" >&2
        exit 1
    fi
fi

# An uploads-*.tar.gz from before UEP-20 is not restored: copy it into the
# database with app.scripts.migrate_uploads_to_db (BACKUP-RUNBOOK.md).

if [ -n "$BACKUP_DB_HOST" ]; then
    echo
    echo "  RESTORE FINISHED. Start the backend again, sign in and check the numbers."
    echo "  The database as it was before: $SAFETY"
    exit 0
fi

echo "[$(date '+%H:%M:%S')] Starting the application again..."
docker compose up -d >/dev/null

echo "[$(date '+%H:%M:%S')] Waiting for the backend to report healthy..."
for _ in $(seq 1 30); do
    if docker compose ps backend 2>/dev/null | grep -q 'healthy'; then
        echo "[$(date '+%H:%M:%S')] Backend is healthy."
        break
    fi
    sleep 5
done

cat <<EOF

  RESTORE FINISHED

  Now check, in the application:
    1. Sign in.
    2. Open Acceptance and confirm the numbers look like that date.
    3. Open Admin -> Audit Log and confirm the most recent entry is from
       around when the backup was taken.

  If something is wrong, the database as it was before this restore is at:
      $SAFETY
  Restore that file the same way to undo.

EOF
