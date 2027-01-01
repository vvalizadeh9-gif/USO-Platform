# shellcheck shell=bash
# Shared by backup.sh and restore.sh. Not run by itself.

# PostgreSQL's own tools, for the throwaway restore test and for a database
# that is not in Docker Compose. Same major version as the server.
PG_IMAGE="${BACKUP_PG_IMAGE:-postgres:16-alpine}"

say() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
human() { numfmt --to=iec "$1" 2>/dev/null || echo "$1 bytes"; }

# A value from a KEY=value file, without executing the file.
from_file() { { grep -E "^$2=" "$1" 2>/dev/null || true; } | tail -1 | cut -d= -f2-; }

for key in BACKUP_COPY_TO BACKUP_COPY_KEEP_DAYS BACKUP_KEY_FILE BACKUP_DB_HOST BACKUP_DB_PORT \
           BACKUP_DB_NAME BACKUP_DB_USER BACKUP_DB_PASSWORD; do
    [ -n "${!key:-}" ] || printf -v "$key" '%s' "$(from_file backup.env "$key")"
done

if [ -n "$BACKUP_DB_HOST" ]; then
    DB_USER="$BACKUP_DB_USER"
    DB_NAME="$BACKUP_DB_NAME"
else
    DB_USER="$(from_file .env POSTGRES_USER)"
    DB_NAME="$(from_file .env POSTGRES_DB)"
    DB_USER="${DB_USER:-${POSTGRES_USER:-uep}}"
    DB_NAME="${DB_NAME:-${POSTGRES_DB:-uep}}"
fi

# Run a PostgreSQL tool against UEP's database: in the Compose container, or
# from a throwaway container when the database is somewhere else.
pg() {
    if [ -n "$BACKUP_DB_HOST" ]; then
        # The password goes through the environment, never on the command line.
        PGPASSWORD="$BACKUP_DB_PASSWORD" docker run --rm -i --network host -e PGPASSWORD \
            -e PGHOST="$BACKUP_DB_HOST" -e PGPORT="${BACKUP_DB_PORT:-5432}" \
            -e PGUSER="$DB_USER" -e PGDATABASE="$DB_NAME" "$PG_IMAGE" "$@"
    else
        docker compose exec -T -e PGUSER="$DB_USER" -e PGDATABASE="$DB_NAME" db "$@"
    fi
}

pg_restore_list() {
    if [ -n "$BACKUP_DB_HOST" ]; then docker run --rm -i "$PG_IMAGE" pg_restore --list
    else docker compose exec -T db pg_restore --list; fi
}

need_database() {
    if ! pg pg_isready -q < /dev/null; then
        echo "ERROR: the database does not answer. Nothing was done." >&2
        exit 1
    fi
}

# What the restore test compares: one line for each table that would hurt.
# The restored count may be lower (people work during the backup), never zero
# where the live one is not, and never more than 5% lower.
COUNTS="SELECT 'villages', count(*) FROM villages UNION ALL
        SELECT 'users', count(*) FROM users UNION ALL
        SELECT 'history', count(*) FROM audit_logs UNION ALL
        SELECT 'version', count(*) FROM alembic_version ORDER BY 1"

# ---------------------------------------------------------------------------
# Uploaded files
# ---------------------------------------------------------------------------
# A file never changes once it is uploaded: its name is the SHA-256 of its
# bytes. So each one is copied once, into backups/files/, and a dump holds
# everything else. Beside each dump, uep-<date>.files lists the files that
# belong to it: "<sha256> <t if UEP must keep it forever, else f>".
#
# One file here is its row of stored_files in PostgreSQL's binary COPY format:
# 19 bytes of heading, the row, 2 bytes of ending.
STORE="backups/files"
ROW="sha256, extension, size_bytes, retain, created_at, updated_at, content"
# Longer than any backup is kept. A file's date is the last backup that needed
# it, so what no backup needs any more goes away by itself.
STORE_KEEP_DAYS=95

files_list_of() { echo "${1%.dump}.files"; }
row_path() { echo "${1:0:2}/$1.row"; }

# Run a command in the folder that holds the second copy.
there() {
    if [[ "$BACKUP_COPY_TO" == *:* ]]; then
        ssh -o BatchMode=yes "${BACKUP_COPY_TO%%:*}" "cd '${BACKUP_COPY_TO#*:}' && { $1; }"
    else
        (cd "$BACKUP_COPY_TO" && bash -c "$1")
    fi
}

# A 4-byte number in network order, <offset> bytes into the file.
number_at() { echo $((16#$(od -An -v -tx1 -j "$2" -N 4 "$1" | tr -d ' \n'))); }

# The uploaded file is the last field of its row, and its size is one of the
# short fields before it.
holds_its_file() {
    local path="$1" sha="$2" ext_length size
    [ "$(stat -c%s "$path")" -gt 100 ] || return 1
    ext_length="$(number_at "$path" 89)"
    size="$(number_at "$path" $((97 + ext_length)))"
    [ "$(tail -c "$((size + 2))" "$path" | head -c "$size" | sha256sum | cut -d' ' -f1)" = "$sha" ]
}

# Copy every file of the list that is not in backups/files/ yet.
store_files() {
    local list="$1" sha path sum new=0
    mkdir -p "$STORE"
    while read -r sha _; do
        path="$(row_path "$sha")"
        [ ! -f "$STORE/$path" ] || continue
        mkdir -p "$STORE/${path%/*}"
        pg psql -q -v ON_ERROR_STOP=1 -c "COPY (SELECT $ROW FROM stored_files WHERE sha256 = '$sha')
            TO STDOUT (FORMAT binary)" < /dev/null > "$STORE/$path.partial"
        if ! holds_its_file "$STORE/$path.partial" "$sha"; then
            echo "ERROR: file $sha could not be copied whole from the database." >&2
            return 1
        fi
        sum="$(sha256sum < "$STORE/$path.partial" | cut -d' ' -f1)"
        echo "$sum  $path" >> "$STORE/SUMS"
        mv "$STORE/$path.partial" "$STORE/$path"
        new=$((new + 1))
    done < "$list"
    # "Needed by a backup today."
    while read -r sha _; do row_path "$sha"; done < "$list" | (cd "$STORE" && xargs -r touch -c)
    say "Uploaded files: $(wc -l < "$list") in this backup, $new new."
}

# Dump everything but the uploaded files (and the nightly copies of Admin >
# System > Backup, which hold the same data again) into $1, copy the new files, and write
# the list. The list is read after the dump: a file uploaded in between is one
# too many, never one missing.
make_backup() {
    local target="$1" size list
    list="$(files_list_of "$target")"
    pg pg_dump -Fc --exclude-table-data=stored_files --exclude-table-data='backup_file*' > "${target}.partial"
    size="$(stat -c%s "${target}.partial")"
    # A dump of a database that has any data in it is comfortably over 1 KB, and
    # has a table of contents pg_restore can read to its end. Anything else must
    # not be reported as success -- that is exactly how people discover an empty
    # backup two years later.
    if [ "$size" -lt 1024 ] || ! pg_restore_list < "${target}.partial" | grep 'TABLE DATA' > /dev/null; then
        mv "${target}.partial" "${target}.suspect"
        echo "ERROR: the backup cannot be read (${size} bytes). Kept as ${target}.suspect." >&2
        return 1
    fi
    pg psql -AtF' ' -v ON_ERROR_STOP=1 -c "SELECT sha256, retain FROM stored_files ORDER BY 1" \
        < /dev/null > "${list}.partial"
    store_files "${list}.partial"
    # The dump gets its real name last: with that name, it is complete.
    mv "${list}.partial" "$list"
    mv "${target}.partial" "$target"
}

# A file is copied only once, so a disk that damages a copy must be noticed.
# Run inside a folder of files: puts the damaged ones aside as *.damaged, takes
# them out of SUMS and prints how many. The backup that follows copies them again.
PUT_DAMAGED_ASIDE='if [ -f SUMS ]; then
    sha256sum -c --ignore-missing --quiet SUMS 2>/dev/null | sed -n "s/: FAILED.*//p" | sort -u > damaged.list
    while read -r f; do mv "$f" "$f.damaged"; done < damaged.list
    if [ -s damaged.list ]; then grep -vFf damaged.list SUMS > SUMS.new; mv SUMS.new SUMS; fi
    wc -l < damaged.list
fi'

recheck_store() {
    [ -d "$STORE" ] || return 0
    report_damaged "$STORE" "$(cd "$STORE" && bash -c "$PUT_DAMAGED_ASIDE")"
}

recheck_offsite() {
    report_damaged "$BACKUP_COPY_TO" "$(there "if [ -d files ]; then cd files; $PUT_DAMAGED_ASIDE; fi" < /dev/null)"
}

report_damaged() {
    [ "${2:-0}" -eq 0 ] || say "WARNING: $2 damaged file(s) in $1. They are copied again now. Check that disk."
}

prune_store() {
    [ ! -d "$STORE" ] || find "$STORE" -name '*.row*' -mtime "+$STORE_KEEP_DAYS" -delete
}

# ---------------------------------------------------------------------------
# Restoring
# ---------------------------------------------------------------------------
unseal() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:${BACKUP_KEY_FILE}" -in "$1"; }

# Where a file can be read from: this server, or the encrypted copies in $2.
find_row() {
    local path; path="$(row_path "$1")"
    if [ -f "$STORE/$path" ]; then echo "$STORE/$path"
    elif [ -n "$2" ] && [ -f "$2/files/$path.enc" ]; then echo "$2/files/$path.enc"
    else return 1; fi
}

read_row() { if [[ "$1" == *.enc ]]; then unseal "$1"; else cat "$1"; fi; }

# How many files of the list are in neither place.
count_missing() {
    local sha missing=0
    while read -r sha _; do find_row "$sha" "$2" > /dev/null || missing=$((missing + 1)); done < "$1"
    echo "$missing"
}

# Many rows as one COPY: one heading, the rows, one ending.
rows_as_one() {
    local sha
    printf 'PGCOPY\n\377\r\n\0\0\0\0\0\0\0\0\0'
    while read -r sha _; do read_row "$(find_row "$sha" "$1")" | tail -c +20 | head -c -2; done
    printf '\377\377'
}

# Put the files of list $1 into a database. $2 is the folder with encrypted
# copies, or empty; the rest is the command that runs psql there.
load_files() {
    local list="$1" sealed="$2" total from wrong; shift 2
    total="$(wc -l < "$list")"
    for ((from = 1; from <= total; from += 200)); do
        sed -n "${from},$((from + 199))p" "$list" | rows_as_one "$sealed" |
            "$@" -q -v ON_ERROR_STOP=1 -c "COPY stored_files ($ROW) FROM STDIN (FORMAT binary)"
    done
    # A copied file has the mark of the day it was copied, which can be before or
    # after this backup; the list has the right one.
    {
        echo "BEGIN; CREATE TEMP TABLE kept (sha256 text) ON COMMIT DROP; COPY kept FROM STDIN;"
        awk '$2 == "t" { print $1 }' "$list"
        echo '\.'
        echo "UPDATE stored_files SET retain = NOT retain WHERE retain <> (sha256 IN (SELECT sha256 FROM kept)); COMMIT;"
    } | "$@" -q -v ON_ERROR_STOP=1 > /dev/null
    wrong="$("$@" -At -v ON_ERROR_STOP=1 -c "SELECT $total - count(*) FROM stored_files
        WHERE encode(sha256(content), 'hex') = sha256" < /dev/null)"
    if [ "$wrong" != 0 ]; then
        echo "ERROR: $wrong uploaded file(s) did not come back whole." >&2
        return 1
    fi
}

# Restore the dump into a PostgreSQL that exists only for this, and compare.
# Every uploaded file must be in backups/files/, and 50 of them, picked at
# random, are put back too: all of them would need UEP's disk space again.
test_restore() {
    local file="$1" box="uep-restore-test-$$" list sample restored live
    list="$(files_list_of "$file")"
    sample="backups/.sample"
    say "Testing the restore..."
    if [ "$(count_missing "$list" "")" != 0 ]; then
        echo "ERROR: uploaded files are missing in ${STORE}." >&2
        return 1
    fi
    docker run -d --rm --name "$box" -e POSTGRES_PASSWORD=throwaway "$PG_IMAGE" >/dev/null
    # shellcheck disable=SC2064
    trap "docker rm -f $box >/dev/null 2>&1 || true" EXIT
    # The image starts once to set itself up and again to serve: over TCP it
    # answers only the second time.
    for _ in $(seq 1 60); do
        docker exec "$box" pg_isready -q -h 127.0.0.1 -U postgres && break
        sleep 1
    done
    docker exec -i "$box" pg_restore -U postgres -d postgres --no-owner --no-privileges --exit-on-error < "$file"
    shuf -n 50 "$list" > "$sample"
    load_files "$sample" "" docker exec -i "$box" psql -U postgres
    restored="$(docker exec "$box" psql -U postgres -AtF' ' -c "$COUNTS"; echo "files $(wc -l < "$list")")"
    live="$(pg psql -AtF' ' -c "$COUNTS" < /dev/null; echo "files $(pg psql -At -c "SELECT count(*) FROM stored_files" < /dev/null)")"
    docker rm -f "$box" >/dev/null
    if ! paste -d' ' <(echo "$restored") <(echo "$live") | awk '
        { if ($1 != $3 || ($4 > 0 && $2 < $4 * 0.95)) { print "  " $1 ": restored " $2 ", live " $4; bad = 1 } }
        END { exit bad || NR != 5 }'; then
        echo "ERROR: the restored copy does not match the live database." >&2
        return 1
    fi
    say "Restore test passed: $(echo "$restored" | tr '\n' ',' | sed 's/,$//; s/,/, /g') ($(wc -l < "$sample") of them put back)."
}

# ---------------------------------------------------------------------------
# The second copy
# ---------------------------------------------------------------------------
# Encrypt file $1, put it on the other machine as $2, read it back and compare.
# The checksum of the encrypted file is left in SEALED_SUM.
seal_and_send() {
    local file="$1" name="$2" sealed="backups/.sealed" theirs
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:${BACKUP_KEY_FILE}" -in "$file" -out "$sealed"
    SEALED_SUM="$(sha256sum < "$sealed" | cut -d' ' -f1)"
    there "mkdir -p '$(dirname "$name")' && cat > '$name.partial'" < "$sealed"
    theirs="$(there "sha256sum < '$name.partial'" < /dev/null | cut -d' ' -f1)"
    if [ "$SEALED_SUM" != "$theirs" ]; then
        echo "ERROR: the copy in ${BACKUP_COPY_TO} is not the same as the backup." >&2
        return 1
    fi
    there "mv '$name.partial' '$name'" < /dev/null
    rm -f backups/.sealed
}

# The key and the folder of the second copy, before anything is sent.
need_offsite() {
    if [ ! -s "${BACKUP_KEY_FILE:-}" ]; then
        echo "ERROR: BACKUP_COPY_TO is set but BACKUP_KEY_FILE is missing or empty. Nothing was copied." >&2
        return 1
    fi
    if [[ "$BACKUP_COPY_TO" == *:* ]]; then
        ssh -o BatchMode=yes "${BACKUP_COPY_TO%%:*}" "mkdir -p '${BACKUP_COPY_TO#*:}'" < /dev/null
    elif [ ! -d "$BACKUP_COPY_TO" ]; then
        # A share that is not mounted is an empty folder on this disk: refuse it.
        echo "ERROR: ${BACKUP_COPY_TO} is not there. Is the share mounted?" >&2
        return 1
    fi
}

# An encrypted copy on another machine: first the files it does not have yet,
# then the list, then the dump, so a dump there always has its files.
copy_offsite() {
    local file="$1" list sha path have="backups/.offsite" new=0 keep="${BACKUP_COPY_KEEP_DAYS:-93}"
    list="$(files_list_of "$file")"
    there "mkdir -p files && cd files && find . -name '*.row.enc'" < /dev/null > "$have"
    while read -r sha _; do
        path="$(row_path "$sha").enc"
        ! grep -qF "$path" "$have" || continue
        seal_and_send "$STORE/${path%.enc}" "files/$path"
        there "echo '$SEALED_SUM  $path' >> files/SUMS" < /dev/null
        new=$((new + 1))
    done < "$list"
    seal_and_send "$list" "$(basename "$list").enc"
    seal_and_send "$file" "$(basename "$file").enc"
    while read -r sha _; do echo "$(row_path "$sha").enc"; done < "$list" | there "cd files && xargs -r touch -c"
    there "find . -maxdepth 1 \\( -name 'uep-*.dump.enc' -o -name 'uep-*.files.enc' \\) -mtime +$keep -delete
        find files -name '*.row.enc*' -mtime +$((keep + 2)) -delete" < /dev/null
    say "Encrypted copy checked in ${BACKUP_COPY_TO}, $new new file(s)."
}

# Admin > Today and System read this row (app/services/system_health.py).
record_in_uep() {
    pg psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO backup_confirmations
        (confirmed_on, note, automatic, offsite, restore_tested)
        VALUES ((now() AT TIME ZONE 'utc')::date, '$3', true, $1, $2)"
}
