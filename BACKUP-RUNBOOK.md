# Backup Runbook

**Who this is for:** the person running the UEP server. No programming knowledge
assumed.

---

## The one thing to take from this document

> **A backup you have never restored is not a backup. It is a file you hope is a
> backup.**

Backups fail silently. The script runs every night, writes a file, reports
success, and the file is empty — or it is fine but nobody knows the command to
get the data back, and they are learning it for the first time at 9pm during an
outage.

The script restores a backup by itself every Sunday and compares it. That shows
the file is good. It does not show that **you** can do it under pressure. There
are step-by-step instructions for doing that safely, without touching the live
system, in [Practising a restore](#practising-a-restore-do-this-every-six-months).
**Do it every six months.** Put it in a calendar now.

---

## What exists

| | |
|---|---|
| `scripts/backup.sh` | Backs up the database and every uploaded file. Tests the restore, puts an encrypted copy on another machine, tells UEP, rotates old ones. |
| `scripts/restore.sh` | Puts it back, from a local file or an encrypted copy. Asks for confirmation first. |
| `backup.env` | Your settings: where the second copy goes and its key. Made from `scripts/backup.env.example`. |
| `backups/daily/` | One dump per night, the last **14** kept. |
| `backups/between/` | A dump every four hours in the day, **2 days** kept. |
| `backups/weekly/` | Every Sunday's dump, kept **3 months**. |
| `backups/files/` | Every uploaded file, once, for all of the backups above. |
| `backups/pre-restore/` | A safety copy taken automatically before any restore. |
| the other machine | An encrypted copy of every dump and every uploaded file, kept **3 months**. |

**What you can lose:** at most the last four hours of a working day.

Two levels of retention because problems are found at two speeds. Someone
noticing a bad CPM import the next morning needs yesterday's; someone noticing
in March that acceptance figures went wrong in January needs the weekly set.

### The weekly copy an Admin downloads

Admin > System > Backup. Every Saturday after 02:00 (Tehran) UEP makes a copy of its
whole database, kept 14 days; *Make a copy now* makes one at any time. When an Admin downloads it, every uploaded file is added on the
way, so one `.uepcopy` file has everything: sites, villages, all work, users and
their passwords (as hashes), settings, history and documents. It works on
Kubernetes and needs nothing else.

- **First choose its password** on that page. UEP keeps only what locks the file,
  not the password. Lost password: that file cannot be opened by anyone.
- **Download it.** Until then the copy lies in the database it is a copy of, and
  is lost with it. Keep the last few files, and one of each month.
- It is as large as UEP's uploaded files. At tens of gigabytes the download
  gets slow; then the backup of the database team matters more.

**Putting one back:** same page, *Choose a file*, the password, and the words the
page asks for. UEP first reads the whole file; if one byte is wrong, nothing
changes. Then it makes a copy of UEP as it is now, and replaces everything in one
step. UEP does not answer for a moment, and everyone signs in again with the
password they had then. Sending the file needs free space in the database: twice
its size, until it is done.

**Database version:** the backend has the tools of PostgreSQL 16 and 18 and
takes the set that fits the database. A file made on 18 needs a database of 18 or
newer. `scripts/backup.sh` uses PostgreSQL 16 unless `BACKUP_PG_IMAGE` says
otherwise (`postgres:18-alpine` for an 18 database).

**If the whole database is lost:** start UEP on an empty database, sign in with
the first admin from the Secret, and put the file back. A file from an older
version of UEP works; one from a newer version does not.

`scripts/restore.sh` does not read these files, and this page does not read the
files of `scripts/backup.sh`. **This does not replace the backups below:** it is
made once a week, and somebody has to download it.

### What is backed up

**The database**, every night: sites, villages, work items, health checks, drive
tests, acceptances, users, audit log. Written as `uep-<date>.dump`.

**Every uploaded file, once** (since UEP-95): drive test reports, ICT/CRA letters
and evidence, MTN submission letters, CPM workbooks. UEP keeps them in its
database too, but an uploaded file never changes, so copying all of them again
every night would only fill the disk. Each is copied into `backups/files/` by the
first backup that sees it. Beside each dump, `uep-<date>.files` lists the files
that belong to it. **The three belong together: to move or keep a backup
yourself, take the `.dump`, its `.files` and the folder `files/`.**

A file stays until no backup of the last 3 months needs it. Every Sunday all
copies are checked, here and on the other machine, and a damaged one is copied
again.

**Disk space.** A drive test report is about 27 MB for a village: 2,000 villages
are about 54 GB, once in `backups/files/` and once on the other machine. Give
both the space UEP's database has. The first backup after this change copies
everything and takes long (about 20 minutes for 2,000 reports, and the same again
for the encrypted copy); after that only the new files.

Backups from before UEP-95 have the files inside the dump and still restore.
Older ones may have an `uep-uploads-<date>.tar.gz` beside them: see *Uploads
archives from before UEP-20* below.

---

## Setting it up (once)

### 1. Check it works by hand

```bash
cd /path/to/USO-Platform
./scripts/backup.sh
```

You should see something ending in `Backup complete.` Confirm the file is there
and is a sensible size:

```bash
ls -lh backups/daily/
```

A real UEP database, once CPM has been imported, produces a file of several
megabytes. **If it is a few kilobytes, something is wrong** — the script refuses
anything under 1 KB, but a suspiciously small file is worth investigating rather
than accepting.

### 2. Put a second copy on another machine

**This matters more than anything else in this document.** A backup on the same
server protects you from a mistaken deletion or a bad import, and from nothing
else. If that machine's disk fails, or someone gets into it and encrypts
everything, the backups go with it.

```bash
cp scripts/backup.env.example backup.env && chmod 600 backup.env
openssl rand -base64 48 > /root/uep-backup.key && chmod 600 /root/uep-backup.key
```

In `backup.env` set `BACKUP_COPY_TO` (a mounted share such as
`/mnt/nas/uep-backups`, or `user@other-host:/folder` over SSH) and
`BACKUP_KEY_FILE=/root/uep-backup.key`.

> **Keep a second copy of that key file away from this server**, such as in the
> company's password safe. Without it nobody can open the copies.

Then run it once with the restore test:

```bash
./scripts/backup.sh --test
```

You should see `Restore test passed: …`, `Encrypted copy checked in …` and
`Backup complete.`

### 3. Run it by itself

```bash
crontab -e
```

Add these lines, with the real path:

```
PATH=/usr/local/bin:/usr/bin:/bin
30 2 * * *      cd /path/to/USO-Platform && ./scripts/backup.sh >> backups/backup.log 2>&1
0 8-20/4 * * *  cd /path/to/USO-Platform && ./scripts/backup.sh --between >> backups/backup.log 2>&1
```

The first runs every night at 02:30, and every Sunday it also restores the new
backup into a throwaway database, with 50 of the uploaded files, and compares
it with the live one. The second
makes a copy at 08:00, 12:00, 16:00 and 20:00.

Check the next morning:

```bash
tail -20 backups/backup.log
ls -lh backups/daily/
```

### 4. Who finds out when it stops

A night that went well from start to end writes itself into UEP. Admin > System
shows it, and after one missed night Admin > Today says so and every active
Admin with an email address gets one email (it needs `SMTP_HOST` in `.env`).
The reason is in `backups/backup.log`.

---

## When the database is on IT's server (Kubernetes)

`prd-uep` allows no storage and no scheduled jobs, so nothing inside the
cluster can keep a backup. Two things replace it. **Do both.**

**1. IT's own backup of `uep_prd`.** Send the database team this:

> Please confirm for database **uep_prd** (application UEP, port 5444):
> - a full backup every night, kept 30 days, and one a month kept a year;
> - continuous archiving of the write-ahead log, so it can be put back to any
>   minute (at most 15 minutes of work lost);
> - a copy on another site or storage system, encrypted;
> - a restore test at least every 6 months, and tell us the date;
> - how long a full restore takes for about 300 GB, and whom we call at night.

Their answer goes into UEP: Admin > System > Backup. UEP asks again when a week
passes without one.

**2. Our own copy.** On the Admin server, which has Docker and can reach the
database, set the `BACKUP_DB_…` lines in `backup.env` and use the same crontab
as above. From then on UEP confirms the backups by itself.

### Restoring IT's database

For a mistake of the last days, ask the database team to put `uep_prd` back to
the minute before it. To use our own copy instead:

1. Stop the backend: Rancher > Deployments > backend, scale to **0**. The script
   refuses to start while UEP is connected.
2. On the Admin server, with the `BACKUP_DB_…` lines in `backup.env`:
   `./scripts/restore.sh backups/daily/uep-YYYY-MM-DD_HHMM.dump`, or the
   `.dump.enc` from the other machine.
3. Scale the backend to **2** and check as in [Restoring for real](#restoring-for-real).

---

## Practising a restore (do this every six months)

This is the part people skip. It takes about twenty minutes and it is the
difference between having backups and thinking you have backups.

**Nothing here touches the live system.** You build a separate, temporary copy,
restore into it, look at it, and throw it away.

### 1. Pick a backup

```bash
ls -lht backups/daily/ | head
```

Use the most recent one.

### 2. Start a scratch database

This runs a second PostgreSQL alongside the real one, on a different port, with
nothing else attached to it:

```bash
docker run -d --name uep-drill \
  -e POSTGRES_USER=uep \
  -e POSTGRES_PASSWORD=drill \
  -e POSTGRES_DB=uep \
  -p 55433:5432 \
  postgres:16-alpine
```

Wait about ten seconds, then check it is up:

```bash
docker exec uep-drill pg_isready -U uep
```

You want `accepting connections`.

### 3. Restore the backup into it

The same script as in an emergency, told to use the scratch database. **Copy the
whole block**: without its first line it would work on the live database.

```bash
BACKUP_DB_HOST=127.0.0.1 BACKUP_DB_PORT=55433 BACKUP_DB_NAME=uep BACKUP_DB_USER=uep BACKUP_DB_PASSWORD=drill \
  ./scripts/restore.sh backups/daily/uep-YYYY-MM-DD_HHMM.dump
```

Use a real filename from step 1. Before you type `replace`, check that it says
`Into database  : uep on 127.0.0.1:55433`. The scratch database needs as much
free disk as the uploaded files.

### 4. Look at what you restored

This is the actual test. An empty backup restores perfectly silently.

```bash
docker exec uep-drill psql -U uep -d uep -c "
SELECT 'users' AS table, count(*) FROM users
UNION ALL SELECT 'sites', count(*) FROM sites
UNION ALL SELECT 'villages', count(*) FROM villages
UNION ALL SELECT 'work_items', count(*) FROM work_items
UNION ALL SELECT 'acceptances', count(*) FROM acceptances
UNION ALL SELECT 'hc_tasks', count(*) FROM hc_tasks
UNION ALL SELECT 'files', count(*) FROM stored_files
UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs;"
```

**Do the numbers look right?** They should be close to the live system. Compare:

```bash
docker compose exec db psql -U uep -d uep -c "SELECT count(*) FROM villages;"
```

Then check the most recent activity actually arrived:

```bash
docker exec uep-drill psql -U uep -d uep -c \
  "SELECT created_at, module, reason FROM audit_logs ORDER BY id DESC LIMIT 5;"
```

The newest entry should be from shortly before the backup ran. **If it is weeks
old, your backups have been silently failing** — and you have just found out
during a drill rather than during an emergency.

### 5. Clean up

```bash
docker rm -f uep-drill
```

That deletes the scratch database entirely. The live system was never involved.

### 6. Write down that you did it

Keep a note — in this file, in a calendar, anywhere findable:

```
Restore drills
--------------
2026-08-14  restored 2026-08-13 backup, 14,982 villages, newest audit entry 02:28. OK.
```

Then set the next reminder for six months out.

---

## Restoring for real

Only when the live database is genuinely wrong: a bad import, a mistaken bulk
change, corruption.

**Everything entered since the backup was taken will be lost.** Before starting,
be sure someone has decided that is acceptable, and tell users the system is
going down.

```bash
cd /path/to/USO-Platform
./scripts/restore.sh backups/daily/uep-2026-08-14_0230.dump
```

The script:

1. Checks that every uploaded file of that backup is there. If not, it stops
   and nothing is changed.
2. Shows what it is about to do and waits for you to type `replace`.
3. Takes a safety copy of the current database into `backups/pre-restore/`, so a
   restore you regret can itself be undone.
4. Stops the application so nothing writes mid-restore.
5. Restores the database, then puts the uploaded files back and checks each one.
6. Starts everything again and waits for the backend to report healthy.

If this server is lost, copy the `.dump.enc`, its `.files.enc` and the folder
`files/` from the other machine into one folder, set `BACKUP_KEY_FILE`, and give
the script the `.dump.enc`.

Afterwards, check in the application: sign in, open Reports → Acceptance
Dashboard and see whether the numbers match that date, open Admin → Audit Log
and confirm the newest entry is from around when the backup was taken.

If it was the wrong choice, restore the safety copy the same way.

---

## Uploads archives from before UEP-20

Until UEP-20 uploaded files lived in a Docker volume and were backed up as
`uep-uploads-<date>.tar.gz`. They now live in the database, so you only need
this section to bring files from such an archive (or from an old server's
uploads folder) into a database:

```bash
mkdir -p /tmp/old-uploads && tar xzf backups/daily/uep-uploads-YYYY-MM-DD_HHMM.tar.gz -C /tmp/old-uploads
docker compose run --rm -v /tmp/old-uploads:/old-uploads:ro backend   python -m app.scripts.migrate_uploads_to_db --upload-dir /old-uploads --dry-run
docker compose run --rm -v /tmp/old-uploads:/old-uploads:ro backend   python -m app.scripts.migrate_uploads_to_db --upload-dir /old-uploads
```

It checks every file's SHA-256 against its name, never deletes anything, is
safe to run twice, and ends with a report: files copied, already present, hash
mismatches, CPM workbooks linked to their import, and rows whose file is still
missing, per table. It exits non-zero while any row points at a missing file.

---

## When something goes wrong

**"the database does not answer"**
Start it: `docker compose up -d db`, wait ten seconds, run the backup again.

**The backup file is tiny, or the script reports `.suspect`**
`pg_dump` produced almost nothing. Check the database is really there:

```bash
docker compose exec db psql -U uep -d uep -c "SELECT count(*) FROM villages;"
```

If that errors, the problem is the database, not the backup. Do not delete
anything; the previous backups are still in `backups/daily/`.

**The cron job never runs**
Check the log first: `tail backups/backup.log`. If it is empty, cron is not
running the line — confirm the path in `crontab -e` is the real absolute path,
since cron starts in a different directory and with a much smaller `PATH` than
your shell.

**`docker compose` not found in the cron log**
cron's `PATH` is minimal. Use the full path in the crontab line — find it with
`which docker`, and make sure the `PATH=` line at the top of the crontab names
its folder.

**"… is not there. Is the share mounted?"**
The other machine's folder is not connected, so nothing was copied. Mount it
and run the backup again. The backup on this server was still made.

**"… uploaded files are not in backups/files"**
The restore stopped and nothing was changed. Use the encrypted copy instead: give
the script the `.dump.enc` on the other machine. A `pre-restore` safety copy
older than 3 months may have lost files that nothing else needed.

**"… damaged file(s) in …"**
They were copied again. If it happens twice, that disk is failing: replace it.

**The restore reported errors**
Some `pg_restore` messages are harmless. Check the application before assuming
the worst. The safety copy in `backups/pre-restore/` puts things back exactly as
they were.
