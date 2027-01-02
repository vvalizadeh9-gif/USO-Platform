# PostgreSQL's own pg_dump, pg_restore and psql, for the weekly copy of UEP
# (UEP-98). Two sets: pg_dump refuses a server newer than itself, and what the
# 18 tools write, a 16 server refuses. UEP takes the set that fits its database
# (services/backup_files.py). All images are Debian 13, so the libraries fit;
# the C library itself is not taken.
#
# pg_version_fix.c is for a server that words its version as "18.6.0".
#   gcc:14-trixie  (fetched 2027-01-02)
FROM gcc@sha256:5a07fd96b737548c7e4a006560bbec0b7b9ee49903d23b25d0241def7d372567 AS versionfix
COPY pg_version_fix.c /src/
RUN gcc -shared -fPIC -O2 -Wall -Werror -o /pg_version_fix.so /src/pg_version_fix.c -ldl

#   postgres:16-trixie  (fetched 2026-12-25)
FROM postgres@sha256:8c56a5f8982cf54400049fdfa1887ac6c3894f9a3c2e1c96646a69a7b9751084 AS pg16
RUN mkdir -p /opt/pgtools/16/lib \
    && cd /usr/lib/postgresql/16/bin && cp pg_dump pg_restore psql /opt/pgtools/16/ \
    && ldd pg_dump pg_restore psql | awk '$2 == "=>" { print $3 }' | sort -u \
       | grep -vE '/lib(c|m|resolv)\.so' | xargs -I{} cp -L {} /opt/pgtools/16/lib/

#   postgres:18-trixie  (fetched 2027-01-01)
FROM postgres@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc AS postgres
COPY --from=pg16 /opt/pgtools /opt/pgtools
COPY --from=versionfix /pg_version_fix.so /opt/pgtools/
RUN mkdir -p /opt/pgtools/18/lib \
    && cd /usr/lib/postgresql/18/bin && cp pg_dump pg_restore psql /opt/pgtools/18/ \
    && ldd pg_dump pg_restore psql | awk '$2 == "=>" { print $3 }' | sort -u \
       | grep -vE '/lib(c|m|resolv)\.so' | xargs -I{} cp -L {} /opt/pgtools/18/lib/

# Base image is pinned by digest, not just by tag. Tags move: `python:3.12-slim`
# points at a different image every time it is rebuilt, so a build that worked
# in January can fail in March with nothing in this repository having changed.
# The digest never moves.
#
# This is the tag that digest corresponded to when it was pinned:
#   python:3.12-slim  (fetched 2026-12-24)
#
# To update it deliberately (for a security fix, say):
#   docker pull python:3.12-slim
#   docker inspect --format='{{index .RepoDigests 0}}' python:3.12-slim
# then paste the new digest here and rebuild. Python 3.12 reaches end of life
# inside this platform's expected lifetime, so this line will need changing --
# see RUNBOOK.md.
FROM python@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Installed from the lock file, with hashes, not from requirements.txt.
#
# requirements.txt pins the direct dependencies only, so two builds of the same
# commit could resolve different versions of everything underneath them --
# undermining the base-image digest pinning above, which exists for exactly
# this reason. requirements.lock pins the full tree and --require-hashes means
# a package whose contents changed on the index will not install at all.
#
# Regenerate after editing requirements.txt:
#   pip-compile --generate-hashes --strip-extras \
#       --output-file=requirements.lock requirements.txt
# Run it on the same Python version as this image, or the resolved set can
# differ from what will be installed here.
# libarchive reads the RAR a contractor may send instead of a ZIP.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libarchive13 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
# Fails the build, not a contractor's upload, if the library above is missing.
RUN python -c "import libarchive"

COPY --from=postgres /opt/pgtools /opt/pgtools
COPY . .

RUN chmod +x /app/entrypoint.sh

# Run as an ordinary user, not root. If the application is ever tricked into
# running something it should not -- through an uploaded file, say -- this is
# what stops it from being able to rewrite the rest of the container.
#
# Nothing is written to disk at run time (UEP-20): uploaded files are kept in
# PostgreSQL, and the container runs with a read-only root filesystem except
# /tmp. So /app stays owned by root -- the application can read its code but
# not rewrite it.
RUN useradd --create-home --uid 10001 uep

USER uep

EXPOSE 8000

# The entrypoint applies Alembic migrations, then starts uvicorn. It fails the
# container rather than serving against a half-migrated database.
ENTRYPOINT ["/app/entrypoint.sh"]
