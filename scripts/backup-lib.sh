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
    if ! pg pg_isready -q; then
        echo "ERROR: the database does not answer. Nothing was done." >&2
        exit 1
    fi
}

# What the restore test compares: one line for each table that would hurt.
# The restored count may be lower (people work during the backup), never zero
# where the live one is not, and never more than 5% lower.
COUNTS="SELECT 'villages', count(*) FROM villages UNION ALL
        SELECT 'users', count(*) FROM users UNION ALL
        SELECT 'files', count(*) FROM stored_files UNION ALL
        SELECT 'history', count(*) FROM audit_logs UNION ALL
        SELECT 'version', count(*) FROM alembic_version ORDER BY 1"

# Restore the file into a PostgreSQL that exists only for this, and compare.
test_restore() {
    local file="$1" box="uep-restore-test-$$" restored live
    say "Testing the restore..."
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
    restored="$(docker exec "$box" psql -U postgres -AtF' ' -c "$COUNTS")"
    live="$(pg psql -AtF' ' -c "$COUNTS")"
    docker rm -f "$box" >/dev/null
    if ! paste -d' ' <(echo "$restored") <(echo "$live") | awk '
        { if ($1 != $3 || ($4 > 0 && $2 < $4 * 0.95)) { print "  " $1 ": restored " $2 ", live " $4; bad = 1 } }
        END { exit bad || NR != 5 }'; then
        echo "ERROR: the restored copy does not match the live database." >&2
        return 1
    fi
    say "Restore test passed: $(echo "$restored" | tr '\n' ',' | sed 's/,$//; s/,/, /g')."
}

# An encrypted copy on another machine, read back and compared.
copy_offsite() {
    local file="$1" sealed keep="${BACKUP_COPY_KEEP_DAYS:-93}" ours theirs
    if [ ! -s "${BACKUP_KEY_FILE:-}" ]; then
        echo "ERROR: BACKUP_COPY_TO is set but BACKUP_KEY_FILE is missing or empty. Nothing was copied." >&2
        return 1
    fi
    sealed="$(basename "$file").enc"
    openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:${BACKUP_KEY_FILE}" \
        -in "$file" -out "backups/${sealed}"
    ours="$(sha256sum < "backups/${sealed}")"
    if [[ "$BACKUP_COPY_TO" == *:* ]]; then
        local host="${BACKUP_COPY_TO%%:*}" folder="${BACKUP_COPY_TO#*:}"
        ssh -o BatchMode=yes "$host" "mkdir -p '$folder' && cat > '$folder/$sealed.partial'" < "backups/${sealed}"
        theirs="$(ssh -o BatchMode=yes "$host" "sha256sum < '$folder/$sealed.partial'")"
        if [ "$ours" = "$theirs" ]; then
            ssh -o BatchMode=yes "$host" \
                "mv '$folder/$sealed.partial' '$folder/$sealed' && find '$folder' -name 'uep-*.dump.enc' -mtime +$keep -delete"
        fi
    else
        # A share that is not mounted is an empty folder on this disk: refuse it.
        if [ ! -d "$BACKUP_COPY_TO" ]; then
            echo "ERROR: ${BACKUP_COPY_TO} is not there. Is the share mounted?" >&2
            rm -f "backups/${sealed}"
            return 1
        fi
        cp "backups/${sealed}" "${BACKUP_COPY_TO}/${sealed}.partial"
        theirs="$(sha256sum < "${BACKUP_COPY_TO}/${sealed}.partial")"
        if [ "$ours" = "$theirs" ]; then
            mv "${BACKUP_COPY_TO}/${sealed}.partial" "${BACKUP_COPY_TO}/${sealed}"
            find "$BACKUP_COPY_TO" -name 'uep-*.dump.enc' -mtime "+$keep" -delete
        fi
    fi
    rm -f "backups/${sealed}"
    if [ "$ours" != "$theirs" ]; then
        echo "ERROR: the copy in ${BACKUP_COPY_TO} is not the same as the backup." >&2
        return 1
    fi
    say "Encrypted copy checked in ${BACKUP_COPY_TO}."
}

# Admin > Today and System read this row (app/services/system_health.py).
record_in_uep() {
    pg psql -q -v ON_ERROR_STOP=1 -c "INSERT INTO backup_confirmations
        (confirmed_on, note, automatic, offsite, restore_tested)
        VALUES ((now() AT TIME ZONE 'utc')::date, '$3', true, $1, $2)"
}
