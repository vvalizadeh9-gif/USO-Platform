#!/usr/bin/env bash
#
# Proves backup.sh and restore.sh on a throwaway PostgreSQL, in a temporary
# folder. Needs Docker. Touches nothing of UEP; GitHub runs it when these
# scripts change.
#
#     ./scripts/test-backup.sh
set -Eeuo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
BOX="uep-backup-check-$$"
PORT="${TEST_PORT:-55439}"
trap 'docker rm -f "$BOX" >/dev/null 2>&1 || true' EXIT
trap 'echo "FAILED at line $LINENO. The files are in $WORK." >&2' ERR

mkdir -p "$WORK/uep/scripts" "$WORK/nas"
cp "$HERE"/*.sh "$WORK/uep/scripts/"
cd "$WORK/uep"
echo "a key for this test only" > "$WORK/key"
cat > backup.env <<EOF
BACKUP_COPY_TO=$WORK/nas
BACKUP_KEY_FILE=$WORK/key
BACKUP_DB_HOST=127.0.0.1
BACKUP_DB_PORT=$PORT
BACKUP_DB_NAME=uep
BACKUP_DB_USER=uep
BACKUP_DB_PASSWORD=p@ss/word
EOF

sql() { docker exec -i "$BOX" psql -U uep -At -v ON_ERROR_STOP=1 -c "$1"; }
step() { echo; echo "== $*"; }
expect() { [ "$2" = "$3" ] || { echo "ERROR: $1: expected '$3', got '$2'" >&2; false; }; }
# The whole of stored_files as one value.
fingerprint() { sql "SELECT count(*) || ' ' || md5(string_agg(f::text, '' ORDER BY sha256)) FROM stored_files f"; }
add_file() { sql "INSERT INTO stored_files (sha256, extension, size_bytes, content, retain) SELECT encode(sha256(b), 'hex'), '$2', length(b), b, $3 FROM (SELECT decode(string_agg(md5('$1' || i), ''), 'hex') b FROM generate_series(1, $4) i) x" > /dev/null; }
newest() { find "$1" -maxdepth 1 -name "$2" | sort | tail -1; }
backup() { ./scripts/backup.sh "$@"; }
restore() { echo replace | ./scripts/restore.sh "$1"; }

docker run -d --name "$BOX" -p "127.0.0.1:$PORT:5432" -e POSTGRES_USER=uep \
    -e POSTGRES_PASSWORD=p@ss/word -e POSTGRES_DB=uep postgres:16-alpine >/dev/null
for _ in $(seq 1 60); do docker exec "$BOX" pg_isready -q -h 127.0.0.1 -U uep && break; sleep 1; done

sql "CREATE TABLE villages (id int PRIMARY KEY); INSERT INTO villages SELECT generate_series(1, 500);
     CREATE TABLE users (id int); INSERT INTO users VALUES (1);
     CREATE TABLE audit_logs (id int); INSERT INTO audit_logs VALUES (1);
     CREATE TABLE alembic_version (version_num text); INSERT INTO alembic_version VALUES ('x');
     CREATE TABLE backup_confirmations (confirmed_on date, note text, automatic bool, offsite bool, restore_tested bool);
     CREATE TABLE stored_files (sha256 varchar(64) PRIMARY KEY, extension varchar(8) NOT NULL, size_bytes int NOT NULL,
         content bytea NOT NULL, retain bool NOT NULL DEFAULT false,
         created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())"
for i in $(seq 1 6); do add_file "report $i" xlsx false 60000; done
add_file "letter" pdf false 1
add_file "photo" jpeg true 3000

step "The first backup copies every file, and restores"
backup --test
expect "files here" "$(find backups/files -name '*.row' | wc -l)" 8
expect "files there" "$(find "$WORK/nas/files" -name '*.row.enc' | wc -l)" 8
expect "told UEP" "$(sql "SELECT offsite, restore_tested, note LIKE '%8 uploaded files' FROM backup_confirmations")" "t|t|t"
first_dump="$(newest backups/daily 'uep-*.dump')"
first_files="$(fingerprint)"

step "The second copies only the new one; a mark that changed is kept"
sql "UPDATE stored_files SET retain = true WHERE extension = 'pdf'"
add_file "report 7" xlsx false 60000
sleep "$((61 - $(date +%-S)))"   # a backup is named after its minute
backup | tee run.log
grep -q "9 in this backup, 1 new" run.log
grep -q "checked in .*, 1 new file" run.log
second_files="$(fingerprint)"
[ "$(stat -c%s "$(newest backups/daily 'uep-*.dump')")" -lt 100000 ]

step "Damaged copies are found and copied again"
# The letter: its mark changed since the first backup, and the new copy has the new mark.
letter="$(sql "SELECT sha256 FROM stored_files WHERE extension = 'pdf'")"
printf x | dd of="$(find backups/files -name "$letter.row")" bs=1 seek=300 conv=notrunc status=none
printf x | dd of="$(find "$WORK/nas/files" -name '*.row.enc' | head -1)" bs=1 seek=300 conv=notrunc status=none
backup --test | tee run.log
expect "warnings" "$(grep -c 'WARNING: 1 damaged' run.log)" 2
(cd backups/files && sha256sum -c --quiet SUMS)
(cd "$WORK/nas/files" && sha256sum -c --quiet SUMS)

step "Restore the first backup over the live database"
sql "DELETE FROM villages; UPDATE stored_files SET extension = 'bad'" >/dev/null
restore "$first_dump"
expect "villages" "$(sql "SELECT count(*) FROM villages")" 500
expect "files" "$(fingerprint)" "$first_files"

step "Lose this server: restore from the encrypted copies alone"
mv backups "$WORK/lost"
sql "DROP SCHEMA public CASCADE; CREATE SCHEMA public" 2>/dev/null >/dev/null
restore "$(newest "$WORK/nas" 'uep-*.dump.enc')"
expect "villages" "$(sql "SELECT count(*) FROM villages")" 500
expect "files" "$(fingerprint)" "$second_files"

step "A file that is missing stops the restore before anything changes"
sealed="$(find "$WORK/nas/files" -name '*.row.enc' | head -1)"
mv "$sealed" "$sealed.away"
mv backups "$WORK/lost2" 2>/dev/null || true
sql "INSERT INTO villages VALUES (501)" >/dev/null
if restore "$(newest "$WORK/nas" 'uep-*.dump.enc')" 2> run.log; then false; fi
grep -q "1 of 9 uploaded files are not in" run.log
expect "villages" "$(sql "SELECT count(*) FROM villages")" 501

step "A dump from before UEP-95, with its files inside, still restores"
mkdir -p backups/daily
docker exec "$BOX" pg_dump -U uep -Fc uep > backups/daily/uep-2026-01-01_0230.dump
sql "DELETE FROM stored_files" >/dev/null
restore backups/daily/uep-2026-01-01_0230.dump
expect "files" "$(fingerprint)" "$second_files"

step "A file downloaded from Admin has no uploaded files: the ones in the database stay"
# As app/services/backup_files.py makes it.
docker exec "$BOX" pg_dump -U uep -Fc --exclude-table-data=stored_files uep |
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$WORK/key" -out uep-export-2026-12-25_1900.dump.enc
sql "DELETE FROM villages WHERE id > 10" >/dev/null
if restore uep-export-2026-12-25_1900.dump.enc 2> run.log; then false; fi
grep -q "use --keep-files" run.log
expect "villages" "$(sql "SELECT count(*) FROM villages")" 10
echo replace | ./scripts/restore.sh --keep-files uep-export-2026-12-25_1900.dump.enc
expect "villages" "$(sql "SELECT count(*) FROM villages")" 501
expect "files" "$(fingerprint)" "$second_files"

step "What no backup needs any more is removed"
backup > /dev/null
gone="$(find backups/files -name '*.row' | head -1)"
sql "DELETE FROM stored_files WHERE sha256 = '$(basename "$gone" .row)'" >/dev/null
touch -d "100 days ago" "$gone"
backup > /dev/null
[ ! -e "$gone" ]
expect "files here" "$(find backups/files -name '*.row' | wc -l)" 8

echo; echo "Backup and restore work."
