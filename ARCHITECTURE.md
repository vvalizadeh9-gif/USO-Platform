# UEP Architecture

Written for a competent engineer who has never seen this system. It explains the
domain in words before it explains any code, because almost every surprising
thing in this codebase is surprising only until you know what it is modelling.

Read this before changing behaviour. Several rules that look like bugs are
deliberate, and are marked where they appear.

---

## 1. The problem being solved

Iran's **Universal Service Obligation (USO)** programme requires rural villages
to be given telecommunications coverage. A programme office plans which villages
get connected, contractors build the sites, the network is tested, and the
regulator formally accepts the result.

UEP is the record of that process. Its job is to answer, at any moment:

- Which villages are we obliged to cover, and by which site?
- Is that site built and on the air?
- Does the network actually work there — and if not, whose problem is it?
- Has it been drive-tested?
- Has ICT accepted it? Has CRA accepted it? On what date?

That last question is why the system exists. **Acceptance dates carry
contractual consequences.** A date that is wrong by a day, or attributed to the
wrong person, is a commercial problem — which is why so much of this codebase is
about not losing or corrupting information.

### The vocabulary

| Term | Meaning |
|---|---|
| **CPM** | The master planning workbook, reissued monthly. The programme's source of truth for what exists. |
| **هدف** (*hadaf*) | "Target". A village that is genuinely part of the obligation. |
| **اقماری** (*eqmari*) | "Satellite". A village that is *not* part of the obligation. |
| **ICT** | Ministry of Information and Communications Technology — first acceptance authority. |
| **CRA** | Communications Regulatory Authority — second acceptance authority. |
| **Drive test (DT)** | Driving a route with measuring equipment to verify real-world coverage. |
| **Health check (HC)** | A per-site confirmation that each requested technology is working. |
| **On-air** | The site is live — launched either temporarily or permanently. |

---

## 2. The domain model

### Sites, villages, and work items

The three central tables, and the relationship between them is the thing to
understand first:

```
Province ──< Site ──< WorkItem ──< Village
                          │
                          ├──< HealthCheck / HcTask
                          ├──< Assignment
                          └──< DriveTest
```

- A **Site** is a physical installation. It has a site code, coordinates, and
  belongs to a province and a region.
- A **Village** is a settlement that a site serves. **One site usually serves
  several villages** — this is the normal case, not an edge case.
- A **WorkItem** sits between them, and is the unit almost everything else hangs
  off.

**Why a WorkItem exists at all**, which is the first thing that confuses people:
a single site can be built out in more than one *type* (`Macro`, `Micro`,
`Rooftop`), and each type is tracked separately through the whole lifecycle. So
the real unit of work is not the site, it is *(site, site type)*. That pair is
unique — enforced by the `uq_site_type` constraint — and it is what gets
assigned, health-checked, drive-tested and accepted.

**Acceptance is recorded per village, per technology.** A site serving four
villages with 2G, 3G and 4G produces twelve acceptance rows. That granularity is
required because ICT and CRA accept village-technology combinations, not sites.

### Where the numbers come from

Almost nothing is a stored counter. Dashboards compute from current state on
every request. `MonthlySnapshot` exists only to give month-over-month deltas a
fixed historical point to compare against — it is not the source of any current
figure.

---

## 3. The CPM import

An administrator uploads the monthly CPM workbook. This is the only way domain
data enters the system.

The workbook is parsed from memory, never written to disk. In the import's own
transaction its original bytes are kept forever in `stored_files`
(`retain = true`) and linked as `cpm_import_batches.source_sha256`; a rejected
file keeps nothing. An Admin can fetch it again with
`GET /admin/cpm/imports/{batch_id}/workbook` (API only).

### How the file is read

- Sheet name: **`CPM`**
- Header row: the **third** row (index 2)
- **Columns are read by position, not by name** — the map lives in
  `app/services/cpm_columns.py`

Reading by position is deliberate. The Persian headers vary in spelling and
spacing between monthly issues; positions do not. If the layout ever genuinely
changes, `cpm_columns.py` is the single file to edit.

### The هدف filter — the most important rule in the system

The classification column carries six distinct values. **Only the bare `هدف` is
imported.** Everything else is counted and dropped:

| Value | Meaning | Imported? |
|---|---|---|
| `هدف` | Target | **Yes** |
| `اقماری` | Satellite | No |
| `اقماری جهت بررسی پوشش` | Satellite, for coverage review | No |
| `هدف (Verbally)` | Target, agreed only verbally | No |
| `هدف  (Removed Verbally)` | Removed, verbally *(note: two spaces, as in the real file)* | No |
| `اقماری (Removed Verbally)` | Satellite, removed verbally | No |

The two `(Verbally)` variants of `هدف` used to be stored. They were excluded from
every KPI anyway, so all they did was inflate village counts and produce
spurious change requests. They are now rejected at the door.

Matching is tolerant of Persian typography — Arabic versus Persian letter forms
(`ي`/`ی`, `ك`/`ک`), zero-width joiners, and repeated whitespace are all
normalised — so a plainly-typed `هدف` matches however it was entered, while
anything with a parenthetical suffix does not.

> **Do not "fix" this filter.** It is the definition of the programme's scope.
> The count of skipped rows is recorded on every import batch, so nothing is
> silently lost.

### First import versus every import after

**The first import seeds.** Everything is created directly.

**Every later import validates.** Changes to significant fields are recorded as
`CpmChangeRequest` rows: the villages of a site, its type, its requested
technology, and that it is gone from the file. What happens next depends on how
far the site has come (`services/cpm_stage.py`, UEP-117):

- **Before on air** nothing was tested or sent, so the import accepts the
  request itself (`services/cpm_auto.py`): `Accepted`, `decided_by` null.
- **On air** an Admin or PM decides (`services/cpm_decisions.py`). On air means:
  UEP's stage or the file's stage says so, or the site has a drive test.

A later file withdraws what an earlier one asked about the sites it has
(`Archived`, `decided_by` null) and asks again with its own values.

What leaves UEP is marked (`villages.deleted_at`, `work_items.deleted_at`), not
deleted: letters, results and drive tests are there again when it returns.
`WorkItem.villages` leaves such villages out; a query on `Village` must filter
them itself.

A row with a type UEP does not have on that site is settled once the whole file
was read: when the old type is gone from the file the work item takes the new
type and keeps all it holds, otherwise the site has a second work item.

This exists because the CPM workbook is edited by many hands, and an accidental
edit that silently changed a site's technology would invalidate its health check
and its acceptance. So the file proposes, and where work exists a person
disposes.

**One category of data is re-applied on every import without asking:** the
ICT/CRA acceptance columns. This is intentional — it lets the acceptance record
be maintained by editing the workbook. A blank cell is ignored rather than
treated as a value, so an empty cell can never downgrade an approval that is
already recorded.

### The drive-test columns are seeded once, then owned by the app

Columns AV–AZ (contractor, status, problem category, assignment, date) are read
from the file on the **first** import only. After that the application owns them,
because they change through the app's own workflow. A later CPM file cannot
overwrite a drive-test result recorded in UEP.

### The site contractor is a master field

Column 31 (پیمانکار اجرایی سایت) is stored as `work_items.site_contractor_id`
(UEP-11), resolved with the same contractor-name matching as the DT
contractor (`CpmImportService._contractor`). Unlike column AV it is a master
field: every import sets it again. A blank cell leaves it alone, because a
site's rows repeat once per village and one blank row must not clear what
another set. Raw rows of earlier imports are not kept, so existing work items
pick it up on the next import.

### What each file changed (UEP-113)

`services/cpm_comparison/` compares every CPM file with the **file** before it,
never with UEP: a value that was corrected in UEP is not a change of the CPM.

| Module | Does |
|---|---|
| `sheet` | one workbook as sites and villages, values read by meaning (0 is blank, a Shamsi text and an Excel day are one day, letter forms and spaces do not count) |
| `compare` | two sheets, what differs; no database |
| `states` | what became of each difference in UEP: `taken`, `waiting`, `refused`, `kept`, `stays`, `outside`, `later`, `asked_again`, `unanswered` |
| `sites` | the changed sites by stage, put together from change rows and change requests |
| `meaning` | what taking a change means for the drive test, letters and counts, in words; no database |
| `store` | writes it, with the import and for the files kept before |
| `report` | reads it back for `/admin/cpm/comparisons…` and the Excel file |

`cpm_comparisons` has one row per file, `cpm_comparison_totals` its counts per
type **and province** (so a coordinator's totals are sums, not a second count),
`cpm_changes` one row per change, `cpm_comparison_sites` the stage of each
changed site that day and what the answer meant. All four name places by their CPM codes and
have no foreign key to a site, a village, an import or a change request.

- A "No Site ID" site whose village appears under a new site is that site with
  its ID; a village under another site moved. Neither is a loss and a gain.
- before + added - removed + moved_in - moved_out = now, for every type and
  province.
- A failed comparison never stops an import. It is logged, and the hourly job
  (`daily_jobs.compare_kept_cpm_files`) does it again, as it does the files
  imported before this existed.
- Answering a change request updates its lines (`store.answered`).
- A site is answered whole: the page sends the ids of its open requests, and
  the server refuses them all when the list has changed meanwhile.
- *Erase CPM data* keeps the history (`store.detach`); the next file is then
  compared with the last one before the erase. *Erase all data* removes it.

### Erasing CPM data

Admin → Data → *Erase CPM data* (`POST
/admin/cpm/wipe-data`, Admin only, exact confirmation phrase) deletes
everything derived from CPM so a fresh import can seed from scratch: sites,
work items, villages, acceptances and submissions, letters, health checks and
drive tests with their evidence, **Mojri tracker statuses and import runs**
(village ids are regenerated by the next import, so a surviving status would
attach to the wrong village), import history and monthly snapshots. What each
CPM file changed (above) is kept. Users, roles, contractors, provinces, regions, problem categories, monthly plans and
the audit log are kept.

Every wiped table is listed once, children before parents, in
`data_wipe.WIPE_ORDER`; the deletes are explicit rather than left to `ON DELETE
CASCADE`. Twice a new table referencing CPM data shipped without a line there
and the wipe failed its FK check on PostgreSQL, so `tests/test_data_wipe.py`
now holds `WIPE_ORDER` to the schema: it walks `Base.metadata` and fails if a
table with a foreign-key path to `sites` / `work_items` / `villages` is
missing, or if a table is deleted after one it references. Adding such a table
means adding it to `WIPE_ORDER`.

---

## 4. The health check lifecycle

This is the most intricate part of the system, and the part most worth
understanding before touching anything.

### The shape of it

```
        ┌────────────────────────────────────────────────┐
        │                   BASKET                       │
        │   on-air sites that need a health check        │
        └────────────────────────┬───────────────────────┘
                                 │  Coordinator or PM assigns
                                 │  a batch to a subcontractor
                                 ▼
                          HcAssignment
                                 │
                                 │  one HcTask per site
                                 ▼
   Stage 1  ─────────────────────────────────────────────────
   The subcontractor marks each requested technology
   Normal or NotNormal.  NotNormal requires a comment.
   Result computed:  all Normal → Ready,  any NotNormal → NotReady
                                 │
                                 ▼
   Stage 2  ─────────────────────────────────────────────────
   A Coordinator or PM validates the result.
        Ready     → needs no category.  Site leaves the loop.
        NotReady  → MUST be given one of four problem categories.
                                 │
                                 ▼
                          HcRemediation
                one owned fix, with a role and a deadline
                                 │
                                 │  the owning team does the work
                                 │  and closes the fix
                                 ▼
              all fixes closed → site returns to the BASKET
                        at round_no + 1
```

### Stage 1 and stage 2 do different jobs

The separation is the point, and it is a rule about accountability:

- **The subcontractor reports what they observed.** They may say a technology is
  not working, and must explain why in a comment. **They may not assign a problem
  category** — that would let the party being measured decide who is to blame.
- **The Coordinator or PM decides what it means.** They validate the result, and
  for a failure they choose the category, which determines the team that owns
  the fix.

A `NotReady` site cannot be validated without a category. That is enforced, not
conventional: it is what stops a failure from sitting unowned.

### The four problem categories

Each has an owning role and a service level:

| Category | Owning role | SLA |
|---|---|---|
| Temporary Power | CPG Power | 7 days |
| Project Responsibility | CPG Rollout PM (On-Site) | 7 days |
| MS Responsibility | Managed Service | 10 days |
| NWG Responsibility | NWG Planning | 14 days |

These are **seeded as data, not written into code**. An Admin can add a category,
point it at a role, and set its SLA, and the queue appears for that role with no
release required. Permission checks ask `Role.is_category_owner` rather than
comparing against a list of names, which is what makes a fifth category possible
without touching the code.

Seeding only fills in what is missing. If an Admin re-points a category at a
different role, that choice survives every restart.

### Re-routing

A team given a fix that is not theirs can **propose** moving it to a different
category. They cannot move it themselves. A PM or Admin approves or rejects the
proposal.

This is a deliberate friction. Letting owners reassign their own work freely
turns the queue into a hot potato and destroys the SLA record.

### The loop closes itself

Nobody re-adds a site to the pool by hand, and nobody removes one either. A
site's place in the loop is reported on its row (`hc_state`) rather than
deciding whether the row exists:

| `hc_state` | What it means | Assignable |
|---|---|---|
| `New` | Never health-checked | yes |
| `In health check` | Inside an open task, out with a subcontractor | **no** |
| `Awaiting triage` | Failed, and no PM has categorised it yet | yes |
| `Fix in progress` | At least one resulting fix is still open | yes |
| `Ready for re-check` | Every fix closed; back for the next round | yes |
| `Health check passed` | Passed, and waiting on its drive test | yes |

Only an open check blocks a new assignment, because that is the one case
`create_assignment` refuses (409). The rest are judgements a Coordinator is
allowed to make, so the screen states them and lets them decide.

When the last fix closes, the site reads `Ready for re-check` at the next round
number, carrying a summary of why it came back. A site that passes stays in the
pool — it is still on-air and still owes a drive test — but reads
`Health check passed`.

**Round 3 and beyond is treated as an exception** and surfaced to the PM — a site
failing three times means something is wrong that the loop is not fixing.

### What is in the pool

The pool is **every on-air site whose drive test is not `Done`**. That is the
whole definition, and the pool quantity is the length of that list:

- On-air means the last completed stage is `راه_اندازی_موقت` (temporary launch)
  or `راه_اندازی_دائم` (permanent launch). Anything else — `طراحی` (design), for
  instance — is not.
- A drive-test status of `Done` excludes the site, and nothing else does.
  `Ongoing`, `Problematic` and blank all stay.

`Ongoing` used to exclude a site too, on the reading that a site already with a
drive-test contractor was somebody else's problem. That made the figure smaller
than the thing it is labelled with by however many sites the last import marked
`Ongoing`. The nav badge uses `pool_assignable` instead (what a PM can act on
now), and the Action Center's "Assign sites" ticket counts the pool's
"Ready to assign" filter (never checked, or due a re-check), because those
two ask "what needs me", not "how much is there".

---

## 5. Drive test and acceptance

### Drive test

A PM assigns a work item to a drive-test contractor. The contractor either
submits a result or returns it to the coordinator with a reason. A submitted
result is reviewed by a Coordinator or the PM.

The lifecycle is **HC → DT → Acceptance** (UEP-34). A submission is the
drive-test date (typed or picked, Gregorian; not in the future in
Asia/Tehran, not before on air), what changed when the site was sent back, and
one passed report for each village.

**A contractor uploads one ZIP per site** (UEP-109, `services/dt_site_zip`):
`Site ID/ICT/<village ID_name>/{Log file, KML, Report}`, up to
`MAX_SITE_ZIP_MB`; an `MTN` folder is left out.
A RAR with the same folders is accepted too (UEP-111).

* A RAR is known by its first bytes, read with libarchive straight from the
  held parts, and only its `ICT` entries are rewritten as a ZIP
  (`services/dt_rar`). That ZIP may be 1.2 times the limit, so two workers fit
  on `/tmp`. libarchive was chosen over `unrar` (not free software) and `unar`
  (a much larger image, one process per call). Password-protected and split
  RARs are refused.

* The browser sends it in parts of 8 MB
  (`POST /work-items/{id}/site-zip/parts`), held as unreferenced files, so a
  lost connection costs one part and no body is near the Ingress limit.
  `POST /work-items/{id}/site-zip` puts them together on `/tmp`, one ZIP at a
  time in each worker.
* Each village's folder is checked and becomes its own ZIP (`ict/<folder>/…`).
  All villages pass, or nothing is kept. From there on it is the same
  `drive_test_reports` row as a single village's report.
* Each village ZIP is read whole when stored and when packed for ICT. A site
  of one village can be 250 MB in one row: moving files out of PostgreSQL is
  the next step if sites grow.

**Every report passes Resolution 283 first** (UEP-85). A single village's
report can still be sent on its own (staff forms):

* `PUT /work-items/{id}/villages/{village_id}/report` reads one file (Excel, or
  the SSV ZIP that has it, up to `MAX_REPORT_MB`), and
  `services/dt_report_check` compares it with the limits. Each worker checks one
  at a time, because a file is held in memory. The village ID in the report has
  to be the village's own.
* A green report waits in `drive_test_reports`, one per village; a red one is
  answered with its values and not kept. One uploaded before the site's present
  assignment does not count.
* `dt_ssv.report_villages` says which villages need one: the targets, one per
  village code, or all when the site has no target. The queue, the Explorer
  record and the server's own rule read it, so they cannot disagree.
* Sending moves the reports to `drive_test_evidence` with their result in
  `report_check` (null on reports sent before this). A site sent back keeps the
  ones that passed. `GET /drive-tests/{id}/result.xlsx` is the result as Excel.

The result is drawn by the web component `<uep-report-route>`
(`frontend/src/components/report-check/`): `reportRoute.js`, its rings on a
canvas in `rings.js`, its styles in `reportRoute.css.js` and all its texts in
`reportRouteWords.js`. `useReportUploads` holds the uploads of a page.

**Acceptance starts at approval, not at submission.** In the approval's own
transaction, `services/drive_test_completion.complete_drive_test`:

* marks the site DT Done with the drive test's date;
* sets `work_items.dt_sc_contractor_id` to the contractor of the assignment
  that was active when the drive test was submitted (old and new values in the
  audit log). With no such assignment (the PM submitted, or the contractor had
  handed the site back) the contractor is left as it was, never guessed;
* creates every eligible village's missing ICT and CRA case with the case code
  (§5k), and is safe to run twice.

Sending a drive test back changes nothing in acceptance. **The drive-test
contractor owns the Waiting cases** (§5k, "Whose basket"). A later CPM import
never touches the drive-test fields of a site the app has written.

A one-time repair fixes sites approved in the app before this
(`services/drive_test_repair`), run by `migrate_with_lock` after the
migrations: data only, reversible from the audit log (downgrade of
`a6d3f1b8c724`), and it logs its counts.

Work-item stages through this flow: `New` → `Ready for Assignment` → `Assigned`
→ `DT Submitted` → `Coordinator Approved`, with `Returned by Contractor` and
`Problematic` as branches. The current stage is **computed** from the underlying
records rather than stored as a field that could drift out of step with them.

### The four states on the Drive Test dashboard

Every on-air site is in exactly one of these, and each one is read off the DT
status column through the same normaliser (`services/drive_test_analytics.py`,
which the drill-through site list imports rather than re-implementing):

| State | Definition |
|---|---|
| **DT Done** | `dt_status == 'Done'` |
| **Ongoing** | `dt_status == 'Ongoing'` — a drive test under way |
| **Problematic** | `dt_status == 'Problematic'`, **or** the in-app health check flagged it (`current_stage == 'Problematic'`); wins where both apply |
| **Not started** | none of the above — in practice a blank DT status |

**Remaining** stays on-air minus done, and is the sum of the other three.

The one case where a site lands in two of them is a CPM `Done` status sitting
over an in-app Not-Ready health check. That predates this split and is what
`MonthlySnapshot.flow_ongoing_adjustment` exists to keep visible rather than
absorb.

Ongoing used to be defined by negation — "not Done and not Problematic" —
which swept every on-air site with a *blank* DT status into it. A blank column
is a drive test nobody has started, not one in flight, so the card, the
contractor scorecard and every ongoing breakdown reported the untouched
backlog as work in progress. `Not started` is that population, named.

One consequence worth knowing: nothing in the platform writes `Ongoing`. The
column is seeded by the CPM import and only ever written to `Done` again, by
drive-test approval. So a site assigned to a contractor **inside the app**
stays `Not started` until an import says otherwise.

### Contractors never read snapshot aggregates (UEP-37)

`MonthlySnapshot` has a province but no contractor, so any figure read from it
counts every company's sites. For a contractor:

* `GET /drive-test/trend` returns no `months`, and `latest_flows` is counted
  live from their own sites (`DriveTestAnalytics.assignment_ledger`):
  Start + New assignments - Drive tests done - Moved away = Today.
* `GET /drive-test/overview` has no deltas and offers only the provinces their
  sites are in. Other companies' names become one "Other contractors" row.
* `GET /drive-test/plan-delivery` has no contractor counts and no programme
  average; `GET /kpi/area` has no national rates.
* The deprecated `/kpi/summary`, `/kpi/export.xlsx` and `/kpi/export.pdf` are
  a 403.

`tests/test_uep37_contractor_scope.py` reads every Insights endpoint and
export, adds another contractor's sites, and requires that nothing changed. A
new endpoint belongs in its list.

### Acceptance

Acceptance is the approval of finished drive-test work, so a site whose drive
test is not Done cannot be submitted at all. It is recorded per village and per
technology, by two independent authorities:

```
Village + Technology
        │
        ├── ICT status:  Pending → Approved / Rejected   (+ date, letter, comment)
        │
        └── CRA status:  Pending → Approved / Rejected   (+ date, letter, comment)
```

ICT (the province office) and CRA (the region office) are separate authorities
and are tracked separately. A village-technology can be ICT-approved and still
awaiting CRA. Only these two stages are recorded today; the upstream ones
(ICT HQ, CRA Setad) are deliberately left out until they are needed, and
`authority` is stored as a value rather than a column so adding them later is a
data change, not a migration.

#### How a verdict is reached

Nothing a contractor types reaches the `acceptances` table directly. A
contractor's filing is a *claim*; a coordinator or PM turns it into a *fact*:

```
contractor                        coordinator or PM
   files a letter    →    confirms           →   acceptances
  (per-tech results        or returns it            (the record)
   + scanned letter)       with a reason  →  contractor files round 2

coordinator or PM
   saves a letter    →   recorded decided at once   →   acceptances
  (a letter they received themselves; reviewed_by = them, audited)
```

The second path is the one sanctioned exception to "someone else agrees"
(`acceptance_workflow.record_decided`, see §6): a coordinator or PM entering
a letter the office sent *them* has no one else to confirm it, and the letter
is the evidence. It never lets anyone confirm their own *pending* filing --
`review()` still refuses that.

Every round is kept. A village rejected, fixed and re-submitted has both rounds
on the record, with who decided each and why — `acceptance_submissions`,
`acceptance_submission_techs` and `acceptance_evidence` hold that history, and
the status the dashboard counts is derived from it rather than typed over it.

#### Two surfaces: reading and doing

Acceptance is read by one set of people and worked by another, so it is two
screens rather than one page of tabs:

```
Reports
  ├─ DT Dashboard          how far the drive-test programme has got
  └─ Acceptance Dashboard  where ICT and CRA approval stands, by province

My Work                    where letters are actually filed and validated
```

**Reports → Acceptance Dashboard** (`/reports/acceptance`, served by
`/acceptance/overview` and `/acceptance/progress`) is the read surface. It
computes from current state on every request and writes nothing. See
"The Acceptance Dashboard" below.

**My Work** (`/my-work`) is the work surface; see "My Work" below.

#### The Acceptance Dashboard

The page answers two questions for a PM: *am I on plan month by month, and
what happened in a given month?* It has one tab per **stream**:

| Tab (`?tab=`) | Counts | Plan stream |
|---|---|---|
| Fully accepted (`village`) | villages **fully accepted** (ICT and CRA both approved) | `ACCEPTANCE` |
| ICT (`ict`) | villages approved by ICT, whatever CRA has said | `ICT` |
| CRA (`cra`) | villages approved by CRA, whatever ICT has said | `CRA` |

Since UEP-07 the page is the **Acceptance app's first rail page** (Dashboard,
with a divider, like Drive test's) as well as Insights → Acceptance dashboard,
and wears the Drive test dashboard's look (`.dt-page acc-page`). All data is
the accent on every tab; ICT and CRA show only an 8px authority dot on their
tab. Each tab is a KPI strip (four equal tiles), one Shamsi year's chart
(`?year=`, Farvardin to Esfand, with the year plan track) and the PIP card for
one month (`?month=`). Two reads feed the whole page, and each card loads,
fails and retries on its own:

- `GET /acceptance/overview` -- the KPI band. Unchanged apart from an
  optional `province_id`, so the page-wide scope picker narrows the band and
  the chart alike.
- `GET /acceptance/progress?year=1405&province_id&contractor_id` -- the chart
  and the PIP card, **all three streams at once**, so a tab switch never
  refetches (`services/acceptance_progress.py`, response
  `schemas.AcceptanceProgress`). With `year`, that Shamsi year's twelve
  months; a month after the running one carries its plans, `approved` and
  `approved_cumulative` `null`, and `is_future: true`. `years` lists every
  year with a dated approval or a plan the caller may see, plus the current
  year, newest first (the year dropdown). Without `year` the window is the
  last `months` months, as before (the export and older callers). `GET /acceptance/progress/export` is the
  same payload as a workbook, one sheet per stream.

**Two plans, and what they are called.** The **Internal PIP** is the PM's own
monthly number for the team (`AcceptanceMonthlyTarget`, the sum of the
coordinators' PIPs set on Monthly Plan, formerly "MTN internal target"). The **Contractor PIP** is the contractors'
approved PIPs in force (`ContractorMonthlyPlan`): every contractor's summed,
or one contractor's when the page is narrowed to it. A contractor reads its
own as "Your PIP" and never sees the Internal PIP.

**The progress payload's rules.**

- `approved` is the villages that cleared the stream in that Shamsi month,
  attributed by `acceptance_plan.approval_period` -- the one month rule the
  older trend and the scorecards use too (the authority's verdict date; for
  Village the later of the two).
- **Undated approvals are an opening balance.** A village approved without a
  verdict date has no month. It is counted in every month's
  `approved_cumulative` from the first month of the window, and in no month's
  `approved`. That is what makes the last month's running total equal the
  overview's approved figure (`villages_both_approved`, `total_ict_approval`,
  `total_cra_approval`) for the same scope -- a test holds it.
- Plans are monthly amounts. **Every plan field is `null`, never 0**, when no
  plan exists for that month and stream; all of them when the page is
  narrowed to a province (`plans_available: false`, plans are programme-wide);
  and the `internal_*` pair for a contractor, or staff narrowed to one
  contractor (`internal_visible: false`). A contractor's `contractor_id` is
  always its own company, whatever it sends.
- Cumulative plans are anchored on actuals (`acceptance_plan.cumulative_plan`):
  what was actually approved before the first planned month, plus each
  month's plan. They are `null` wherever the monthly plan is.
- The universe is the overview's: `acceptance_plan.load_scoped_villages`,
  DT done and pure هدف, loaded once and bucketed for all three streams in one
  pass -- no per-month queries.

The PIP card's and the year track's arithmetic (due by today, pace, what is
left, per day) is in
`pages/reports/acceptance/model.js`, from the server's `today` (day of month
and its length -- the browser does no calendar arithmetic).

Every figure opens the sites behind it. `GET /acceptance/sites` takes an
optional `authority=ICT|CRA`, which gives the approved, remaining, rejected and
waiting (`remained`) metrics that authority's reading, so the ICT and CRA
cards open lists that add up to exactly their figures.

Not on this page, on purpose: per-owner and per-contractor performance (Roles
Performance), and every breakdown the old page carried (see CHANGELOG.md).

`GET /acceptance/trends` is **deprecated**: nothing in this codebase reads it
since the dashboard moved to `/progress`. It is kept for any outside reader.

#### Plan streams: DT, ACCEPTANCE, ICT, CRA

`ContractorMonthlyPlan` (a contractor's PIP) and `AcceptanceMonthlyTarget`
(the Internal PIP) share one set of streams, `models/monthly_plan.PLAN_STREAMS`:
`DT` (drive tests), `ACCEPTANCE` (villages fully accepted), `ICT` and `CRA`
(villages approved by that authority). `stream` is a plain `VARCHAR(20)` on
both tables with no CHECK constraint or enum, so adding `ICT` and `CRA` needed
no migration -- the validators are the tuple and the `PlanStream` request type.
Existing rows are untouched and there is no backfill: months before the new
streams simply have no ICT or CRA plan. Versioning (`version`, `is_current`,
append on every change) is identical for every stream.

Monthly Plan gives PIPs for DT, ICT and CRA (§5h). ACCEPTANCE is no longer
planned there; its old rows stay and are still read. A contractor never reads
an Internal PIP.

#### Where a village stands, and the cache underneath it

`villages.ict_status` and `cra_status` hold one of **Approved / Rejected /
Returned / Pending / NotFiled** per authority. That is a wider vocabulary than
the three verdicts, deliberately: a verdict answers *what has been decided*, and
the queue has to answer *whose move is it*. A village rejected by ICT and
already re-filed has the same verdict as one nobody has touched since the
rejection, but only the second is work for the contractor.

**Both columns are a cache, not a fact.** The truth is derived from
`acceptances` and `acceptance_submissions` by
`acceptance_workflow.authority_status()`; the columns exist only so the queue
can filter, group, sort and count in SQL rather than loading four hundred
acceptance graphs to answer "how many need attention". They are written through
in the same transaction as every state change that could alter them — including
the two paths that change an acceptance without a submission behind it (a
coordinator's per-technology correction, and a stale acceptance cell in a CPM
re-import). If they are ever suspected of drift, the fix is to recompute them
from the submissions, never to read them as the record.

A village rolls up from its two authorities the same way a site rolls up from
its villages: **Closed** when both are approved, **Partial** when one is, **Open**
when neither is.

#### Every number opens the list it counted

The Acceptance Dashboard counts its own universe -- DT done and هدف, whether
or not the site is on air. A figure that links into My Work passes
`scope=universe`, so the list holds exactly the villages the figure counted;
the sidebar opens `scope=remaining` (§ My Work). Under `scope=universe` an
**All** tab appears for every role, because a fully approved village is in no
other tab. The Action Center's ICT and CRA tickets each link to one tab
narrowed to one authority, for example `/my-work?authority=ICT&tab=not_filed`
(§ 5e).

#### The three rules that look wrong and are not

1. **Only the technologies CPM requested may be answered.** A 3G/4G site never
   shows a 2G box, and the server refuses one if it arrives anyway.
2. **One rejected technology rejects the whole village.** A village approved for
   3G and rejected for 4G is a rejected village, not a partly approved one.
3. **A village is finished only when ICT *and* CRA have both approved every
   requested technology.** ICT alone is not acceptance.

A site rolls up from its villages: **Closed** when all are approved,
**Partial** when some are, **Open** when none are.

> **Acceptance counting does not deduplicate.** Every site/village row is
> counted. This looks like a bug and is not — the obligation is per village, so
> two villages served by one site are two acceptances. Do not "optimise" this.

#### Letters, evidence, and dates

Submission is per village, even though one ICT letter routinely covers a
hundred villages — the letter number is a field on each submission rather than a
shared entity, because each village is judged on its own.

Filing them one at a time is still a hundred identical forms, so
`POST /acceptance/letters` takes one authority, one letter number, one date and
one scan for 1-500 villages, each with its own per-technology claims, and
writes one round per village (`services/acceptance_letters.py`). It is
all-or-nothing: every village goes through `flow.submit()` (or
`record_decided()`), every failure is collected, and if there is any the
transaction rolls back and the response names each village and field that
failed. A partly-filed letter would leave the submitter with no way to tell
which villages went in. The villages are row-locked in id order first, so two
letters filed at once cannot both take the same round number.

The scan is uploaded once, before the letter, by `POST /acceptance/scans`,
which stores the file and returns a signed `scan_id`
(`services/scan_tokens.py`: HMAC over the stored file's facts, valid 24
hours, usable only by its uploader). Only the file is written at upload; no
evidence row exists until the letter is filed, and an upload that is never used
leaves one content-addressed file behind, which `reclaim_uploads` removes after
7 days.

Evidence is **content-addressed**: a file is stored under the SHA-256 of its
contents, so that one letter scanned once and attached to a hundred villages is
one stored file and a hundred rows. The corollary is that deleting an evidence
row must never delete the file. Uploads are type-checked by magic bytes, not by
extension.

**Uploaded files live in PostgreSQL (UEP-20).** `stored_files` holds one row
per distinct file: `sha256` (primary key), `extension`, `size_bytes`, `content`
(BYTEA, moved out of line by TOAST) and `retain` (true for CPM workbooks, kept
forever). The application keeps no state of its own and mounts no volume; it
runs with a read-only root filesystem, `/tmp` excepted for request-lifetime
spooling. A backup is a dump without these rows plus each file copied once, by
its SHA-256 (UEP-95, `scripts/backup-lib.sh`): content never changes for a given
digest, and a nightly copy of every report would be hundreds of GB. The dump's
`.files` list names the files it needs, and a restore refuses to start without
all of them.

* A separate table, not a column on the evidence tables, so lists and
  dashboards that read evidence rows never drag file bytes along.
* No foreign key from the referencing rows: a scan is stored before anything
  references it, and older rows predate the table.
* BYTEA, not large objects: large objects need extra permissions, are not
  removed with their row, and complicate backup and restore; at a 20 MB cap
  BYTEA is the simpler choice.
* The referencing rows keep `stored_path` (`acceptance/aa/bb/<sha256>.<ext>`)
  for its extension, so old and new rows look identical and a rollback is
  possible. `evidence_store.read(db, stored_path)` reads by the digest in it.
* `evidence_store.store(db, ...)` writes inside the caller's transaction (a
  rolled-back filing leaves no file) with one `INSERT ... ON CONFLICT`: a new
  file is inserted, an existing one only has `updated_at` touched, which also
  locks it against the cleanup job until the filing commits.
* **`evidence_store.FILE_REFERENCES`** is the one list of columns that point
  at a stored file: acceptance evidence, drive-test evidence, MTN submission
  letters, CPM import batches. `reclaim_uploads`, `migrate_uploads_to_db` and
  the reference checks read it; `tests/test_file_references_complete.py` fails
  if a model gains a `stored_path` or `*sha256` column that is not in it.
* `reclaim_uploads` (manual; RUNBOOK.md) deletes a file only when it is not
  retained, referenced by no column in that list, and older than 7 days.
* `migrate_uploads_to_db --upload-dir PATH` copies an old uploads folder in,
  once, verifying each hash (BACKUP-RUNBOOK.md).
* The database login must be able to create tables (owner of the database, or
  CREATE on schema `public`), because migrations run at start-up. Without it
  `alembic upgrade head` stops with one readable line saying so
  (`core/db_permissions.py`).

Letter dates are entered and displayed in Shamsi and stored Gregorian; the
conversion lives only in `core/jalali.py`, never in the browser.

#### My Work

`/my-work`, the acceptance work surface. The API contract is
`docs/design/my-work-api.md`; this is how it is put together.

**Who sees which villages.** Rows are villages, never sites. Two scopes, each
a Python rule with a SQL twin held to it by a test (`services/my_work_scope.py`):

| Scope | Villages | Opened from |
|---|---|---|
| `remaining` (default) | DT done, **on air**, هدف, ICT or CRA not approved | the sidebar |
| `universe` | the Acceptance Dashboard's universe: DT done, هدف | a dashboard figure |

On air is `cpm_columns.is_onair_stage`, applied in SQL as `kpi.onair_values`
does -- the distinct `last_stage` values are read and the Python rule picks
them -- so the two cannot drift. Row visibility is `apply_work_item_scope`
underneath: a contractor sees their own villages, a coordinator their granted
provinces, a PM everything. Admin is refused (it does no operational work);
Regional Manager and Viewer get the coordinator view, read-only.

**One vocabulary** (`services/my_work_status.py`). Each village has two
independent sides, ICT and CRA, each in one of five statuses, read from the
cached `villages.ict_status` / `cra_status` (which keep their stored words):

| Status | Stored | Whose move |
|---|---|---|
| waiting | `NotFiled` | contractor |
| filled | `Pending` | coordinator / PM |
| returned | `Returned` | contractor |
| rejected | `Rejected` | contractor |
| approved | `Approved` | nobody |

The tabs are one table there, from which both the Python check and the SQL
predicate are built: **New letter needed** = any side rejected; else
**Returned** = any side returned; else **Not filed** = any side waiting;
**Your move** = those three together; **With coordinator / To check** = any
side filled. They are **not** a partition: a village with ICT filled and CRA
waiting is in both. The browser never derives a tab; the server sends each
row's side statuses and the counts. The pages of today read the case instead
(§5k); this vocabulary serves the API and Explorer.

**One query** (`services/my_work_query.py`). `base_select` is the whole
population (visibility, scope, search). The rows are it plus the tab
predicate; the tab counts and the PageBar totals are `count(*) FILTER` over
the very same select. The sidebar badge is `GET /my-work?limit=0` -- the
first tab's count, "Your move" or "To check" -- so a badge, a tab and its list
can never disagree. Pagination is an opaque cursor bound to its filters.

**Rounds and carry-over** (`services/acceptance_rounds.py`). Every filing is
a round per village per authority, numbered 1, 2, 3, and never changed once
decided. A returned or rejected side is filed again as the next round. When
a round was partly rejected, the next one claims **only the technologies
still to file** (`acceptance_workflow.techs_to_file`, read from the
`acceptances` projection so a seeded approval counts too); the approved ones
carry over with their original approval and date. Claiming a carried tech
again is refused (`tech_carried`).

**Filing and deciding.** ICT and CRA are filed and sent separately -- one
authority per request, and nothing in the path touches the other side. A
contractor's letter creates pending rounds; a coordinator's or PM's is
recorded decided (`record_decided`). A coordinator or PM decides a contractor's
pending round with `POST /letters/review`: Confirm (approved if every claim
was, otherwise rejected with the contractor's reasons), Return (a reason is
required and is shown to the contractor), or Confirm all on the letter -- the
pending rounds on the same authority and letter number in the viewer's scope,
not filed by the viewer (`confirmable_on_letter`, which is also what the
"Confirm all N" count is read from). An approved side is locked here;
corrections go through an admin path.

**Undo** holds every send and decision in the browser for six seconds
(`pages/acceptance/useDeferredSend.js`) and sends it only then; Undo simply never
sends. Nothing decided ever has to be rolled back. A held send is never
dropped: closing the tab sends it at once with `fetch(..., { keepalive })`,
and leaving the page or dismissing the toast sends it immediately. While a
send is held the row and card show the outcome it will have.

**Digits.** Shamsi dates and letter numbers are shown in Persian digits and
stored, validated and sent in Latin ones. `core/digits.py` and
`lib/persianDigits.js` are the two readers and share their test vectors
(`lib/digitVectors.json`); the server normalises again, because "Confirm all
on this letter" matches on the letter number.

**Retired.** The old workspace's endpoints (`GET /villages`,
`/villages/bucket-counts`, `POST /villages/{id}/submissions`,
`/submissions/bulk`, the per-submission update, withdraw, review and evidence
routes) answer with `Deprecation: true` for one release and are then removed.
`GET /villages/{id}` keeps its old fields beside the new ones for the same
release.

#### The CPM workbook is no longer the source of acceptance

The several thousand historical verdicts were seeded from the workbook's
acceptance columns on the first import. From this release the app is the system
of record and the monthly file carries no acceptance data, so those columns are
blank and the importer does nothing with them. Should a stale cell ever appear
in a future file, `acceptances.ict_source` / `cra_source` mark verdicts decided
in the app and the importer will not overwrite them.

Two CPM acceptance columns are still read (UEP-64). The ICT Status / CRA
Status text (BA, BI) is kept on the village (`cpm_ict_status`, `cpm_cra_status`)
and only labels a not-approved village in Status when UEP has no reason of its
own; it never decides whether a village is approved. The letter dates (BG, BO)
date a CPM approval that has no date yet, only within the last
`LETTER_DATE_MONTHS` Shamsi months, so the monthly charts show recent months
and older approvals stay in the opening balance.

---

## 5b. Roles Performance

The reporting page about **people**, at `/reports/kpi` (sidebar: "Roles
Performance", one item). It replaced the single-scope KPI & Performance page
in 1405. Since UEP-09 it answers two questions, one tab each:

| Question | Tab |
|---|---|
| Who did what, by day, week or month? | **Activity** (everyone, UEP-43b, UEP-78) |
| Where does everything stand right now, and why isn't the rest done? | **Status** (everyone, UEP-43a) |
| What happened in a month, and who does it belong to? | **Month** (PM, Viewer) |
| Where do things stand today, against national? | **Area** (PM, Viewer) / **My area** (everyone else) |

**Map** is the Insights Map page (`pages/insights/map/`), served by `/gaps/map`. The Performance and Compare tabs were removed in UEP-09,
with the per-person monthly trend and the UEP activity measures (filings,
validations, response times); old `/reports/kpi/performance` and `/compare`
links land on the role's first tab with `?lens=&key=` kept.

| Role | Tabs, in order | Lands on |
|---|---|---|
| PM | Activity · Status · Ranking · Month · Area · Map | Month |
| Viewer | Activity · Status · Ranking · Month · Area · Map (read-only) | Month |
| Regional Manager | Activity · Status · Ranking · My area · Map | My area |
| Coordinator | Activity · Status · Ranking · My area · Map | My area |
| Contractor | Activity · Status · Ranking · My area · Map | My area |
| Admin | none: 403 on every route | n/a |

Both tabs share one layout: a **measure list** on the left (`MeasureList.jsx`,
the selection in `?measure=`) and a breakdown of the selected measure on the
right. Month splits it three ways side by side (contractors, regional
managers, coordinators), each column adding up to the total, from one
`GET /kpi/month?by=owners`. Area ranks every member of a breakdown by its gap
to national with `RankBar.jsx` (grey to the lower of rate and national, the
difference cobalt when ahead and red stripes when behind), from
`GET /kpi/area`, whose rows carry all five measures. Month shows no
comparison with the previous month; the payload still has it, for the export.

### The mapping is master data

`province_mapping` records who owns a province over a period of time: its CRA
region, PSO coordinator and regional manager, valid over the half-open interval
`[effective_from, effective_to)`. A reassignment closes the open row on the
day the new one starts, so nothing is ever owned twice or by nobody. A partial
unique index enforces one open row per province.

It sits **beside** `provinces.coordinator_user_id` / `regional_manager_user_id`,
not instead of them. Those are Admin's, carry no CRA region and no history,
and only this table decides this page. `users.kpi_person_name` says which
person in it an account is; contractors use `users.contractor_id`. An
unlinked account is refused with a message saying so.

### Coordinators are assigned per CRA region, and their stores are kept in sync (UEP-17)

A coordinator owns whole CRA regions, never single provinces. The province →
region link (`province_mapping.cra_region`, seeded from
`core/province_directory.py`) is fixed: 9 regions, 31 provinces. Three
existing places record who coordinates a province, and each screen keeps
reading the one it always read:

| Store | Read by |
|---|---|
| `provinces.coordinator_user_id` | Acceptance dashboard's coordinator filter, the Action Center's owner names, `/reference/coordinators` |
| `province_mapping.pso_coordinator` (open rows, the account's `kpi_person_name`) | Roles Performance and Lifecycle Gaps, through `kpi.resolve_scope` |
| the coordinator's province grants (`user_province_access`) | Home and Acceptance Validation, through `services/visibility` |

`services/province_assignment.py` is the **only writer** of a coordinator for
all three, and writes them in one transaction (Admin → People → Provinces,
`PUT /admin/province-assignments`). It locks the provinces' rows, checks the
client's `expected_coordinator_user_id` (409 when stale), then for each changed
province (UEP-84; one CRA region may have several coordinators) sets `coordinator_user_id`, corrects `pso_coordinator` in place on the
open rows (`kpi_mapping.correct`: no new effective-dated row, so past months
move to the new coordinator too, as agreed), and moves the province grant from
every other coordinator account to the new one. The provinces given on a
coordinator's own user form go through the same service. Visibility
follows on the next request; nothing is cached across a commit.

Nothing else may set a coordinator. `PUT /admin/provinces/{id}/assignment`
and the KPI mapping's `PUT /kpi/mapping/{id}` and
`POST /kpi/mapping/{id}/reassign` answer 422 *Coordinators are
assigned in Province assignments* for any coordinator other than the province's;
regional managers are handled there as before. A coordinator is chosen as an
account: one with no `kpi_person_name` yet is given its full name (from Users &
roles) on its first province, in the same transaction and audit-logged, so a new
account needs no separate linking step. Two coordinator accounts may not share
a name (422).

`province_assignment_history` keeps one row per province per change, grouped by
`change_id`, for the page's History and Revert (a revert is a new change).
Every write is also in the audit log (module `Admin`, entity
`ProvinceCoordinator`). Migration `a3c9e6f1d274` made the stores agree where
they had drifted (majority across both stores, ties to `province_mapping`),
printed each fix, and wrote one `System` history entry.

### One definitions module

Every measure is defined once, in `services/performance/definitions.py`, and
every tab and every export reads it. No tab computes a measure its own way;
that is how two screens start disagreeing about the same number.

| Measure | Unit | Dated by | Recorded from |
|---|---|---|---|
| On air | sites, villages | the site's CPM launch date (`launch_date_gregorian`, else the parsed `launch_date_shamsi`); failing both, `lifecycle_status_history.first_seen_at`. A village inherits its site's date. | wherever a date exists |
| DT done | sites, villages | `work_items.dt_date_gregorian` (CPM) | wherever a date exists |
| ICT approved | villages | `reviewed_at` of the validated submission that made the village's last requested technology ICT-approved | Mehr 1405 |
| CRA approved | villages | the same, for CRA | Mehr 1405 |
| Fully approved | villages | the later of the two | Mehr 1405 |
| Became full config | sites | `hc_tasks.reviewed_at` of a confirmed `Ready` that follows anything but `Ready`: confirmation, not submission | Mehr 1405 |
| Fell back | sites | `reviewed_at` of a confirmed `NotReady` whose previous confirmed result was `Ready` | Mehr 1405 |
| Problematic, new / resolved | sites | the transitions in `drive_test_analytics.problem_events()` | Mehr 1405 |
| Problematic basket | sites | `is_problematic()` today: a balance, not a flow | n/a |
| Remaining | villages | not yet approved by **both** ICT and CRA | n/a |

Some notes on the table:

* **Approval is when UEP records it.** A village counts as approved when a PM
  or coordinator validates someone else's filing, or files and decides it
  themselves (`record_decided`). Both set `reviewed_at`. The letter date is
  typed in and can be backdated, so using it would let a late filing change a
  closed month.
* **On air uses the launch date, not "first import seen on air".** The launch
  date gives real history today. A history table that starts at deploy would
  read "Not recorded" for all of Mehr. A site with neither date is counted in
  no month, and the payload says how many such sites there are.
* **Problematic flows come from dated per-site events, not
  `MonthlySnapshot`.** The snapshot is one row per province per month,
  refreshed on login. It cannot be cut at a day of the month, split by
  contractor, or split by who owned a province mid-month. `problem_events()`
  is the function the snapshot itself is built on, so both readings share
  one definition. The snapshot stays as an independent cross-check.
* **Before Mehr 1405, approvals and the HC/problematic flows have no
  trustworthy dates.** Those months return `null` with `recorded: false`,
  never `0`. "Nothing happened" and "nobody wrote it down" are different
  facts.

**Rates.** On air % and DT done % divide by the scope's villages (or sites).
ICT % and CRA % divide by **DT-done villages**, because a village whose drive
test is unfinished was never eligible for acceptance. Fully accepted % divides
by villages in scope.

**Low sample.** Fewer than `LOW_SAMPLE_DT_DONE` (10) DT-done villages means the
row is "Not compared": shown in grey, with no bar and no gap, sorted last.

**National** is always the whole country, weighted: the sum of numerators over
the sum of denominators. Area's gap is the row's rate minus national, in whole
points.

**Default month.** `month.default_month` is the last closed month, or the
running month while the last closed month is before `RECORDED_FROM`.

### Months, and the same-day comparison

All months are Shamsi, bucketed with `core/jalali.py`. "Today" is
`jalali.tehran_today()`. `services/performance/periods.py` turns a month into
a window pair:

* **The running month** is compared from day 1 up to today with the previous
  month **up to the same day**, capped at that month's length (Mehr 10 vs
  Shahrivar 10; Esfand 30 vs Bahman 30).
* **A closed month** is compared whole against whole.

Every comparison is returned as `{now, ref, delta, lower_is_better, recorded}`.
Only the Month export shows `ref` and `delta`; the screen reads `now`.

### Ownership at the time

A month's figure goes to whoever owned the province **on the event date**: the
mapping row whose `[effective_from, effective_to)` contains it. Reassigning a
province therefore never rewrites history. If a province changed hands
mid-month, each owner is credited with their own days.
`services/performance/ownership.py` loads the mapping rows once per request
and finds each event's row with a binary search. There are 31 provinces and a
handful of rows each, so this takes microseconds and reads more simply than a
range join.

* **Before the first row, the first row.** The seed rows open on the day the
  table was created, but the CPM DT dates go back years. So a province's
  earliest known owner is credited with the time before their row opened.
  Otherwise every owner view would be empty before the deploy. Later
  reassignments are exact.
* A **contractor** is credited through the work item's DT SC
  (`dt_sc_contractor_id`), as the old contractor lens was.
* An event with no attributable owner (unknown province, unmapped province,
  no DT SC) goes to an **"Unattributed"** bucket. It is never dropped, so the
  owner splits always add up to the row total.
* **Area is "today"** and uses the current mapping rows only.
* `/kpi/lenses` lists **past owners** under `past`, and the picker marks them
  "(past)". Their Area is empty.
* On Month (`by=owners`), every owner who could have been credited is
  returned, at 0 if they had nothing; the screen lists those with something,
  highest first, and folds the rest into "N with none this month".

### `lifecycle_status_history`

`(entity_type, entity_id, status, first_seen_at, cpm_import_batch_id,
backfilled)`, unique on the first three. The CPM import writes it after each
batch, in the batch's transaction, for every site and village it sees on air
for the first time. The first run marks its rows `backfilled = true`, because
"first seen on the day the table was created" is not an on-air date. Those
rows never feed a monthly flow. It is the fallback date for on air, used only
when CPM carries no launch date.

### No rollup tables

Every figure is a live read. `facts.load()` reads the live work items through
`dt_universe.load_all` (the Drive Test dashboard's own loader, so "on air",
"DT done" and "problematic" use the same predicates). It also reads the
target villages and the approval dates: a handful of queries, a few
milliseconds at about 4.4k villages. Every tab then folds those rows:

* Month counts dated events;
* Area folds today's counters, grouped by (province, contractor), so a region
  agrees with its provinces and the rows agree with the headline.

The one load is the one function a materialised view would replace, with no
route changing. A CPM `استان` that matches none of the 31 provinces becomes an
"Unknown province" row, so per-province rows always add up to the country.

### Status (UEP-43a)

`GET /kpi/status?scope=` (`app/services/performance/status.py`, route in
`api/kpi.py`) answers `{as_of, scope, own, groupings, chain, columns}`. The
progress chain (Total villages, On air, Drive test done, ICT approved, CRA
approved, Both approved; five for a contractor, who has no On air) and the
three columns (Drive test not done, ICT not approved, CRA not approved) all come
from one list of **entries**, one village in one row (`Entry(village, Place)`).
The totals, the reasons, Who holds it (`holders.py`), the details panel and its
Excel file (`panel.py`, `village_rows.py`) read that list, so a number and the
file behind it cannot differ. A village is in **one entry per column**
(UEP-76): with open fixes in two categories the fix opened first is its reason
(`_fix_place`) and the others are kept in `Place.also`, so the rows add up to
the total. `national.py` compares the members of a grouping with the country on
the same shares as the totals (`status.share`).
`GET /kpi/status/drill?column=&reason=&owner=&scope=&unit=` lists a row (or a
whole column, or a chain step) for Home and Rollout today. Scope is checked on
the server: a contractor asking for another company's scope gets 403, never
receives a national figure or another contractor's name, and a drill is confined
to the reader's own scope.

**Drive test rows** are read in this order and the first match wins (a state
recorded in UEP always beats a CPM column); the health-check state is
`health_check._state_of`, never re-derived:

| # | Row | Group · owner |
|---|---|---|
| 1 | Waiting for review (drive test submitted) | In progress · PM / coordinator |
| 2 | Handed back (assignment returned) | In progress · PM / coordinator |
| 3 | With contractor (active assignment) | In progress · Contractor |
| 4 | Health check (open task) | In progress · Contractor |
| 5 | Awaiting triage (failed, no category yet) | In progress · PM / coordinator |
| 6 | One row per open fix **category**, named and owned by the `problem_categories` table; a site with fixes in two categories is in both rows | Problematic · the category's role |
| 7 | Waiting for re-check (every fix closed) | In progress · PM / coordinator |
| 8 | Ready for drive test (health check passed, no assignment) | In progress · PM / coordinator |
| 9-11 | Nothing recorded in UEP: CPM's column. Ongoing (with contractor), Problematic (no category, PM / coordinator) or Not started. Marked "from CPM" and aged from the on-air date, since CPM has no state date | In progress / Problematic |

Contractors never see health check, problematic sites or on-air totals
(PM decision): their universe is their **assigned sites**, and their drive
test column has two groups: *Waiting for your drive test*, one row per
province (red "N over SLA" from the `dt_test` SLA policy), and *Handed in*
(waiting for the PM / coordinator). "Total assigned" is Area's "Total
villages" for every scope; for a contractor it is the sites of their in-app
assignments, as in UEP-40.

**"DT done" on Status** is Area's measure (`is_dt_done`: it includes
CPM-imported Done sites), which differs from Activity's "DT done today" (an
event on a day). A site counts as **approved** only if it has at least one
village and **all** its villages are approved (`definitions.site_approved`).

**ICT and CRA rows** are the DT-done villages that are not yet approved, read
from `AcceptanceCase` and each village's latest `AcceptanceSubmission`:
*Rejected* (named by the rejection category, owned by its basket role; "no
category" is the PM's), then *Waiting*: In validation (coordinator), Returned
(contractor), and otherwise Waiting for feedback. For ICT only, UEP-21's
submission record splits that last row into "Not sent to ICT yet" (PM) and
"Sent, waiting for ICT"; CRA has no such record. A legacy (imported) case is
marked "imported".

**Push** marks the two rows of a column with the highest villages × oldest
age; a row with no date is never marked. Oldest is red above 60 days.

Frontend: `pages/insights/status/` on the shared `components/insights-kit/`
(UEP-76, `docs/design/insights.md`). The view, the scope, the grouping and the
measure live in the query (`?tab=&scope=&by=&measure=`).

### Ranking (UEP-79)

Peers against peers: contractors, coordinators, regional managers. Three
modules, one direction: `ranking_grade.py` is the rule (pure, no database),
`ranking_board.py` counts and builds the answer, `ranking_export.py` writes the
same board to Excel; `api/ranking.py` is the thin route.

* **Rule.** percentage = done / base, rounded half up. Grade: A 85+, B 70+,
  C 50+, D below, read from the rounded percentage. Place by grade = grade,
  then quantity, then the exact share, then the name.
* **Work.** `dt` sites tested; `ict`, `cra`, `both` villages approved (`both` on
  the later date). Same target villages and owners as Status; owners are the
  current ones, so past months move with a reassigned province.
* **Base.** `span=month` and `year`: the approved plan (the monthly plan in
  force), the open month prorated to today. A plan belongs to a contractor; a
  coordinator or manager carries it by their share of the contractor's list.
  `span=all`: assigned sites (`dt`), drive-tested villages (others). A site that
  is not tested counts only after its `dt_test` SLA, else it is `early`.
* **No grade** (`reason`): `no_plan`, `too_few` (base under 5 in a month, 10
  otherwise), `too_early` (an open month with nothing planned by today). Such a
  person has a quantity and a place by quantity only.
* **Undated work** (CPM) counts only in `span=all`, from the day it came on the
  list.
* **Before.** `places.grade_before` is the place the same view gives one month
  earlier; `before` is null in Farvardin of `span=year` and in the first month.
* **API.** `GET /kpi/ranking/grade?work=&span=&year=&month=` answers all three
  groups; `/person?group=&person=` adds the provinces (`base` null under a plan,
  which has no provinces). `.xlsx` of both needs `exports`. No month means the
  open one; a future month is a 422.
* **Frontend.** `pages/insights/ranking/` on `components/insights-kit/`; the view
  is in the query (`?league=&work=&span=&year=&month=`, defaults left out).

### Ranking points (UEP-44)

Kept for its API and rules table; no page reads it since UEP-70.


A live league of peers: contractors against contractors, coordinators against
coordinators, regional managers against regional managers, never across.
`services/performance/ranking.py` folds one list of credits (a site or village
credited to an item from one step to another), so the board, the drill list
and its Excel file cannot disagree.

* **Groups and attribution.** Contractor = the site's effective contractor
  (UEP-40). Coordinator and regional manager = `Ownership.owner` with the
  **current** assignment (no date), so past results move with a reassigned
  region or province (UEP-17). A person with nothing credited still appears.
  Universe: the same target villages as Status.
* **Items** (dated by): `dt` sites DT done (DT done date, includes CPM-imported
  Done); `ot` DT done within the `dt_test` SLA of the live assignment (a site
  with no assignment is neither on time nor late); `ict`, `cra` villages
  approved (approval date); `both` villages approved by both (the later date);
  `rej` recorded `rejected` case events (the case history is append-only, so
  every decision counts). Points per item live in `ranking_point_rules`
  (PM and Admin edit, saved for everyone, audited); starting points +1 +1 +2
  +2 +5 -2, range -10 to +20.
* **Approvals.** Approved = target villages approved up to the step.
  Remaining = DT-done target villages not yet approved (Status's "pending").
  Remaining is ordered fewest first.
* **Time.** Steps are weeks (Saturday first) up to 13, otherwise Shamsi
  months; values are cumulative. Undated (CPM) rows count from the first step
  in Total and are left out of a custom period.
* **Order and zones.** Value, then fully approved villages, then name. Top and
  bottom 20% (rounded, at least one) get cobalt / red tiles.
* **API.** `GET /kpi/ranking` returns every step, group and both modes in one
  response; `PUT /kpi/ranking/rules` (PM, Admin; 403 otherwise);
  `GET /kpi/ranking/drill` and `/drill.xlsx`.

### Activity (UEP-43b as Daybook, UEP-78)

Who did what, on a day, in a week or in a month (`/reports/activity`). **Nothing is
stored**: `app/services/activity/` derives events from the domain records
each time, and the same events feed every number, the activity list and the
Excel files, so a number and the file behind it cannot differ.

| Event | Source and time | Credit |
|---|---|---|
| DT done | `DriveTest` Approved, at `coordinator_reviewed_at` | the company that held the site when it was handed in (the notification bell's `_covering_assignment`); recorded by the reviewer |
| Filed | `AcceptanceSubmission`, at `submitted_at` | the submitter's company for a contractor's filing, else the village's contractor |
| Approved / rejected | `AcceptanceCaseEvent`, at `created_at` (when recorded in UEP, not the letter date) | the village's contractor; the recorder is the actor |

`sources.py` holds the raw queries and is shared with the notification bell
(`notifications/feed.py`), which a golden snapshot test
(`tests/fixtures/bell_snapshot.json`) holds unchanged. `feed.py` makes one
`Event` per village and `letters()` folds the villages of one letter (same
type, authority, letter number, person and save) into one activity; an empty
letter number or "N/A" is never folded. Counting dedupes: a drive test by its
site, anything else once per (authority, village) in the period.
**Imports are never events** (`imports.py`): drive tests, assignments and
submissions with `source` "import", and case events carrying `import_batch`
or `backfill`. Activity covers target villages only, like Month.

`counting.py` turns events into the four figures (`dt`, `filed`, `ict`, `cra`).
A unit counted twice belongs to the owner of its latest record, so every
grouping adds up to the totals. The **coordinator** of a unit is the coordinator
of its province on that day, not who pressed the button. Work without an owner is
a last row ("No contractor", "No coordinator", "No province").

| Endpoint (`/kpi/daybook/...`, the paths kept their name) | Answer |
|---|---|
| `summary?period=&from=&lens=` | the period with its `prev` and `next`, the totals, everyone of the grouping |
| `feed?period=&from=&type=&contractor=&coordinator=&province=&before=` | 30 activities, their count and the figures of the filter |
| `feed/new?since=` | how many are newer (same filters) |
| `export.xlsx` | one sheet per grouping, and Activity by village |
| `feed.xlsx` | Activity by village, as the list is filtered |

`type` is one of the four figures; `ict` and `cra` include the rejected ones.
Event keys are `<epoch ms>:<source>:<id>`, so they sort by time. `periods.py`:
weeks are Saturday to Friday, months Shamsi, "today" is Tehran's, and nothing
goes before Mehr 1405 or past today.

Scope is the Roles Performance scope, enforced on the server: PM and Viewer
everything; a coordinator or regional manager their provinces with all the
people in them; a contractor its own company, by province only (another lens or
company is 403); basket teams none. Both files need the Exports permission.

Migration `d7a2c4e8b1f5` adds three indexes (`drive_tests.coordinator_reviewed_at`,
`acceptance_submissions.submitted_at`, `acceptance_case_events.created_at`).

Frontend: `pages/insights/activity/`. `useActivityView` holds the view in the
URL (`?period=&from=&lens=&type=&<lens>=`; an old `year`, `custom` or `region`
link opens the nearest view), `useActivityFeed` the list. A number filters the
list only. `/feed/new` is asked every 60 s while the page is visible and on
focus, when the period holds today; nothing changes until the person clicks
"N new, show", which reads the cards, the table and the list again.

### Code layout

```
services/kpi.py                 Scope, require_kpi_access, may_compare, resolve_scope, lenses
services/performance/
  definitions.py                measures, units, rates, recorded-from, low-sample, lower-is-better
  periods.py                    Shamsi months and the same-day cut
  ownership.py                  who owned a province on a day
  facts.py                      dated CPM-side facts and today's cells (the read model)
  common.py                     shared shapes: comparison, scope, rates, low sample
  month.py  area.py             one payload builder per tab
  export.py                     workbooks built from the same payloads
  onair_history.py              writes lifecycle_status_history after a CPM import
schemas/roles_performance.py    the response models
api/kpi.py                      read routes; mapping and linking routes unchanged
```

```
frontend/src/pages/reports/rolesPerformance/
  RolesPerformance.jsx          tab router, role landing, scope in the URL
  PerfHeader.jsx                the shared PageBar: eyebrow · title · subtitle · Export · Tabs
  ScopePicker.jsx               "whose?" (PM, Viewer)
  MonthPicker.jsx               the Month title: a Shamsi month dialog
  MeasureList.jsx  RankBar.jsx  the two pieces both tabs share
  MonthTab.jsx  AreaTab.jsx  MapTab.jsx
  parts.jsx  parts.css          RpCard: loading, empty and failed
  hooks.js                      useRpData (with retry), useExport
  model.js                      tabs per role, owner columns, ranking, formats
```

The logic module is `model.js`, not `rolesPerformance.js`. A file whose name
differs from `RolesPerformance.jsx` only by case is resolved in its place on a
case-insensitive disk (Windows, macOS), because `.js` is tried before `.jsx`.

`MapTab.jsx` only renders the existing `CoverageMap`. The map itself is not
modified.

### Who sees what

| Role | Scope | May choose whose? | Ranking | Writes |
|---|---|---|---|---|
| PM | the country | anyone, any province or CRA region, past owners too | yes | mapping, links |
| Viewer | the country | same as PM | yes | **none** |
| Regional Manager | own provinces | no | no | none |
| Coordinator | own provinces and CRA regions | no | no | none |
| Contractor | own sites (DT SC) | no | no | none |
| Admin | **no access** | | | |

* **Viewer is a read-only PM.** It is in the KPI roles, and `resolve_scope`
  gives it the PM's choice of lens and key. Every write route stays
  `require_roles(PM)`, so Viewer gets a 403 there. Lifecycle Gaps calls the
  same `require_kpi_access`, so Viewer reads it too, choosing the lens as PM
  does. Viewer may download Excel. It never sees the Mojri tracker or the
  mapping screens, and both are refused on the server, not just hidden.
* **Month is PM's and Viewer's** (`kpi.require_compare`).
  Anyone else gets a 403 on them, exports included.
* **Asking for another scope is a 403**, never an empty result and never a
  silent substitution. A substituted page would be headed with someone
  else's name.
* **Area breakdowns.** PM and Viewer: provinces, CRA regions, contractors,
  coordinators and regional managers (minus the scope's own kind).
  Coordinators and regional managers: provinces, CRA regions and contractors
  in their own provinces. Contractors: provinces and CRA regions. Anything
  else is a 403.
* **Ranking.** *The old "never rank people" rule is retired.* Area ranks every
  breakdown against national, and Month orders owners by count. Outside PM
  and Viewer, the ranking only covers the caller's own scope. **Ranking tab:
  everyone sees every peer group. Other tabs keep their existing visibility.**
  Basket teams and Admin have no Roles Performance access, so no Ranking.

### Exports

Every export of Explorer and Insights is in the audit log (UEP-93): the route
names its report with `recorded("Status")` (`app/api/exports.py`), which writes
the person, the report and the filters after the file is built, never the rows.
Home's lists and the export of one site write entries of their own through
`record_export`. `tests/test_exports_recorded.py` fails when a new export of
these modules has no entry.

`/kpi/{month,area}.xlsx` are built from the payload the
screen receives, never from a second query. A number in the file cannot
differ from the one on screen, and the row counts match: each response says
how many rows its main sheet has in `X-Row-Count`, and the tests compare that
with the screen. They stream above the Lifecycle Gaps threshold. The access
rules are the screen's.

An Area breakdown row links to Lifecycle Gaps with `?lens=` set to the
breakdown (province, region, contractor, coordinator or regional manager), so PM and Viewer land on the
lens they were reading. Everyone else is confined there anyway.

`GET /kpi/summary`, `/kpi/contractors` and `/kpi/export.{xlsx,pdf}` serve the
old page. They stay for one release, marked deprecated, and are then removed.

---

## 5c. Lifecycle Gaps

The second reporting page over the same villages, and it asks the opposite
question to the one above it. Roles Performance asks "how is this owner doing?"
Lifecycle Gaps asks **"where are villages stuck, and whose villages are they?"**

`/reports/gaps` (Insights → Lifecycle gaps; `/reports/lifecycle-gaps`
redirects there, and the old `?tab=map` to `/reports/map`) is served by:

* `GET /gaps/overview`: the six gaps, their totals and who holds them;
* `GET /gaps/villages`: the villages of one gap or one holder, a page at a time;
* `GET /gaps/villages.xlsx`: the same villages as a file;
* `GET /gaps/export.xlsx`: the whole page as a file.

`GET /gaps/map` serves the Insights Map (below). All of them live in
`services/gaps.py`, the workbooks in `services/gap_export.py` and
`services/gap_page_export.py`. A pure read: no table, no migration, nothing
written.

> This page used to be "the road": four stretches drawn in sequence (ICT →
> CRA → Mojri tracker → depreciation), served by `GET /gaps/road`. It was
> retired with the redesign, together with its endpoint, its tests and the
> `gap_road_precheck` script. The road assumed ICT came before CRA; the
> overview does not.

### The overview: where villages are stuck (`GET /gaps/overview`)

**Cards 1–2 use the Acceptance dashboard's universe exactly** — هدف, drive
test done, not soft-deleted (`acceptance_universe`), with no on-air condition.
The same SQL condition serves both screens and a parity test holds their
figures equal. The Mojri card counts every approved village
(`mojri_tracker.comparison_scope`). The coverage map keeps its own counting.

Concretely, the overview's universe (`_universe`) is every live هدف village
that is either drive-test done or approved by ICT or CRA, and each counter
narrows it:

* **Cards 1–2** (pending, one approved/other pending) AND every counter with
  `acceptance_universe.dt_done_universe` — the SQL twin of
  `acceptance_universe.in_dt_done_universe`, the rule the Acceptance dashboard
  applies in Python. `tests/test_gaps_dashboard_parity.py` holds eligible,
  pending ICT/CRA and ICT/CRA approved equal to the dashboard's
  `total_dt_done_villages`, `total_ict_remained` / `total_cra_remained` and
  `total_ict_approval` / `total_cra_approval` for PM, regional manager and
  coordinator (each with their own scoping), and holds the SQL and Python
  twins to the same village ids.
* **Card 3** (ICT vs CRA vs Mojri tracker) counts **every approved village**,
  drive test done or not — `mojri_tracker.comparison_scope`, the same set the
  Mojri template lists (§5d). The PM downloads the template, fills it, uploads
  it, and the card is read against exactly those rows. Its bases are
  `ict_approved_all` / `cra_approved_all`; `ict_approved` / `cra_approved`
  keep their drive-tested meaning for card 2 and the map panel.

> **Why no on-air condition.** Cards 1–2 used to require the site on air
> (drive test done *and* `last_stage` a launch stage). Site E2953 has its drive
> test done but CPM's last stage is still `Site Survey`, so its four villages
> were on the Acceptance dashboard and not on Lifecycle Gaps: 4,437 vs 4,433
> villages, and 760 vs 758 CRA pending. Two screens answering the same
> question must not disagree, so the product owner chose the dashboard's
> universe for both.

The coverage map is unchanged (below).

**ICT and CRA are parallel, not sequential.** Neither is counted "after" the
other, so a village CRA-approved without ICT is simply "ICT remained", not an
anomaly — which is why the road's `cra_approved_without_ict` data-quality note
is gone. Approved is the village roll-up (`Village.ict_status == Approved`);
everything else, Pending and Rejected alike, is not approved — the
dashboard's "remained" (rejected + pending).

| Figure | Counted | Base |
|---|---|---|
| Pending ICT / CRA | drive-tested, not approved by that authority | eligible (drive-tested) |
| ICT remained | drive-tested, CRA approved, ICT not | CRA approved (drive-tested) |
| CRA remained | drive-tested, ICT approved, CRA not | ICT approved (drive-tested) |
| ICT / CRA missing in Mojri | approved (drive test done or not), and Mojri's status for that authority is not `in_tracker` | approved (drive test done or not) |

No `mojri_tracker_status` row reads as not in the tracker; `needs_look` counts
as missing, and its count travels separately (the amber squares, "unclear in file"). No
de-duplication, as everywhere in acceptance counting.

Every figure is counted directly in the one GROUP BY (`_gap_grid`), not derived
by subtraction, over the one definition of the universe (`_universe`, below), so the identities the tests check — `approved + pending =
eligible`, `pending = remained + neither`, `missing + in_tracker =
approved_all` —
are evidence rather than arithmetic that holds by construction.

### Every lens is a partition of the same rows

Five lenses — regional manager, PSO coordinator, contractor, CRA region,
province. The property that makes the page worth reading is that **each one sums
back to the same total.**

A design preview of this page once showed a country figure of 2,570 beside an
owner list adding up to 445, because two of the five lenses were built from a
different query than the rest. Two aggregates that are supposed to agree are not
protected by anyone's good intentions, so they are not used:

* each view has **one** GROUP BY over villages, by (province, DT SC contractor)
  — `_gap_grid()` for the overview, `_grid()` for the map;
* an owner list is `_fold()` over those cells with a key function naming the
  owner;
* the total is the same `_fold()` with a key function that answers "country"
  for every cell.

Two groupings of one result set cannot disagree about their total.
`tests/test_gaps_overview.py` asserts it for every lens against every figure
anyway.

The page then does the same sum **in the browser**: the side panel's Total adds
up the rows it received, and warns in red not to act on the list when they do
not make the gap's number.

### Villages nobody owns are named, never dropped

Three things the programme would like to be true, none of which the schema
enforces: every village has a province (`sites.province_id` is nullable), every
work item has a DT SC (nullable too), and every province has a current
`province_mapping` row. Each missing case becomes its own named row — "Unknown
province", "Unmapped province", "Unassigned" — carrying an `attribution` the page
flags. Dropping them would break the sum above, which is the same reason the KPI
heatmap shows an "Unknown province" row. Villages without a province and
provinces without an owner are also counted under `data_quality`. The side panel
puts these rows last, each with its reason.

### Who sees what

Not decided here. `services/kpi.py` already answers "may this account see
delivery numbers, and whose?", so this page calls `require_kpi_access` and
`resolve_scope` rather than restating them: Admin is refused, PM and Viewer
see the country under any of the five lenses (Viewer read-only: no Mojri
tracker, no action buttons), and every other role sees **only their
own villages**: totals, gaps and bases are all computed over the cells that
roll up to their own key, and their one row therefore adds up to the totals they
see. Asking for another lens is a 403, and the endpoint takes no key at all.

### The page (UEP-80)

`pages/insights/gaps/` on `components/insights-kit/`, always light; one screen
from 1280 × 585 with nothing scrolling (`e2e/lifecycleGaps.spec.js`).

**The cards.** Three cards (Waiting for approval · One approved, one waiting ·
Missing in Mojri), **ICT over CRA** in each. A gap is its number, its share of
its own base and 100 squares (`model.squaresOf`): one square is one percent, and
a part above 0 has at least one, so one village is still seen. A share under 1%
reads "<1%". The tooltip names every part, under the mouse or on keyboard focus.
A gap of 0 is no button. Without `mojri_section` there are two cards; before the
first import the third says so, with *Import tracker* for those who may import.

**The side panel.** A gap opens the kit's `DetailsDrawer`: "Group by" (Province ·
Coordinator · CRA region · Reg. manager, re-asking `/gaps/overview` for the
lens), then every holder, largest first, and the Total. A holder opens its
villages (`GET /gaps/villages`), each with the other authority's state and a link
to its Explorer record. Back returns to the row, and closing to the gap. `?lens=`
in the address chooses the first grouping; `contractor` still works in a link.

### The villages behind a figure (`GET /gaps/villages`, `/gaps/villages.xlsx`)

The list and the file take the same selection (`_select_villages`), so they
cannot differ. The file needs the Exports feature. Parameters: `gap` (the six gaps, plus
`ict_approved` / `cra_approved` and the Mojri bases `ict_approved_all` /
`cra_approved_all`), optionally `lens` + `key` (one owner, named
as its row names it) and `scope` (`province:<Persian name>` or
`region:<CRA region>`, from the map).

**The one-selection rule.** The file for a figure must have that figure's row
count, so the export is not a second query that is supposed to agree with the
overview. Three pieces are defined once and shared:

* `_universe()` — joins and filters (هدف, not deleted, drive-tested *or*
  approved). The grid aggregates over it; the list and the files select rows from it.
* `_counter_conditions()` — each counter as the SQL condition a village meets
  to count in it, drive test done included for cards 1–2. The grid counts each one; the
  export filters by one.
* `_owner()` / `_owned_by()` — which owner a (province, contractor) cell rolls
  up to under each lens, attribution rows included. The folds group by it, a
  non-PM's scope narrows by it, and the export narrows by it.

`tests/test_gaps_export.py` asserts the row count equals the figure for every
exportable gap, under every lens, for every owner row the overview returns,
and for every number in every map panel.

**Access** is the overview's: `require_kpi_access` (Admin is a 403) and
`resolve_scope` (a non-PM is confined to their own villages; naming another
person under their own lens is a 403). A non-PM may narrow further — by another
lens or a map scope — only to owners inside their own villages; anything else
is a 403, never an empty file that reads like "nothing pending".

**The workbook** (`services/gap_export.py`): a *Villages* sheet (village ID and
Farsi name, site ID, province, CRA region, RM, coordinator, contractor, drive
test, ICT and CRA status and Jalali date, Mojri standing, attribution; frozen
header, autofilter) and a *Summary* sheet (the figure, the filter, the count,
exported-at in Jalali and Gregorian, who). The filename is
`uep-<gap>-<filter>-<jalali date>.xlsx`, ASCII-safe (a Farsi name becomes a short
hash). Rows are streamed into a write-only workbook in a spooled temporary file,
and over 20,000 villages the response is streamed in chunks.

**The page file** (`services/gap_page_export.py`): *Provinces*, *Coordinators*,
*CRA regions* and *Regional managers* with every gap, a Total row
under each, and *Villages*, one row per village that is in any gap. The Mojri
columns are left out for a role without the section and before the first import.

### The coverage map (`GET /gaps/map`)

The data of the Insights Map (UEP-77): one row per province, one per CRA region
and a total, over five layers. A region is the fold of its provinces, so it can
never disagree with them. The map counts هدف villages only.

| Layer | Done | Out of | Share in |
|---|---|---|---|
| `onair` | on air | every site | sites |
| `dt` | on air and drive-tested | on-air sites | sites |
| `ict`, `cra`, `both` | approved | drive-tested villages | villages |

Every layer has `sites` and `villages`, each `{approved, reached}`; pending is
the difference. The bases are those of Status, with one deliberate difference:
the `dt` layer leaves out a drive-tested site that is not on air, so done and
pending always add up to its base. Site counts come from `_site_grid`, one row
per work item, then one GROUP BY; a site is approved when every one of its
villages is. The `detail` block (`{sites, villages}` per step) feeds the totals.

**Scope.** `resolve_scope`, as everywhere. A contractor's rows are its
`visible_work_item_ids`, the same sites as its Status page.

**Excel** (`GET /gaps/map/export.xlsx?province=|region=`,
`services/map_export.py`): *Provinces* and *CRA regions* are written from the
payload above, *Villages* from Status' `village_rows`, narrowed to the place.
Both parameters or an unknown place is a 422, a place outside a limited account's
area a 403. **PDF** is drawn in the browser (`mapPdf.js`), with no endpoint.

`tests/test_gaps_map.py`, `tests/test_gaps_export.py`.

### Deliberately not built

Monthly deltas and "vs last month" (they need a snapshot job that does not
exist), plan versus actual (it needs the Monthly Plan redesign), and reason
codes on the ICT/CRA stretches — the last rejected by
the product owner as more complexity than can be handled now.

---

## 5d. The Mojri tracker

ICT HQ (Mojri) keeps **its own** tracker of which villages are registered with
it, and it lags behind the verdicts we have already recorded. This feature
answers one question per village per authority: *has their tracker caught up?*

**It is not a third authority.** `AUTHORITIES` is still `("ICT", "CRA")` and
this feature never touches it. Mojri is the keeper of a spreadsheet, not a
party to the acceptance decision — putting it in the value set would drag "ICT
HQ has typed this village in" into the submit/review pipeline and into every
figure that counts approvals. It is a separate table
(`mojri_tracker_status`), read independently of the acceptance arithmetic.
Nothing here writes `acceptances`, `villages.ict_status`/`cra_status` or any
submission, and a test asserts it.

### Template out, filled file in

Mojri's raw file is somebody else's, its layout moves, and parsing it is not
attempted. Instead:

```
Admin → Data  ──▶ mojri_template_1404_06.xlsx ──▶ filled by hand, outside UEP
                    (one row per هدف village we                 │
                     have already approved)                     ▼
                                              PM · Data: drop the file,
                                              preview, confirm
```

**One definition of the compared villages.** The template lists
`mojri_tracker.comparison_scope`: every live هدف village ICT or CRA approved
(CPM verdicts and in-app approvals alike), on air or not, drive test done or
not. The Lifecycle Gaps Mojri card (§5c) counts exactly the same set, so every
row the PM fills in is a row the card reads back, and none it reads is missing
from the template. `tests/test_gaps_overview.py` holds the two equal. A
non-هدف (legacy sub-flag) village is in neither; no report counts those.

### How a row finds its village

The template's columns are `site_code`, `site_type`, `village_code`,
`village_name`, then `ict_2g … cra_4g`. **The template and the importer key on
`(site_code, site_type, village_code)`** — the codes the team's own tracker
uses — and the internal `villages.id` is never shown to people. That triple is
exactly what identifies a village: a work item is unique per (site, site_type),
and a village belongs to one work item. `village_name` is for reading only.

The first release matched on `villages.id`. Nobody filling the file can know a
primary key, so the team filled that column with CPM village codes; rows
matched nothing, or matched the unrelated village whose primary key equalled
the code. Lifecycle Gaps then read 100% "Not in Mojri".

* **Normalisation** is one function (`mojri_tracker.normalize_key_part`) used
  for the file and the database alike: trimmed, internal spaces collapsed,
  case-folded, and an integral number compared as the text of the integer
  (`229164`, `229164.0` and `"229164"` are one code).
* **Only live villages** are candidates: neither the village nor its work item
  soft-deleted.
* **One key, several villages.** CPM legitimately lists the same village twice
  on one work item and UEP counts both rows, so a row's statuses are written to
  every live village its key matches.
* **One key, several rows.** Rows that read the same are one answer. Rows that
  disagree are listed in the preview and none of them is written.
* **Legacy headers, for one transition.** `site_id` is read as `site_code`, and
  `village_id` as `village_code`: the old template wrote the site code under
  `site_id`, and the team's current file holds village codes under
  `village_id`. The canonical header wins when a file carries both. Remove the
  aliases (`LEGACY_HEADER_ALIASES`) once the team is on the new template.

The template is a **read**, which is why Admin may take it — and the import is a
write, which is why it is PM's alone. That is the Admin/PM separation in §6,
applied here. Coordinator reaches neither.

### How a cell is read

Per authority, for **each technology the village actually requested**: a
positive cell → registered; blank → not registered; anything else —
an unrecognised word, a note, a cell carrying an Excel comment → **needs a
look**. The village's status is `in_tracker` only if every requested technology
reads registered, and `needs_look` if any single one does. Never an average.

A positive cell is `acceptance_tokens.is_positive(token, tech)`: a recognised
yes, **or the column's own technology name** — `2G` in the 2G column, the
original CPM convention. The rule is part of the shared token vocabulary, used
by the CPM importer (`CpmImportService._approval`) and this one alike; it used
to live only inside the CPM importer, and the Mojri importer read every such
cell as "needs a look". Another technology's name (`3G` in the 2G column) is
not positive and needs a look.

Two rules that look like omissions:

* a **recognised negative** ("no", "رد") routes to `needs_look`, not to "not
  registered". In a registration column, refused and not-yet-done are different
  facts, and reading one as the other records a decision nobody made. The token
  sets themselves are shared with the CPM importer
  (`services/acceptance_tokens.py`) rather than copied — two copies would not
  fail, they would drift;
* cells for **technologies the village never requested** are ignored entirely,
  whatever they contain. A 3G/4G village's 2G column is not a gap that can
  never close.

### Nothing writes before Confirm

`POST /mojri/import/preview` opens the file, reads every cell and returns what
would happen. It writes nothing at all — no staging table, no temporary file —
so an abandoned upload leaves nothing behind. Confirm sends the same file back
with the SHA-256 the preview returned, and a file whose digest does not match is
refused: without that, "preview then confirm" would guarantee nothing.

The preview opens with **"Matched X of Y rows"** (`matched_rows` /
`total_rows`; `villages_matched` counts villages, which can be more when one key
holds two), and turns red below 90%: a correct file matches nearly every row,
so a low share means the wrong file or the wrong columns. **Confirm is refused
(400) when no row matched** — such an import would change nothing while
reading, in the run history, as this month's reconciliation.

It then names three things rather than counting them: rows that matched no live
village, shown by the `site_code / site_type / village_code` that was typed;
rows repeating a key with different answers (none is written — taking the last
would silently lose the other claim); and **villages that were in the tracker
last import and are absent from this file**. That last group is left exactly as
it was. Each file is a full snapshot of the villages it names; a row filtered
out of a spreadsheet is not a registration being withdrawn.

### The one-time cleanup

Migration `e9a4c7b2d153` deletes every row of `mojri_tracker_status`. Each was
matched by primary key against village codes, and a correct row cannot be told
from one written onto the wrong village. `mojri_import_runs` is kept: it is
the audit history of who imported which file. The downgrade is a no-op — the
deleted rows were wrong. **After deploy, the PM re-uploads the current file
once.**

### Not built, deliberately

Aging on the tracker gap (low priority per the product owner), automatic
parsing of Mojri's raw file (the clean-by-hand step stays manual and outside
UEP), and depreciation (it will come from Mojri's tracker later). The tracker
is read by the Lifecycle Gaps overview's two "missing in Mojri" figures (§5c).

---

## 5e. Pending work (queues)

> **UEP-05:** the Action Center screen and its board endpoints were removed.
> Home (`/home`) is each user's single view of their pending work. The queue
> services in `services/action_queues/` (registry, SLA, done, context) feed
> Home, the app rail counts, the daily digest and Admin *SLA*
> (`/admin/sla`, UEP-15); the settings endpoints are in `api/work_queues.py`. Where the text below
> says "Action Center" or "board", read "the pending-work queues". The Fix
> queue lives in the Drive test app, and is a category owner's only page there.

Before this, people tracked their work in Excel and nobody could see what was
waiting on whom. The Action Center is each person's one answer to **"what is
pending for me, across the whole lifecycle from Health Check to acceptance,
and how late is it?"** Each queue is a **ticket**: its name, how many items,
the oldest item's date, and how many are past the SLA. A ticket is a link to
the queue screen that holds those items.

### Who gets it

| Role | Action Center | Lands on |
|---|---|---|
| PM, Coordinator, Contractor | Yes | UEP Home (§5f) |
| Problem owner (any `is_category_owner` role) | Yes | UEP Home (§5f) |
| Regional Manager | No (board answers **403**) | KPI & Performance |
| Viewer | No (board answers **403**) | Drive Test dashboard |
| Admin | No (board answers **403**) | Admin Console |

The board refuses those roles rather than showing them an empty board: an
empty board reads as "nothing to do", which for them would be untrue. The
deprecated `/action-center` and `/action-center/summary` are left exactly as
they were (other code uses `/action-center` as a cheap signed-in check).
`homeFor` in `frontend/src/lib/roles.js` is the
landing table; `board_role` in `services/action_queues/context.py` is the
server's.

### One queue registry (`app/services/action_queues/`)

Every queue is one frozen `QueueDefinition` in `registry.py`: key, stage,
label, the URL of its screen, the roles that act on it, how its SLA is
measured, whether its date reads "since" or "due", and a `fetch` that returns
`PendingItem`s (`entity_id`, `started_at`, `due_at`, `owner`). The board, the
per-owner breakdown, the daily snapshot and the digest all read the registry.
**Adding a queue is adding one definition.**

Each `fetch` (in `sources/`) is an adapter over **the list function behind the
queue's own screen**: `get_basket`, `hc_queues.reroutes`, `dt_assignment`,
`contractor_dt_todo`, My Work's own select and tab predicate, and so on. No
queue condition is restated, so a ticket's count *is* the length of the list
its link opens; `tests/test_action_board.py` holds that for every queue and
every kind of user on a deliberately untidy programme. Scope is inherited
from those functions: coordinators see their provinces, contractors their own
sites, problem owners their own categories, the PM everything.

The trade-off: building lists costs more than the column-only counts behind
the tab badges (`hc_queues.counts`). The board is built once per user and
shared for a few seconds through `count_cache` (emptied by every commit, so
an action shows on the next read), and `QueueContext` loads the scoped work
items once per build for the queues that walk them. Correctness by
construction was worth more here than a second, faster definition of every
queue held together by a parity test.

| Stage | Ticket | Who | Clock starts | Opens |
|---|---|---|---|---|
| HC | Assign sites | PM, Coord | pool waiting-since (on-air, or last fix closed) | HC Pool, "Ready to assign" |
| HC | Review HC results | PM, Coord | `hc_tasks.completed_at` | HC Review |
| HC | Send problem sites to a team | PM, assignment owner | when it came to them | Health check → Review, *Waiting for you* |
| HC | Submit health checks | Contractor | `hc_assignments.assigned_at` | My Health Check |
| HC | Fix assigned problems | Problem owner | `opened_at`; late after `due_at` (the category's SLA) | My Fix Queue |
| DT | Assign drive tests | PM, Coord | HC review, or `returned_at` if handed back | Drive Test → Assignment |
| DT | Review DT results | PM, Coord | `drive_tests.submitted_at` | Drive Test → Review |
| DT | Drive-test sites | Contractor | `assignments.assigned_at` | My Drive Tests, `status=with_contractor` |
| DT | Redo returned drive tests | Contractor | `coordinator_reviewed_at` | My Drive Tests, `status=sent_back` |
| ICT/CRA | Follow up with ICT / CRA | PM | request letter `sent_at` | My Work → With authority |
| ICT/CRA | File villages | Coord, Contractor | last activity, else DT date | My Work → Not filed |
| ICT/CRA | Validate contractor filings | Coord | submission `submitted_at` | My Work → To check |
| ICT/CRA | Re-file rejected villages | Contractor | rejection `reviewed_at` | My Work → New letter needed |
| ICT/CRA | Correct returned villages | Contractor | return `reviewed_at` | My Work → Returned |
| Plans | Decide PIP comments | PM | the comment's `set_at` | Monthly Plan → Next month |
| Plans | Answer your PIP | Coordinator | `coordinator_pips.set_at` | Monthly Plan → Next month |
| Plans | Validate CPM changes | PM | `cpm_change_requests.created_at` | Admin → Validate CPM |
| Plans | Share your target | Contractor | **due** on day 3 of the planned month | Monthly Plan |

"Correct returned villages" is separate from "Re-file rejected villages" because they
are separate My Work tabs, and a ticket must open exactly what it counted.

### "With the authority": the one new clock

Every queue already recorded when its clock starts, except one: nothing
recorded that a request letter had gone to ICT or CRA. A side's status went
from "not filed" straight to "filed" (the authority's answer, entered for the
coordinator to check), so the time a village spent with the authority was
invisible. `acceptance_authority_requests` records the outgoing letter
(`POST /acceptance/authority-requests`, the "Mark as sent to ICT/CRA" action
on a My Work side). A request is **open** until any non-withdrawn submission
for the same village and authority is filed at or after it
(`acceptance_requests.open_request_clause`); that rule is My Work's staff
**With authority** tab and the PM's follow-up ticket, and nothing else
restates it. Rows are never updated: asking again after a rejection is a
second request. Sending one does not change the side's status, so the village
stays on "File villages" until the answer is filed.

### SLA and overdue (`sla.py`)

- Since UEP-15 every SLA is a **step** in `sla_policy`, read through
  `services/sla_policy.py` (`get_days`, `get_all`, cached per request). Each
  queue maps to a step in `sla_policy.QUEUE_STEP`; remediation has one step per
  problem category (`remediation:<id>`). Set by PM or Admin on **Admin → SLA**
  or `PUT /admin/sla-policies`. No deploy. Queues not mapped to a
  step still read `action_queue_sla` (read-only, removed next release).
- An item is overdue when `now − started_at > sla_days`, strictly: 14 days
  exactly is on time.
- **Fixes** are late after their own `due_at`, set from the problem category's
  SLA when the fix opened. **Share your target** is late after the end
  (Tehran) of its deadline day. The configured days do not apply to either,
  and the SLA screen shows them read-only.
- **The tracking epoch.** CPM-imported data carries no dates from before
  **1 Mehr 1405**. An item with no clock start, or one from before that day,
  is measured from 1 Mehr 1405 (midnight, Tehran). That is a read rule, not a
  backfill: stored dates are not rewritten.

### The board API

`GET /action-center/board` returns the role, a scope label (provinces, the
contractor's name, or the owned category), `generated_at`, `totals`
(`pending`, `overdue`) and `stages`, in lifecycle order. Each stage has a
`total` and its `tickets` (`queue_key`, `label`, `count`, `overdue`,
`oldest_started_at`, `earliest_due_at`, `date_kind`, `url`). Tickets reading
0 are left out, and so are stages left with no tickets; a board with nothing
pending says so once. Dates are ISO UTC; the browser shows them as Shamsi
days in Tehran with Persian digits (`shamsiDayLabel`, display only).

`GET /action-center/owners?queue=<key>` returns who holds a queue's items,
worst first: `{owner_type, owner_id, name, count, overdue,
oldest_started_at}`. The owner is the contractor for contractor work, the
province's coordinator for staff work, the category for fixes, "PM" for the
PM's own decisions, and "unassigned" when a province has no coordinator. A
PM sees every owner; a coordinator only the contractors inside their own
provinces; everyone else gets 403. The endpoint exists; **its UI is not built
yet** (its design goes to the product owner first).

`GET`/`PUT /me/notifications` (`{email_digest: bool}`) is each user's own
digest opt-out, also offered in the account menu.

### The daily digest (`python -m app.jobs.daily_digest`)

A separate scheduled command, never a scheduler inside the API, because every
API worker would run its own copy and send duplicates. One run:

1. For every active user with an Action Center, builds the board and
   **replaces** that day's rows in `action_daily_snapshot` (unique on date,
   user, queue). This happens every day the job runs.
2. On digest weekdays (`DIGEST_WEEKDAYS`, Saturday to Wednesday by default),
   sends each user one email: the totals, then one line per ticket with its
   count, overdue and date (Shamsi, Persian digits), linking into the app.
   Users who opted out, have no email address, or have nothing pending are
   skipped, and the reason is logged.
3. **Exactly once per user per day.** `digest_log` is unique on (user, date).
   A run *claims* a user by inserting that row (`sending`), so of two runs
   only one sends. A failure is recorded (`failed`, with the error), and a
   later run may claim a failed row back with a conditional update, which is
   how a mail outage in the morning still gets everyone their digest.

The job only adds outgoing mail. Password resets stay out of band (see
`Login.jsx`). SMTP settings and the cron entry are in the README.

### The page

`frontend/src/pages/ActionCenter.jsx`, a `PageFrame`: a `PageBar` whose
context is one sentence ("N items waiting on you, M overdue"), with All tasks
/ Overdue tabs; then a sticky step rail and one open column per lifecycle
step under it, all five for every role (an empty step says "Nothing waiting
on you"). One card per queue, a real link, sorted most overdue then oldest;
its age ("Oldest 12 days", or "Due in 3 days" for a deadline queue) is worked
out on the page from the ticket's `oldest_started_at` / `earliest_due_at`.
The board scrolls in the page body when it is taller than the screen; the
document never does and no column scrolls by itself
(`e2e/noPageScroll.spec.js`, `e2e/actionCenter.spec.js`). Arrow keys move
between cards and O toggles the Overdue tab. The motion is one entrance,
done in about a second, with every number final on first paint; with
`prefers-reduced-motion` nothing moves. The sidebar badge is the board's
`totals.pending`. The component and its tokens are in
`docs/design-system.md`, "Task board".

---

## 5f. UEP Home

The landing page for everyone with an Action Center (`/home`; `homeFor` in
`lib/roles.js`). It answers four questions at a glance: how much is waiting
on me, what is late or due soon, what do I do next, and which apps can I
open. The full board stays at `/action-center`. Design, decisions and
trade-offs: `docs/design/uep-home.md`.

### One read (`GET /home/summary`)

`services/home.py` builds the page's whole answer from what already exists,
so nothing on it can disagree with the board: the registry's own fetches
(one per queue), `board.summarize`, the snapshot table, and
`monthly_plan.running_month`. It is cached per user through `count_cache`,
like the board, and refused (403) to the same roles. `/action-center/board`
is unchanged; a test pins its shape.

| Field | From |
|---|---|
| `totals.pending`, `overdue`, `queues` | the same summaries as the board |
| `totals.due_soon`, per-ticket `on_time` / `due_soon` / `late` | `sla.item_status` (below) |
| `totals.pending_week_delta`, `overdue_week_delta` | live totals less this user's `action_daily_snapshot` rows from 7 days ago; `null` when there are none |
| `totals.done_today`, `done_yesterday` | `action_queues/done.py` (below) |
| `up_next` | `board.up_next` (below) |
| `groups` | Drive test (HC + DT), Acceptance (ICT + CRA), Plans: every group the role has a queue in, empty or not; zero-count tickets left off |
| `tickets[].owners`, `owners_more` | up to two holders of the items, most items first; never the viewer, never "PM" |
| `plan` | the running Shamsi month's DT plan (`pip` is `null`, never 0, without an approved plan); `null` for problem owners |
| `app_badges` | ticket counts summed by the path each ticket opens; the page looks them up by a nav item's `to` |
| `sla_uniform_days` | the SLA every configured queue on this board shares, else `null` |

### Due soon, and the one "next"

- **`sla.item_status`** makes every item exactly one of late, due soon or
  on time. Late *is* `is_overdue`. Due soon is turning late within
  `HOME_DUE_SOON_DAYS` (7 since UEP-27, in `Settings`): for an SLA queue,
  `effective_start + sla_days`; for fixes and the monthly plan, their own
  `due_at`. An item with no due date is never due soon.
- **`sla.home_status`** (UEP-27) is Home's four-way status: **no date** (no
  start and no due date) before anything else, then `item_status`. Home's
  late never counts an undated item; the board and digest keep `is_overdue`.
  Each queue's `holder` (`self` / `others` / `reminder`) splits Home into To
  do and Waiting on others; see `docs/design/uep-home.md` §00.
- **`board.up_next`**: the most late items, then the oldest clock, then the
  most items, then registry order, so a tie never flips between reads. It is
  the one definition; the digest does not name a "next" today, and would
  call this if it did.

### "Done"

Read from the actor and timestamp columns the tables already keep (no new
table, no new write path). A rule is defined once per **completing act**, not
per queue, and applies when the user's board has a queue it drains: filing,
re-filing and correcting a village are three queues but one act (a
submission), and a per-queue rule would count it three times. Days are
Tehran days. **Decide re-routes** has no rule (`reroute_by` is the proposer;
the decision records no actor), and neither does **Follow up with ICT/CRA**
(an item leaves it when the authority answers, not by the PM's act).

### The page

`frontend/src/pages/Home.jsx`, outside `Layout`: its own header (the search
pill opens Work Items; ⌘K/Ctrl+K), the greeting, the KPI strip, one card per
group, the Apps panel and a footer (the API's health, "Data as of", the
version). The Apps panel and its visibility are `lib/nav.js` (`app` on an
item, `appsFor`), so it and the sidebar cannot disagree; the sidebar gains a
Home item. It refreshes after any write (`DATA_CHANGED_EVENT`) and every
minute. At 1440x900 and 1280x800 the document does not scroll; long cards
scroll inside themselves. Tokens and components: `docs/design-system.md`,
"UEP Home".

---

## 5g. The work pages of the Drive test app (UEP-06, UEP-83)

Health check (`/health-check`) and Drive test (`/drive-test`) are one
pipeline on two addresses; the page is `?tab=` and its list `?view=`.
`frontend/src/lib/dtAppAddress.js` is the only place that knows the tabs, and
what every older `tab`, `view` and `filter` means now. The pages are in
`pages/dtapp/`:

| Part | Job |
|---|---|
| `DtAppPage` | the frame: title, views, filters, export, side sheet |
| `useLoad`, `useListView`, `useTicks` | reading, filtering and ticking a list |
| `useDecisions` | a decision: send, slide the rows out, say it, reload; a refusal of the server reloads the list too |
| `SitePanel`, `useSiteHistory` | the history of a site, from any card |
| `submissions/` | the four views of Submissions |

The parts that are not about this app are in `components/work-kit/`
(`SiteStory`, `ShamsiDateField`).

### History of a site (UEP-83)

`GET /hc/sites/{id}/history` is one list of events, newest first, each with its
`phase` and `phase_round`. Health checks, fixes and drive tests come from
`services/health_check.site_history`; batches, letters and Mojri from
`services/submissions/history.submission_events`. A contractor does not get
batch letters. `GET /hc/sites/history` (`services/site_history_list.py`) is the
list: step, open teams, number of rejections, last change. It orders and counts
in SQL before it reads the rows of one page. `GET /hc/sites/{id}/card` is one
row of it, for the panel. All three keep the caller's scope: a site outside it
is 404.

### Exports (UEP-83)

`services/dt_app_export.py`: one row per village, for the lists by key and for
History. It needs Exports. The browser sends the site IDs of its filtered list,
and the server keeps only those that are in its own list for this user.

### Pipeline summary: `GET /drive-test/pipeline/summary`

`services/pipeline.py`. Per strip key, `{count, late, oldest_days, sla_days}`,
each from `action_queues.board.summarize`, the function Home and the rail
use. A step that also has a Home row is that queue, so its count **is** Home's
and the rail's:

| Key | Queue | On Home / rail |
|---|---|---|
| `hc1` | `hc_assign` (pool rows New or Ready for re-check) | yes |
| `hc2` | `hc_in_check`: open HC tasks (`lifecycle.hc_to_submit`) | pipeline only |
| `hc3` | `hc_review` | yes |
| `dt4` | `dt_assign` (= `hc_queues.dt_assignment`) | yes |
| `dt5` | `dt_in_test`: with a DT contractor (`lifecycle.sites_to_drive_test`) | pipeline only |
| `dt6` | `dt_review` | yes |
| `done` | on-air sites with DT done (the DT site list's `done` bucket) | never late |
| `remediation` | `hc_remediation`: open fixes, late by their own due date | pipeline only |
| `reroutes` | `hc_reroutes` | yes |
| `sent_back` | `dt_sent_back` (`lifecycle.returned_to_redo`) | pipeline only |

The pipeline-only queues are `QueueDefinition`s held in `pipeline.py`, not in
the registry, because they are work held by somebody else and belong on
neither Home nor the digest. Their SLA rows use the same `action_queue_sla`
table under those keys and default to 14 days. `sla_days` is what the pages
measure "late" against; the frontend never assumes 14.
`tests/test_pipeline_work_pages.py` holds each Home-row step equal to Home's
ticket and each pipeline-only step equal to the list its page shows.

The pages no longer read `GET /hc/queues/counts`. It is marked deprecated and
still answers.

**Step 4 is the drive-test assignment queue, not the pool's "Health check
passed" state.** The two differ: the pool state also holds Ready results not
yet confirmed (step 3) and sites already with a DT contractor or in DT review
(steps 5 and 6), while the queue has no on-air or DT-status filter. The queue
is the one the assignment endpoint enforces, so it is the step.

### Contractor load: `GET /hc/contractors/load`, `GET /drive-test/contractors/load`

`services/contractor_load.py`. One row per active contractor, lowest open
load first: `open` and `late` from the same queue fetches as steps 2 and 5
(plus Sent back for drive tests), in the caller's scope; `avg_submit_days`,
the mean of assigned → submitted over 90 days (null under five samples); and
`provinces`, where at least 20% of their work in this process was assigned in
90 days (at most five). It is used only to order the assign panel's cards and
to suggest one. PM and Coordinator only, like the assign endpoints.

### Undo, from the audit log

`services/undo.py`. Nothing new is stored: the record of a batch is the audit
entry the action already writes, and its id is the `batch_id`.

| Action | Returns | Undo |
|---|---|---|
| `POST /hc/assignments` | the assignment (`id`) | `POST /hc/assignments/{id}/undo` |
| `POST /work-items/assign` | `batch_id` (additive) | `POST /work-items/assign/{batch_id}/undo` |
| `POST /hc/results/confirm` (new: Confirm ready / Confirm all) | `batch_id` | `POST /hc/results/confirm/{batch_id}/undo` |

Allowed only to the user who acted, within two minutes, and while nothing has
happened to the sites since: no result submitted (HC), no drive test filed and
the assignment not handed back (DT), no drive-test assignment and no newer
check (confirm). An undo restores the previous state exactly: a withdrawn HC
assignment's untouched tasks are removed and the sites return to the pool; a
DT batch's new assignments are removed and the ones it replaced reactivated;
a confirmation's review is cleared and the site returns to HC review. The
stage is recomputed and an `UNDONE` audit entry written. Otherwise the answer
is **409** "Too late to undo; reassign the sites instead." (404 for a batch
that is not the caller's). The bulk-assign audit entry's `new_value` now also
carries `created` (work item → new assignment id) and `replaced` (work item →
the active ids it deactivated).

`POST /hc/results/confirm` is the one endpoint added beyond the prompt's
list: confirming was one `POST /hc/tasks/{id}/review` per site, and a Confirm
all that is undone as one needs one batch. It applies the same
`review_task` with no categories, refuses a result that is not Ready (400) or
already decided (409), and is all or nothing.

### Additive row fields

- `GET /hc/basket`, `GET /hc/queues/dt-assignment`, `GET /work-items`:
  `village` (the first of the site's villages by name) and `village_count`,
  attached at the API layer (`hc_queues.with_villages`), so Home's queue reads
  never pay for it.
- `GET /hc/queues/in-progress`: `pending`, the assignment's pending sites one
  by one inside the caller's scope (task id, site, province, days waiting),
  which is what step 2 lists.
- `GET /hc/results`: `completed_at` and `days_waiting`.
- `GET /work-items`: `launch_date_shamsi`, and a `q` search over site ID,
  province and village name (also on its export and counts). Since UEP-11 it
  also matches the village code, and ignores removed villages.
- `GET /work-items/counts` (new): visible sites per `current_stage` plus
  `All`, with the list's `q` and `province_id`. This was chosen over adding a
  counts field because the list answers a bare array.

### Assignment owner, pasted list, move (UEP-114)

**Who assigns.** `hc_assign` and `dt_assignment` at edit: the PM. Coordinators
have them at view. One coordinator more assigns, in every province: the holder
of `assign_all_provinces`. No role can hold that feature. It is one row in
`user_feature_overrides`, and the partial unique index
`uq_one_assignment_owner` allows one row for it in the whole table. It is
written only by `services/assignment_owner.py` (`PUT /assignment-owner`, for
`assignment_owner` at edit); the Access pages neither list it nor accept it.
A change of role or status releases it.

**The scope is of the request, not of the person.** An assign route depends on
`core.access.require_assign(page)`, which lets in who has the page at edit, or
the owner; for the owner it sets `User.assigns_everywhere` on that request's
user, and `visibility.visible_province_ids` then gives every province. No other
route sets it, so the owner's results, reviews, Explorer and reports stay in
their own provinces. Home counts the owner's assign queues inside
`visibility.assigning_everywhere(user)`.

**Pasted list.** `POST /assignments/check` `{process, lines}` (at most 500)
answers per line `ready`, `blocked` with a reason, or `repeated`, and saves
nothing. Ready means the site is in the Assign list itself (`assign_check` asks
the same queue), so the two cannot disagree. Assigning uses the endpoints that
were there. `POST /hc/assignments` now locks the sites as the drive-test one
does, so the second of two people gets a 409.

**Move.** `GET /assignments/with-contractors?process=hc|dt` and
`POST /assignments/move` `{process, work_item_ids, contractor_id, reason}`, for
`reassign_work` at edit or the owner. All or nothing: a site whose result came
in the meantime refuses the move (409). Moved health checks make one new batch,
and an old batch left empty is deleted. The round and the villages are kept,
the contractor's clock starts again, and the reason is in the audit entry.
There is no Undo; move the sites back.

**Assignment history (UEP-115).** Health checks have a table of batches
(`GET /hc/assignments`). Drive tests have only `assignments`, one row for each
site, so `GET /assignments/drive-tests` (`services/dt_assignment_history.py`)
reads the batches from them: the rows of one person for one contractor that
were written within 30 seconds of each other. A send back opens a row for the
next round with the same contractor; it is not an assignment, and its result
counts for the one before it. A move is one: the site stands as *Moved* in the
old batch and with its own state in the new one. The scope is the province,
and every province for the owner.

### Not changed

There are no database changes. Every role guard, list scope, validation
message and confirmation dialog is as it was. "Ready" is cobalt, never green.

## 5h. Monthly Plan: two PIPs, set by the PM

`/monthly-plan`, on the UEP design system. The API is `api/monthly_plan.py`,
its rules `services/pip_board.py`.

| Page | Address | Who | Reads |
|---|---|---|---|
| Next month | `/monthly-plan` (`?year=&month=` for another month) | PM sets; other staff read | `GET /pip/board` |
| Your PIP / Your target | the same address | Coordinator / Contractor | `GET /pip/board`, for that month and the running one |
| This month | `?tab=run` | staff | `GET /pip/board` of the running month |
| History | `?tab=history` | who reads the Internal PIP | `GET /pip/overview?period=year`, `GET /pip/scorecard` |

**The month.** Every write is a POST under `/pip` with the year and month, and
only the running and the next Shamsi month are open.

1. `target`: a contractor shares its target, once a month. It is a `Submitted`
   row of `contractor_monthly_plans` and only fills in the PM's Contractor PIP.
2. `assign`: the PM gives a number to every coordinator (Internal PIP) and
   every contractor (Contractor PIP), for every stream. A Contractor PIP is
   `Approved` at once.
3. `answer`: a coordinator confirms each own PIP, or asks for another number
   with a comment.
4. `decide`: the PM keeps or changes a number, and that approves it. `remind`
   sends the open PIPs back to the top of the coordinators' notifications.

**What is stored.** `coordinator_pips` is append-only: a change is a new
version with who, when, the number asked and the comment, and one row per
coordinator, stream and month is current. Its sum is written to
`AcceptanceMonthlyTarget` on every assign and decide, so every dashboard still
reads one Internal PIP; months from before keep the number they had. Each
change is also in the audit log.

**What the board shows.** For each person and stream: the PIP, the work held,
the usual month (average of the last three closed months) and what is done. A
coordinator's work is that of their provinces, so a province without a
coordinator is in nobody's PIP. Contractors are DT contractors only
(`monthly_plan.is_dt_contractor`), never site contractors. A contractor gets its own row and no
coordinators. A month is late when, at today's pace, it ends under 95% of its
PIP (`frontend/src/pages/monthlyplan/board.js`).

`GET /pip/overview?period=year` adds `months[]` to each stream
(`OverviewYearMonth`): `plan` (in-force contractor plans summed, `null` when
none), `delivered` (`null` for a future month), `internal` (the stream's
Internal PIP; `null` for a contractor, although the endpoint is closed to
contractors anyway), `is_running`, `is_future`, and `contractors[]` of
`{id, name, plan, delivered}`. The `month` and `since_start` views carry
`months: null`.

## 5i. Explorer: a site's record (UEP-11)

All sites became **Explorer**: the list at `/explorer` and one record page per
site at `/explorer/sites/{work_item_id}` (`?village=V10232` highlights a
village). `/work-items` and `/work-items/{id}` redirect there. The Drive Test
dashboard left the Drive test rail at the same time; it is Insights ›
Dashboards (docs/design/navigation.md).

### The list: `GET /explorer/sites` and friends (UEP-11a)

Read-only, in `api/explorer.py` → `services/explorer_list.py`. The fixed
paths are declared before `/sites/{work_item_id}`.

| Endpoint | Answers |
|---|---|
| `GET /explorer/sites` | `{items, total, next_cursor}`. Params: `q`; `province`, `type`, `tech`, `dt_contractor`, `stage` (each repeatable), `late=true` (UEP-81); `sort` = `site` (default) · `province` · `type` · `tech` · `villages` · `dt_contractor` · `stage` (UEP-28); `dir` = `asc` · `desc`; `cursor`, `limit` (default 50, max 100) |
| `GET /explorer/sites/{id}/villages` | `[{code, name}]`, the site's hadaf villages; 404 outside scope |
| `GET /explorer/sites/filters` | `{provinces, types, technologies, dt_contractors}` the caller's own sites carry |
| `GET /explorer/sites/export` | the list's rows as .xlsx (with Stage and Days since UEP-28), same params, plus `ids` to narrow to a selection (≤ 20,000 rows) |
| `GET /explorer/sites/{id}/villages/export` | UEP-28: the record's village history as .xlsx — "Current villages" and "History" sheets; scoped like the record (403/404), audited (`EXPORTED`), text never written as a formula; needs the Exports feature |

An item: `{id, site_code, province, type, requested_technology: ["3G","4G"],
hadaf_villages, dt_contractor: {id, name} | null, village_match: {code, name, more} | null,
stage, stage_days, stage_late}` — `more` counts the site's other matching
villages; `stage` is the open journey step (`on_air` · `health_check` ·
`assigned` · `dt_done` · `sent_to_ict` · `acceptance` · `done`), `stage_days`
whole days in it (`null` when its start is unknown, and for `done`),
`stage_late` true only over that step's SLA (see *Lifecycle stage* below).

- **Scope** is `visible_work_item_ids`, the same rule as every list; filters
  and search are applied inside it, so they can only narrow it.
- **Search** matches site code, province name, and the code or name of a live
  هدف village (`village_match` names the first). The term goes through
  `digits.to_latin` and `normalize_persian`; the searched columns fold ي/ك and
  zero-width marks in SQL with nested `replace()` (PostgreSQL and SQLite alike).
- **Hadaf count** is one grouped subquery over live villages whose
  classification is in `kpi.target_values` (what `is_pure_target` accepts):
  the record page's count, held equal by a test.
- **Keyset paging.** The order is the chosen column (empty values last in
  either direction), then site code and id ascending; the cursor is those
  values, base64 JSON, and is refused (400) for another sort. The page reads
  `limit + 1` rows to know there is more.
- **Queries per request are fixed**: the هدف values, the total, the page, the
  SLA policy (once per request), and (when searching) the matched villages. A
  test holds 1 and 100 rows to the same count.
- **Stage sort** orders by the cached `lifecycle_stage` (in the chosen
  direction, unstaged rows last), then by `lifecycle_stage_since` ascending
  (oldest in its step first), then site code and id. The keyset cursor carries
  the date as a tagged JSON value. On PostgreSQL 16 with 4,201 sites a page
  sorted by stage measured p50 33 ms, p95 39 ms.

### `GET /explorer/sites/{work_item_id}`

Read-only, in `api/explorer.py` → `services/explorer.py` (loading) and
`services/explorer_journey.py` (pure rules, testable without a session).
`GET /work-items/{id}` is deliberately not grown: it keeps villages out, and
the assignment screens rely on that.

```json
{
  "id": 123, "site_code": "W4318",
  "status": {"step": "acceptance", "state": "in_progress"},
  "general": {"on_air_date": "2026-10-06", "dt_date": "2026-09-30",
              "site_contractor": "…", "dt_contractor": "…",
              "requested_technology": ["3G", "4G"], "province": "…", "site_type": "New Site",
              "hadaf_villages": 3},
  "journey": {
    "steps": [{"key": "on_air", "state": "done", "date": "2026-09-02", "gap_days": null}, "…"],
    "aging": {"total_days": 35,
              "oldest_pending": {"authority": "CRA", "days": 14, "villages": 2}},
    "lanes": {"ict": {"approved": 2, "total": 3, "done_on": null},
              "cra": {"approved": 3, "total": 3, "done_on": "2026-11-21"}},
    "sent_to_ict": ["…"]
  },
  "acceptance_started": true,
  "villages": [{"id": 9, "code": "V10232", "name": "…",
                "ict": {"status": "approved|pending|rejected", "phase": "…",
                        "filed_date": "…", "decided_date": "…", "days": 4,
                        "round": 1, "filed": true, "refiled": false},
                "cra": {"…": "same shape"}}],
  "counts": {"ict": {"approved": 1, "pending": 1, "rejected": 1}, "cra": {"…": "…"}},
  "village_history": [{"date": "2026-11-18", "kind": "removed",
                       "villages": [{"code": "V20022", "name": "…"}],
                       "status": "ignored", "decided_by": "…", "decided_at": "2026-11-19"}],
  "workflow": {"current_stage": "DT Done", "active_drive_test_id": 3, "dt_submission_date": "2026-09-30"}
}
```

- **Scope** is `explorer_work_item_ids`; a live site the caller may not see is
  403 (the no-access screen), an unknown one 404.
- **Queries:** a fixed number however many villages: the work item with its
  graph (`selectinload`), the villages with their acceptance rows, and the
  site's rounds and request letters as plain columns. A test holds 1 and 20
  villages to the same statement count.
- **Days** are whole Tehran days (`jalali.tehran_today`, `tehran_day`), never
  negative; a missing date makes every count that needs it `null`.

### Where each field comes from

| Field | Source |
|---|---|
| On air date | `launch_date_gregorian`, else `launch_date_shamsi` parsed |
| DT date | `dt_date_gregorian`, the date the DT dashboard counts by |
| Site contractor | `site_contractor_id` (CPM column 31) |
| DT contractor | `dt_sc_contractor_id` (CPM column AV) |
| Requested technology | `requested_technology` through `tech_parser` |
| Hadaf villages | live villages passing `cpm_columns.is_pure_target`. For a DT-done site this is exactly the acceptance universe (`in_dt_done_universe`); before the drive test it still counts the site's villages rather than reading 0 |

**The step path follows the process** (confirmed in UEP-11a: no site has a
health check or assignment dated before its on-air date; 569 have a DT date
before it, shown with a "—" pill). A site goes on air first: the health
check pool is every on-air site whose drive test is not Done. So the steps are
On air → Health check → Assigned → DT done → Acceptance. A step is done when
it, or any later step, is done (a drive test seeded Done from CPM proves the
site was assigned). Dates: on air as above; health check is the latest
`hc_tasks` row with a Ready result (`completed_at`), falling back to the legacy
`health_checks` table; assigned is `relevant_assignment().assigned_at`; DT
done is `dt_date_gregorian`; acceptance is the date the last village became
fully approved (the latest ICT and CRA verdict date), when every village has
one. Acceptance starts when the drive test is Done. Since UEP-28 total aging
runs from the **health check done date** to today (to the acceptance done date
once done); without a health check date, `total_days` is `null`. `lanes` reuse
`counts()`; a lane's `done_on` is its latest approval date once every village
is approved for that authority (`authority_done_on`, which
`acceptance_done_on` now builds on). The badge (`status`) is always the open
step of these same steps.

**A village side** is My Work's state (`villages.ict_status` / `cra_status`
read through `my_work_status.display_status`), in three words with a phase:

| Code state | Shown | Phase | Dates |
|---|---|---|---|
| approved | Approved | `decided` | decided = `authority_verdict_date` (the answer letter's date in `acceptances`); filed = the newest request letter sent on or before it; days = filed → decided |
| filled | Pending | `with_coordinator` | filed = the pending submission's `submitted_at`; days since |
| returned | Pending + Returned chip | `returned` | the returned round's `reviewed_at`; days since |
| waiting or rejected, with an unanswered request letter | Pending (+ Re-filed when round ≥ 2) | `with_authority` | filed = the request's letter date, else `sent_at`; days since `sent_at` |
| rejected | Rejected | `rejected` | decided = the latest rejected technology's date |
| waiting | Pending | `not_filed` | days on My Work's clock (latest submission or review, else the DT date) |

A request is unanswered while no non-withdrawn submission for the side was
recorded on or after it, the rule in `acceptance_requests`. Fully approved
means both sides approved, which is the existing `village_verdict`.

### The page

`ExplorerFrame` is the layout route of both pages (UEP-81): the band, the top
bar (`ExplorerSearch`, whose text is `?q=`) and the outlet. `ExplorerList`
(`useSiteList`, `ListFilters`, `SiteTable`, `BulkBar`; its URL, words and
back-navigation memory in `listModel.js`) and `SiteRecord` (`useSiteRecord`, one
request): `SiteHeader` (`useListWalk` steps through the list the person came
from), `SitePassport`, `SiteJourney` with `VillageTable`, and `SitePanel`, the one
side panel for a letter, the history, all villages and the forms of the open step
(`ActionForms`: assign, submit DT, return, DT review). Words and rules stand apart
from the components in `explorerModel`, `journeyModel`, `letterModel` and
`historyModel`. Every link to a site goes through `lib/explorerLinks.js`.

### Letters and history of a site (UEP-81)

- **Letters** (`services/explorer_letters.py`): the letters behind the confirmed
  ICT and CRA answers of the site, `letters[]` on the record, and `letter_id` on
  each answer. A filing that still waits for validation is not one of them.
- **Who may read a file:** whoever may open the site. The My Work evidence
  routes need a My Work role, so Explorer has its own read-only ones,
  `GET /explorer/sites/{id}/letters/files/{file_id}` with `/sheet`, `/email`,
  `/email/attachments/{i}` and `/download`. Each checks the site's scope first,
  then that the file belongs to a letter of that site (404 if not).
  `services/evidence_files.py` reads the file for both. Villages of other sites
  on the letter are counted, never named.
- **History** (`services/site_events.py`, `GET /explorer/sites/{id}/history`):
  one list, oldest first, of `{at, block, round, event, detail, authority, user,
  company, villages, letter}` from the tables that hold each step, with the user
  of an imported or older step from `audit_logs`, or null. The server sends
  facts; the words are in `historyModel.js`. A contractor gets no batch numbers.

### Lifecycle stage (UEP-28)

The list sorts every site by its open journey step in SQL, but the step facts
include a Shamsi on-air date only Python can parse, so the stage is cached on
the work item rather than recomputed as a second SQL definition:

- `work_items.lifecycle_stage` (smallint, index in
  `explorer_journey.STAGES`, 6 = done) and `lifecycle_stage_since` (date the
  open step's clock started), indexed together. Migration `a8c4e2f7b913`.
- **One rule.** `services/lifecycle_stage.compute` builds the steps with
  `explorer.journey_steps` — the record page's own `_step_facts` →
  `build_steps` — and `explorer_journey.open_step`, in a fixed number of
  queries per 500 sites. Neither value depends on today; the list derives
  `stage_days` as today − since. A parity test compares every listed site
  with its record.
- **Kept in sync in one place.** A `SessionLocal` listener notes every work
  item a flush touched through a fact (the work item, its villages, HC tasks,
  legacy health checks, assignments, submission items and batches) and
  refreshes exactly those in `before_commit`, inside a savepoint, so a fault in
  the cache is logged and never blocks the business write. Safety nets: rows
  still NULL are filled at start-up (`bootstrap.init_db`), and the hourly jobs
  (`daily_jobs`) refresh all (≈2 s for 4,201 sites).
- **Late** (`lifecycle_stage.stage_sla_days`, from Admin › SLA):
  health check = `hc_assign` + `hc_check` + `hc_decide`; assigned =
  `dt_assign`; dt_done = `dt_test` + `dt_review`; sent_to_ict = `submit_cycle`;
  acceptance = max(`ict_file`, `cra_file`) + `validate` + max(`ict_reply`,
  `cra_reply`); on air and done have none and are never late.

### Village history (UEP-28)

`services/explorer_village_history.py`: the site's `cpm_change_requests` of
type `village_qty`, newest first by import batch date, one event per kind
(a request may both add and remove). `status` maps Accepted → applied,
Ignored → ignored, Pending → pending; `decided_by` is the PM's name. Two
queries (requests joined to their batch, then the names). Removed villages
were stored as bare codes until UEP-28; `cpm_import._detect_removed_villages`
now stores `{"village_code", "village_name"}`, and `cpm_apply` and the
Validate CPM tab read both shapes. An old code-only removal shows its name
only when the village is still on the site. There is no "site created" event:
a work item has no link to the import that created it. Applying a removal
still hard-deletes the village and its acceptance rows (open decision: soft
delete).

### Database

One column: `work_items.site_contractor_id`, nullable, FK `contractors.id`,
indexed (migration `a7c3e9d2f514`). See §3.

## 5j. Submissions to ICT (UEP-21)

Every two weeks the team sends ICT HQ an official MTN letter with an 18-column
Excel list of the villages whose drive test is done. Drive test > Submissions
(`/submissions`, `services/submissions/`, `api/submissions.py`) prepares that
list, records what went, and follows up what ICT HQ has not registered.

**Our record is the source of truth.** `submission_batches` (one MTN letter,
plus the two optional onward letters) and `submission_items` (one village in
one batch) say what was sent. ICT HQ's Mojri tracker runs about a month late,
so reading "not in Mojri" as "not sent" would send villages twice. Mojri is
read only to *confirm*: it never makes a village unsent, and it never writes
acceptance (section 5d still holds).

Definitions (`services/submissions/`):

* **Universe**: live, pure هدف villages whose work item is drive-test done:
  `acceptance_universe.dt_done_universe`, the same condition Lifecycle Gaps and
  the Acceptance dashboard count over. A site seeded Done by the first CPM
  import and a site approved in the app both carry `dt_status = 'Done'`; a
  Submitted, Returned or Rejected drive test does not.
* **Active item**: not superseded. A partial unique index allows one per
  village. A draft locks its villages; cancelling it supersedes its items,
  which releases them. "Send again" supersedes a sent item.
* **Ready**: in the universe, with no active item. One reason each, first match
  wins: `resend` (a sent item superseded by Send again), `became_target` (its
  key is in `cpm_village_sightings`), `new_dt` (the site's drive test was
  approved in the app and none of its villages has an active item, so the whole
  site goes), `missed` (everything else).
* **Sent**: an active item in a sent batch, or with no batch at all ("sent
  outside UEP": found in Mojri, never sent through UEP).
* **In Mojri**: the village reads `in_tracker` on the ICT side, or a Mojri
  import already stamped `mojri_confirmed_at`. `needs_look` does **not**
  count: it covers a refusal ("no", "رد") as well as an unreadable cell.
* **Late**: sent, not in Mojri, and `sent_at + mojri_follow_up` days is on or
  before the **latest Mojri file's date** (`mojri_import_runs.file_date`),
  never today. A Mojri file nobody refreshed pauses the count by itself.
  **Stale**: today is more than `mojri_follow_up` days past that date.

SLA policies carries the two clocks: `submit_cycle` (14 days, last batch sent
to next batch sent) and `mojri_follow_up` (30 days, sent to in Mojri).

**Hooks elsewhere** (the only places this module reaches out):

* *CPM import* records every non-هدف row's key in `cpm_village_sightings`
  (first sighting only), and refreshes `villages.county / district /
  rural_district` (a site's villages can sit in different counties; the site's
  columns hold the first row's). An accepted village-quantity change that adds
  a pure هدف village whose key was never sighted to a DT-done work item sends
  the site back to drive test: `dt_workflow.reopen_for_new_villages` closes the
  active assignment and drive test and clears `dt_status`, with no contractor
  chosen, and an audit entry. (`open_next_round` does not fit: it needs an
  active assignment, which a CPM-seeded DT-done site never has, and it keeps
  the same contractor.) A village that was اقماری before is Ready as "Became
  هدف" instead. `app/scripts/seed_sightings.py` seeds the table once from the
  CPM workbooks kept in the database (`cpm_import_batches.source_sha256`).
* *Mojri import* takes the file's date, lists drive-tested villages in the
  template too (`template_scope` is a superset of `comparison_scope`, so the
  Lifecycle Gaps card does not move), and on commit stamps confirmations and
  records "sent outside UEP" items (`services/submissions/mojri_link.py`).
* *Home*: `submit_to_ict` and `ict_mojri_follow_up` on the Drive test card (Home-
  only queues, `types.HOME_ONLY`), for the PM and the owner only (`action_queues/sources/submissions.py`). The second
  is keyed apart from `ict_follow_up`, the PM's follow-up of ICT's verdicts.
* *Explorer*: a "Sent to ICT" step between DT done and Acceptance, with the
  batch, its letters and the Mojri state.

**Counts** come from `services/submissions/counts.py` alone: the view tiles,
the side panel, the rail badge (Home's `submit_to_ict`) and Home's rows.

**Sharing chosen villages** (UEP-83, `services/submissions/share.py`): a
selection of village ids, read as a batch when it is exactly one. Every village
must be visible to the caller, or the whole request is 404. A link belongs to
one batch **or** to a set of villages (`submission_package_link_villages`, one
row per village; a check constraint keeps it to one of the two), lives 7 days,
opens only for signed-in users who may act in Submissions, and can be turned
off. ZIPs are streamed in parts.

**Letters after sending** (UEP-83): `POST /submissions/batches/{n}/letters/{kind}/file`
adds or replaces the file of a letter that is on record. The number and the date
of the MTN letter are fixed when the batch is sent.

**The contractor's view** (UEP-83, `GET /submissions/mine`, `services/submissions/mine.py`):
sites whose drive test is theirs, each village submitted (an item in a sent
batch, sent outside UEP, or in Mojri) or not. It carries the batch number and
the letter date, never the letter's number or file. It is the one route of this
router that a contractor may call.

**Roles**: area `submissions` in the permission map (PM, Coordinator, Viewer).
Acting is the PM's and the owner coordinator's (`submission_settings`, set by
the PM). Other coordinators read their own provinces only; Viewer reads all.
Letter scans go through `evidence_store`, the one storage path.

## 5k. Acceptance cases (UEP-22)

The brief calls this "§5f Acceptance cases"; §5f was already UEP Home, so it
is §5k here. Filing (`/filing`) used to be My Work's five-status tabs; nobody
kept it current, every village showed CPM's old DT date as its age, and after
a rejection nobody knew who had to act. It is now a focus inbox of **cases**
(`services/acceptance_cases/`, `api/acceptance_cases.py`).

### One ICT and one CRA case per village, three states

```
waiting  ──approved──▶ approved
   │  ▲
rejected │  fixed (back to the contractor, clock restarts)
   ▼  │
rejected ──owner change (PM/coordinator)──▶ rejected
```

Since UEP-82 "fixed" has two steps: see "Recovery" below.

* **Universe**: live, pure هدف, drive test Done, **on air**
  (`acceptance_universe.dt_done_universe` and `my_work_scope.onair_clause`),
  one village per site, site type and village code
  (`action_queues.sources.acceptance.one_per_village`). Lifecycle Gaps counts
  the same villages without the on-air rule; its figures do not change.
* **Waiting** is always a **contractor**'s basket. **Rejected** sits in the
  basket of its category. **Approved** leaves every inbox.
* **Whose basket** (`scope.case_contractor`, UEP-34), first that applies:
  1. the contractor who did the site's drive test, when the drive test in
     force was approved in the app under an assignment;
  2. else `work_items.site_contractor_id` (CPM's site contractor);
  3. else the CPM DT contractor.

  A case stores no contractor, so the basket follows the site. A later
  imported drive test supersedes the app's, and rule 1 no longer applies.
  **Filing follows the basket** (`scope.fileable_villages`): a contractor files
  a letter only for villages whose basket is theirs, so one who held the site
  earlier cannot, and a site contractor can without any drive-test link.
* `acceptance_cases` holds the state, `basket_role`, `category_id` and
  `state_since`; `acceptance_case_events` is the append-only history
  (created, approved, rejected, fixed, comment, basket_changed), written by
  `transitions.py` -- the only code that changes a case. Submissions to ICT HQ
  are read live from `submission_items` for the timeline rather than copied.
* The verdict itself is still the submission rounds and `acceptances`
  (§5): a case adds whose basket it is, since when, and the latest word.

### Reasons and owners (UEP-82)

* A row of `acceptance_rejection_categories` is a **reason** of one
  `authority`; `basket_role` is the owner it brings, null for "Other", whose
  owner is picked by hand. Labels are unique per authority.
* **The case decides the owner.** `acceptance_cases.basket_role` is what every
  basket, badge, report and notification reads, never the reason's. A new
  owner for a reason in Admin moves only the open cases that still have the
  reason's own owner.
* `acceptance_cases/reasons.py` holds the rule (who may pick, when a comment
  is needed), `owners.py` the one map from role to name.
* `transitions.change_basket` takes reason, owner and comment; `state_since`
  restarts only with a new owner.
* The seven UEP-22 categories below have authority null and `active = false`.
  Cases and history still point to them.

### Recovery (UEP-82)

```
rejected ──recovered (owner)──▶ rejected, recovery_since set ──approve──▶ waiting
   ▲                                      │
   └────────── recovery_returned ─────────┘
```

`acceptance_cases/recovery.py` is the only caller of `transitions.fix`, so no
path skips the approval. While `recovery_since` is set, the case has left its
owner's basket and the filing counts; a letter or a second recovery answers
409. It counts in `ict_to_validate` / `cra_to_validate`, due on the SLA step
`validate` (`recovery_checks.py`). A PM's or coordinator's own recovery is
approved in the same transaction. Files are kept on the `recovered` event.
`POST /acceptance/recoveries/review` decides many cases at once and is
idempotent by `request_id`.

`POST /acceptance/villages/resolve` (`pairs.py`) turns up to 500 pasted lines
into villages by site and village code together, because a village code alone is
not unique. A village outside the caller's scope is "not found".

### Categories before UEP-82

`acceptance_rejection_categories` (code, label, basket_role, sort, active),
seeded by the migration: Parked → PM, NWG R&D → NwgPlanning, Contractor → the
case's contractor, CPG PSO → **CpgPso** (a team role created for this; it owns
no health-check category), CPG PMO → CpgRolloutPM, CPG Power → CpgPower, MS →
ManagedService. `core/deps.TEAM_BASKET_ROLES` names the team roles; a team
role sees only rejections in its own basket, in every region, and can comment
and mark Fixed. A backfilled rejection has no category ("Needs category",
visible to PM and coordinators) until one is set by a basket change.

### Clocks and the comment rule

* **Days in basket** = today − `state_since` (Tehran calendar). A waiting
  case starts at the village's Submissions `sent_at`, else the drive test's
  approval in the app (`drive_tests.coordinator_reviewed_at`), else -- a
  **legacy** case -- CPM's drive-test date (`dt_date_gregorian`, unless it is
  in the future), else `villages.first_seen_at`, else the first
  `cpm_import_batches` row. So Home, Status, Explorer and Acceptance count one
  village from one day.
  A waiting case that has never moved follows a later send (`sync.refresh_waiting_starts`).
* **Over SLA**: days in basket > `acceptance_basket` (SLA policies, 14).
* **Stale**: an open case with no comment, or none within
  `comment_freshness` (7) days. Any role's comment counts. Flagged in the row,
  the status box, the No comment tab, Home and the Baskets grid.
* **Age buckets** (Baskets): under 3 months (≤ 90 d), 3–6 (91–182),
  6–12 (183–365), over 1 year.

### Saving, and the validation link

`update.save` takes one choice for 1–500 villages in one transaction; a
comment is required (400), a rejection needs a category, a verdict needs a
letter number, Shamsi date and file. A `request_id` already applied by the
same user is answered as applied (idempotent retry). Waiting on a rejected
case is "Fixed". A verdict goes through `acceptance_letters.file_letter`, the
one path for every ICT/CRA letter, which calls `validation_link`:

* a PM's or coordinator's letter is decided at once, so the case moves now;
* a contractor's is a pending round: the case keeps its state, shows "In
  validation", and gets a comment carrying the filing and the proposed
  category. When a coordinator confirms the round in ICT/CRA validation
  (`/acceptance/letters/review`, items may carry `category`), the case moves
  and the coordinator's category wins -- a contractor cannot shift blame by
  picking the wrong team. A returned round leaves a comment with the reason.

Letter files go through `evidence_store` (§5, "Letters, evidence, and dates").

### Creating cases

`sync.ensure_cases` creates the cases a village is owed, mapping the cached
side status: Approved → approved (with the letter of its latest validated
round), Rejected → rejected without a category, anything else → waiting. It is
idempotent, runs for one site when its drive test is approved (UEP-34), once at
deploy (`python -m app.scripts.backfill_acceptance_cases`)
and on every Filing, Baskets and Home read, so new universe villages get cases
without a job.

### One count

`counts.py` is the only place a case number is made: the inbox tabs
(all / waiting / rejected / no_comment), the Filing rail badge
(`acceptance_filing`: both inboxes), Home's queues (`ict_pending` /
`cra_pending` for PM, coordinators and regional managers; `ict_case_waiting`,
`cra_case_waiting`, `case_rejected_contractor` for a contractor;
`case_team_basket` for a team role, each with over-SLA and no-comment
figures) and the Baskets grid all filter the same `scope.load_cases` rows.
`tests/test_acceptance_cases.py` holds inbox = Home = Baskets.

**Filing counts leave out villages in validation (UEP-37).** A contractor's
filing keeps the case open until it is confirmed, so `_pending` and `_waiting`
skip `in_validation` rows. Every open village of an authority is in one badge:
Filing (`{ict,cra}_pending`; a contractor's rail badge is the rail-only
`{ict,cra}_case_filing`) + Validation (`{ict,cra}_to_validate`) = open cases.
For PM and coordinators Filing is the contractors' work, so the rail draws it
in grey (`mutedQueues` in `appRegistry.js`).

### Who sees what

| Role | Filing | Can |
|---|---|---|
| PM | every region | everything; lands directly; change basket |
| Coordinator | own regions (`visibility`) | record verdicts (lands directly), comment, fix, change basket; confirms contractor filings in validation |
| Contractor | own sites: waiting, and Contractor-category rejections | comment, record verdicts (to validation), fix own Contractor rejections |
| Team roles | their basket, every region | comment, mark Fixed |
| Viewer | every region, read-only | -- |

Baskets (`/insights/acceptance-baskets`): PM, coordinators (own regions),
Viewer. Permission-map areas `acceptance_cases` and `acceptance_baskets`;
the old `acceptance_workspace` area still guards the My Work API.

Explorer's acceptance details show each side's case (state, basket, days).

## 5l. Data import (UEP-29)

Admin › Data loads drive test and acceptance history that was collected
outside UEP, for the first load and for big corrections. Code:
`services/data_import/` (one job per module: `columns`, `template`, `reader`,
`current`, `validate`, `diff`, `batches`, `confirm`, `apply_dt`,
`apply_acceptance`, `undo`, `exports`) and `api/data_import.py`.

**Merge only.** An empty cell changes nothing. A value where UEP is empty is
New; the same value is No change; a different value is a Conflict that the
PM decides (Keep UEP / Use file) before Confirm is allowed. Comments are never
conflicts: a new one is added. A verdict with a letter date but no letter
number is filed as `NO-LETTER` (agreed with the PM); the blank cell never
replaces a letter number UEP already holds.

**Keys.** Rows match on site code + site type + village code through
`mojri_tracker.match_key`, never internal ids. Drive test columns are per
work item: the one non-empty value of each column across its villages;
disagreeing villages refuse that site's drive test.

**Staging.** `import_batches` / `import_rows` / `import_changes` hold the
preview, so Confirm never re-reads the file. Confirm refuses when a staged
UEP value changed since the preview. On Confirm each record the batch creates
or changes is written to `import_changes` as an `effect` row; Undo reads only
those, newest first, and reverses a record only while it still holds what the
batch wrote.

**One status truth.** Confirm writes the records the app writes: an imported
HC task (`source = import`, one `IMP-{n}` HC assignment per batch) so
`assert_ready_for_dt` holds unchanged; a new official assignment and drive
test (the previous active ones become inactive, never deleted);
`work_items.dt_*`; a validated `AcceptanceSubmission` (source `Import`) for
every requested technology, projected by `acceptance_workflow._project`,
statuses rebuilt by `recompute_authority_statuses`, then the case moved by
`acceptance_cases.transitions` (rejections go to the category's basket).
`refresh_stage` runs per site. Nothing calls `notify` or the mailer.

**Problematic.** DT result Problematic sets `dt_status` and
`dt_problem_category`; with a DT date the drive test is recorded as Rejected
(reviewed), so the site reads Assigned again rather than flooding the review
queue.

**Undo and the imported HC.** Drive tests and assignments are deactivated and
submissions Withdrawn. The imported HC task is removed, since it records no
real check; the audit log and change log keep its trace.

## 5m. Bug round 2 (UEP-40)

### Dropdowns flip upwards

`components/Select.jsx` measures on open: `menuHeight(options, search)` (32px
an option, 280px at most, plus the search box and the menu's padding) against
the room under the trigger. When the menu does not fit below and there is more
room above, the wrapper gets `is-up` and the menu sits above the trigger
(`shell.css`). No portal: a menu inside a card with `overflow: hidden` (the
Tests card's decision bar) stays inside the card by opening the other way.

### Drive test resend comment

`drive_tests.contractor_comment` (text, nullable). A site is *sent back* when
its latest drive test is Returned or Rejected (`services/workflow.was_sent_back`,
`DT_SENT_BACK_STATUSES`). Resending such a site needs a comment: both submit
endpoints (JSON and upload) answer 422 "Say what you changed before sending it
again." without one. The comment is stored trimmed and written to the audit
row. Drive test › Tests shows it on round 2 and later, before the batch code.
Explorer's workflow block carries `dt_sent_back` so *Send drive test* asks
for it too.

The Tests page has no tabs. `view=with` is a read-only filter line (Home's
"DT with contractors" deep link); `view=reviewed` opens History, which has a
"Reviewed drive tests" view beside "Your recent actions". The server's
`tab=with` and `tab=reviewed` stay: those two callers use them.

### The contractor's Returned queue

`acceptance_cases.scope.returned_submissions` maps each (village, authority)
to its latest returned round; `load_cases` marks waiting rows that came back
(`CaseRow.returned`). The new queue `case_returned` ("Correct returned
villages", short label "Returned": a coordinator can return too) counts them
for the contractor, holder self, and opens `/filing?tab=returned`, which lands
on `/filing/ict?bucket=returned` and moves on to CRA when ICT has none.
`_waiting` leaves returned rows out, so a returned village is in Returned, not
in "Waiting for ICT/CRA". The Filing rail badge is unchanged: it already
counted every case not in validation.

### The pipeline uses the dashboard's contractor

`performance/facts.py` attributes a site to
`drive_test_analytics.effective_contractor_id` (the live in-app assignment,
else CPM's subcontractor), as the Drive test dashboard does. A contractor's
own area is exactly the work items `visibility.visible_work_item_ids` gives
them (`Facts.cells_of`). Each cell also folds `full_open` (DT done, not fully
approved) beside `ict_open` and `cra_open`; `/kpi/area` returns
`full_pending`, `ict_pending` and `cra_pending` in the totals and in each
row's `pending`, and the Area tab shows them as a second group.

### Admin › Reasons

Lists people pick from, kept as data:

* **ICT rejection** and **CRA rejection** (one list until UEP-82): the
  existing `acceptance_rejection_categories`. Each has an owner ("Other": none): the village's contractor, a role
  flagged `is_category_owner`, or a team role that already owns a basket
  (CpgPso). A new owner for a category with open villages answers 409 until
  the admin confirms; then the villages move with `transitions.change_basket`
  and the audit row lists the case ids.
* **DT send-back reasons** and **validation return reasons:** the new
  `workflow_reasons` table (kind, label, sort, active, needs_note; a check on
  kind; index on kind and sort), seeded by the migration with the lists the
  code held before. A return reason with `needs_note` (Other) needs a note on
  the server too.

No hard delete: `active = false` hides a row from the pickers, and decisions
keep the reason's text, so history keeps its wording. Feature `reasons`: Admin
edits, PM views. `GET /admin/rejection-categories`, `/admin/reasons/{kind}`
(and `POST`/`PATCH`) are the admin API; the pickers read the active rows from
`GET /reasons/dt-send-back` (DT review) and `/reasons/validation-return`
(validation), cached per session in `lib/reasons.js`.

## 5n. Filing history, notifications and the PIP card (UEP-41)

### Filing history: `GET /acceptance/filings`

ICT and CRA results have two tabs, **To do** and **History**
(`?view=history`). History lists **filing rounds** -- `acceptance_submissions`
rows, one per letter filed for a village and authority -- for one Gregorian
month (`?month=YYYY-MM`, Tehran month bounds), newest first, 50 a page with a
keyset cursor (`submitted_at|id`). Filters: `status=all|waiting|confirmed|returned`
(Pending, Validated, Returned; Withdrawn rounds never show) and `q` (village
name or code, site, letter number). Code: `services/acceptance_cases/filings.py`.

- **Scope** is Filing's: PM everything, a coordinator their CRA regions, a
  contractor the villages of their cases (`scope.case_select`, the read kind).
  Basket teams have no Filing, so 403.
- **Staff entries are rounds too.** Every letter goes through
  `acceptance_letters.file_letter`; a PM or coordinator letter is recorded by
  `flow.record_decided` as a submission already Validated (source
  Coordinator), so it shows as Confirmed, "Recorded by".
- `GET /acceptance/filings/{id}` is one round read-only: per-technology
  results, letter, evidence (the validation viewer's file shape,
  `acceptance_validation.evidence_file`), the filer's comment (the case event
  that carried the round), and **This filing**: the village's rounds for that
  authority as a chain -- Filed, Returned (reason), Filed again, Confirmed.
- Index `ix_acc_sub_authority_submitted (authority, submitted_at)` serves the
  month list; `(village_id, authority)` was already covered.

### CPM history and corrections (UEP-104)

History is one list of two sources, in one form (`acceptance_cases/filed.py`,
`Filed`): filing rounds (`source: uep`) and `cpm_acceptance_records`
(`source: cpm`, with negative ids). `month=all` lifts the month.

- **`cpm_acceptance_records`**: one row each time a CPM file says something new
  of a village and authority (status, technologies, letter, comment). A file
  that says the same adds nothing. `services/cpm_acceptance_history.py` writes
  them during the import. Workbooks imported before UEP-104 are read by the
  hourly job, each once (`cpm_import_batches.acceptance_read_at`); after an
  Erase there is nothing left to read.
- `GET /acceptance/filings/{id}`: `chain` is the whole story of the village for
  that authority (`village_story.py`), CPM and UEP, oldest first.
- **`POST /acceptance/filings/{id}/correct`** (`correction.py`): PM, or the
  coordinator of the province; anybody else gets 403. Only the result that
  counts today, and only while nothing waits for a check (409). It takes effect
  at once: the round or CPM record is changed in place, the verdicts are
  projected again, and the case moves with a `corrected` event that holds the
  old and new values and the reason. `can_correct` in the detail says whether to
  offer it.
- **Ranking** counts a corrected result as what it is now.
- **`GET /acceptance/village-list/export.xlsx?authority&view=todo|history|validation|basket`**
  plus the page's own filters: one row per village (`services/village_export.py`,
  feature `exports`, recorded as an export).

A comment is required for a rejected village only (`acceptance_cases/update.py`).

### Modify record (UEP-110)

On screen the feature is *Modify record*; in the code it is a correction.

A PM (all sites) or a coordinator (own provinces, `visible_work_item_ids`)
corrects any value of a site. Code: `services/record_corrections/`, routes in
`api/explorer_corrections.py`, panel in `pages/explorer/correct/`.

- `GET /explorer/corrections?ids=` gives every value with its `source` (`cpm`,
  `uep` or `corrected`, the last with what CPM says) and the lists of the fields.
  `POST /explorer/corrections` takes the changes and the reason, in one
  transaction, under the site and village locks. `POST /explorer/corrections/files`
  checks and holds one file; its token (`scan_tokens`) is spent by the save.
- **One truth.** A correction writes through the records the app itself writes:
  an assignment, an approved drive test, a filing round, `acceptances`, the
  case. No page reads a correction instead of the record.
- **`cpm_kept_values`** holds the values that UEP keeps instead of the CPM
  file's (`services/cpm_kept.py`). The import skips such a value and notes what
  the file says. Setting a value back to CPM's removes the row. A kept
  technology raises no change request.
- **`record_corrections`** has one row per site and save: who, when, why, and
  every old and new value. Site history reads it (`record_corrected`). The case
  events of the same save carry `record_correction` in their meta, so the
  history does not tell it twice.
- **ICT and CRA** (`answers.py`): the round that counts is corrected in place; a
  missing answer, or one that only CPM has, gets a round of its own, confirmed;
  an answer that goes back to Waiting leaves its round, and an empty round is
  withdrawn. Refused with 409 while something waits in Validation.
- **Files.** A letter's files change on every round of the site with the same
  letter. Removed bytes go with the clean-up of files that nothing names.

The filling panel's own history (`GET /acceptance/cases/{id}/history`) now
has **filed** and **returned** steps of their own: a contractor's filing (who,
technologies, letter) and a validation return (who, their role, the reason),
where they used to be plain comments. The panel shows one status pill and the
latest event; the full history opens in a popover.

### The notification center: `/me/notifications/feed`

A header bell for **contractors, basket teams, coordinators and the PM**.
Viewer, regional manager and admin get `enabled: false` and no bell. It
replaces UEP-37's Updates bell and `GET /acceptance/updates` (removed).

- **The feed is derived, never written.** `services/notifications/feed.py`
  reads records that already exist, one function per source, into one item
  shape (`key`, `kind`, `title`, `place`, `sub`, `at`, `target`):
  case events on the caller's cases (contractor, team); filing rounds returned
  to a contractor (`sub:{id}:returned`) or waiting for a checker
  (`sub:{id}:filed`); drive tests confirmed or sent back for the contractor
  who held the site (`dt:{id}:confirmed|sent_back`), and submitted or sent
  again for checkers (`dt:{id}:submitted`). The last 30 days, at most 60,
  newest first. Scope is each person's pages; nobody hears of their own
  action. "To check" items show only while the round or drive test is still
  waiting. An item whose moment is still ahead (an imported verdict is
  stamped at noon Tehran on its day) waits until it has come.
- **Read state is stored, per user, on the server** (`services/notifications/reads.py`):
  `users.notifications_read_all_at` and `notification_reads(user_id, item_key, read_at)`,
  unique per user and key, rows older than 30 days pruned on write. An item is
  unread when it is newer than `read_all_at` and has no row.
  `POST /me/notifications/read {keys}` and `POST /me/notifications/read-all`
  (204). The digest opt-out at `GET`/`PUT /me/notifications` is unrelated.
- **The old `notifications` table** (written by `audit.notify`) is not read or
  written by this feed. It is left as it was.
- The browser polls every 60 s while the tab is visible and again on focus;
  marking read is optimistic and rolled back with a toast if the call fails.

### The PIP card: plan, actual and gap, like with like

`/acceptance/progress` gives each stream month, beside the plans, each plan's
own **actual**, **gap** (actual - plan) and **expected today** (the plan
prorated by day, rounded down; the whole plan once the month has closed), plus
`contractors_with_plan` / `contractors_total` for staff and `plans_waiting`,
`plan_submitted`, `contractor_plan_approved_on` for a contractor.

**The like-with-like rule.** Each row's actual is counted over the same scope
as its plan. The Internal PIP is programme-wide, so its actual is the
programme's approvals. Contractor plans have no province or region
(`contractor_monthly_plans` has none), so for a coordinator (or anyone whose
provinces are narrowed) the Contractor PIP row is the plans of the drive-test
contractors working in their provinces, and its actual is those contractors'
approvals everywhere. The card's Approved to date stays the reader's own scope.
With a province filter there is no plan (`plans_available: false`) and the
card shows actual only. A contractor gets only its own plan and approvals,
never the Internal PIP (`internal_*` are null).

## 5o. Budget (UEP-92)

Insights > Budget (`pages/budget/`, `api/budget.py`, `services/budget/`) compares
the **allocated budget** (the money ICT gives per Shamsi year) with the
**assigned budget** (the cost of the sites assigned) and with what was used,
tested, accepted and depreciated. The rules in words: `docs/user-guide/budget.md`.

* `sources.py`: the four Excel files, as data: columns, template, reading, errors by row.
* `files.py`: preview, bring in, take out. A file is one row of `budget_files`
  with its rows as JSON; the newest one not taken out is in use. The original is
  kept in the evidence store.
* `calc.py`: prices and the moves between years, on plain values, no database.
* `figures.py`: UEP's jobs into `calc`, and the answer of the page and the Excel.

Amounts are whole rial in the files and the calculation, billion rial in
`GET /budget`, trillion rial on the page. Nothing is stored but the files: every
answer is worked out from the sites as they are now. The page is refused (403) to
someone who sees some provinces only, because the total would be wrong for them.

## 5p. The phone (UEP-93)

On a phone UEP is there to see and to export. The code is `frontend/src/phone/`;
the rules of its look are in docs/design-system.md, "Phones".

**Two pages, one address.** `App.jsx` gives each route both pages
(`bothPages`) or only the computer's (`computerPage`); `usePhone()` chooses.
Each is a file of its own, so a computer never loads the phone's pages. The
phone adds no endpoint: it reads what the computer's page reads, and shares its
models (`pages/**/model.js`), so a number and its colour cannot differ.

**Where it starts.** `homeFor()` still decides. If that is a page for work,
`phoneHomeFor()` takes the first of Home, Explorer and Insights the person has.
Home groups the queues of `GET /me/home` by step (`phone/home/steps.js`); a
queue it does not know stays in its own group.

**Going back.** Sheets, details, and the pages of a report are entries of the
browser's history with their state in `location.state.layer`, so the phone's
back button and the swipe from the edge work without code of their own.

**No connection.** `api/heldAnswers.js` keeps the last answer of the newest 60
reads, in memory only. It is given back only when there was no answer at all;
an answer UEP explains is passed on. Files, writes, sign-in and `/me/access`
are never kept. `AuthContext` empties it on sign-in, sign-out, the end of the
session and a changed access. `api/connection.js` judges the network by the
answers, not by `navigator.onLine`, which is true on a network that cannot
reach UEP. The files of all phone pages are fetched after the first page
(`phone/pageFiles.js`), so a report can be opened later without its file missing.
There is no service worker: nothing of UEP stays on a phone.

## 6. Roles and permissions

Ten roles. Six are staff and workflow roles; four exist solely to own health-check
problem categories.

| Role | Internal name | What it is for |
|---|---|---|
| Administrator | `Admin` | Users, CPM import, system configuration |
| Project Manager | `PM` | Runs the operational workflow |
| Coordinator | `Coordinator` | Assigns health checks, reviews drive tests |
| Regional Manager | `RegionalManager` | Regional oversight, read-only |
| Contractor | `Contractor` | Subcontractor doing the field work |
| Viewer | `Viewer` | Read-only; the general manager. Reads Roles Performance and Lifecycle Gaps as a PM would, and writes nothing |
| CPG Power | `CpgPower` | Owns Temporary Power fixes |
| CPG Rollout PM | `CpgRolloutPM` | Owns Project Responsibility fixes |
| Managed Service | `ManagedService` | Owns MS Responsibility fixes |
| NWG Planning | `NwgPlanning` | Owns NWG Responsibility fixes |

### The Admin / PM separation of duties

**This is the single most important permission rule, and the one most likely to
be broken by accident.**

Admin is a *systems* role. PM is an *operational* role. Admin deliberately
**cannot** perform operational actions:

| Action | Admin | PM | Coordinator |
|---|---|---|---|
| Import CPM | **Yes** | No | No |
| Manage users | **Yes** | No | No |
| Wipe CPM data | **Yes** | No | No |
| View audit log | **Yes** | No | No |
| Assign a health check | **No** | Yes | Yes |
| Submit a health-check result | **No** | Yes | No (contractor does) |
| Review a health-check result | **No** | Yes | Yes |
| Assign a work item | **No** | Yes | No |
| Review a drive test | **No** | No | Yes |
| Submit an acceptance letter | **No** | Yes | Yes (contractor too) |
| Validate an acceptance submission | **No** | Yes | Yes |
| Record a received letter as decided | **No** | Yes | Yes |
| Decide a CPM change request | Yes | Yes | No |
| View baskets, results, reports | Yes | Yes | Yes |

The reason is auditability. Whoever controls user accounts should not also be
able to record operational results — otherwise one account can both perform an
action and alter who appears to have performed it.

**The one deliberate exception to four eyes.** A coordinator or PM who saves a
letter on My Work records it decided at once -- approved, or rejected if any
technology was -- with `reviewed_by` set to them and an audit entry that says
so (`decided_by_filer`). They are entering a letter the authority sent them,
and there is no one else in the loop. Confirming somebody else's *pending*
filing is unchanged: nobody may confirm a round they filed themselves.

> If you are writing a test and an admin token gets a `403`, the test is
> probably wrong, not the permission. Several tests in this repository had that
> exact defect for months.

### Feature access (UEP-25)

Who may use what is data: `features` (the catalogue: app, label, levels
`view` / `edit` / `view,edit`), `role_feature_grants` (a role's level per
feature, with `hidden_in_menus` for URL-only access), and
`user_feature_overrides` (one person's exception, with a reason and an
optional expiry). `effective_level(user, feature)` is the live override,
otherwise the role's grant, otherwise none. Endpoints use
`core/access.require_access(Feature.X, "view" | "edit")`; writes need edit.
`tests/test_feature_access.py` lists every route and fails if one has neither
a feature check nor an allow-list entry with its reason.

Every page of an app is its own feature (UEP-84): `hc_assign`, `hc_results`,
`hc_problematic`, `dt_history`, `my_health_check`, `my_drive_tests`,
`my_submissions`, `ict_results`, `cra_results`, `ict_validation`,
`cra_validation`, `my_basket`, `insights_*`, `import_history` and
`mojri_template`. A page at view reads; every write of that page needs edit.
Where one endpoint serves several pages (`/acceptance/cases`, the batches, the
KPI reads) `require_any` or `check_any` accepts any of them, and an endpoint
that names an authority checks that authority's page. Migration `a7d3e9f1b5c2`
split the old shared features and copied every role grant and running personal
exception, so nobody's access changed.

Each pod caches the grants in memory and re-reads them when the one-row
`access_version` counter changes, checking at most every 30 seconds; the pod
that made a change applies it at once. The browser reads `GET /me/access`.

Safety rules no tick can break are in `services/access_admin.py`: Users and
Access stay at Edit on the Admin role and on the last active Admin; Edit on
the ICT and CRA results and validation pages only for data scopes all, provinces,
CRA regions or contractor; "Explorer: every site" never for a scoped role;
nothing is granted implicitly (Admin gets no workflow edit). Roles carry
`landing` and `data_scope_type`; the latter decides which data-area field the
user form asks for and requires.

`app/core/access_matrix.json` (mirrored at `frontend/src/lib/accessMatrix.json`)
is the day-one seed and the test fixture only.

The map decides *whether*; row-level visibility below decides *which rows*.

### Row-level visibility

Beyond roles, every work-item query is filtered by who is asking. There are three
distinct models and they are never mixed:

1. **Category owners** see a site because a fix is routed to *their role*. Not by
   geography, not by contract.
2. **Contractors** see a site because they are its drive-test subcontractor or
   hold an assignment for it. Province grants do not apply to them — a
   contractor is defined by what is assigned to them. They keep seeing sites
   they have *ever* held, so their history does not silently empty out.
3. **Staff roles** see sites in the provinces they have been granted, unless
   they are marked as seeing all provinces (typically Admin and PM). The
   assignment owner sees every province on the assign routes only (UEP-114).

**One read-only exception:** Explorer and the header search use
`explorer_work_item_ids`, which is this same scope except for the roles in the
map's `explorer_all_sites` (the problem-category owners), who read every live
site. It grants nothing else: every write route keeps its own role check.

All of this lives in one function, `apply_work_item_scope` in
`app/services/visibility.py`, and every list, dashboard and report goes through
it. **Never write a work-item query that bypasses it** — that is how a data leak
between contractors would happen.

### User management

A user is a first name, a family name, an email address, a username and an
Argon2id password hash. `full_name` is derived from the two name fields rather
than stored, so the ~20 places that display a name did not have to change when
one column became two.

**Passwords.** Argon2id, at OWASP's recommended cost. bcrypt hashes written
before the switch still verify and are rewritten as Argon2id the next time
their owner signs in, so the old format drains away without a mass reset —
which also means raising the cost parameters later is a one-line change with no
migration. Nothing anywhere returns a password or a hash. The policy is length
plus a common-password blocklist, deliberately *not* character classes; see the
docstring in `app/core/passwords.py` for why.

**Four ways a password changes**, and they are separate on purpose:

| Route | Who | Effect |
|---|---|---|
| `POST /auth/me/password` | the account holder | needs the current password; ends every other session |
| `POST /auth/change-password` | anyone who knows the username and current password, signed out (UEP-72) | ends every session and starts none. Public, so it shares the sign-in lockout and its one answer for unknown usernames: otherwise it would be a second, unlimited way to guess a password |
| `POST /admin/users/{id}/reset-password` | an administrator | returns a temporary password once; ends every session; sets `must_change_password` |
| `POST /auth/password-reset-request` | anyone, signed out | records a request. Grants nothing |

Setting a password used to be a field on the general user edit. It is not any
more, because that made a credential reset and "fix the spelling of their
surname" the same call — and indistinguishable in the audit log afterwards.
`UserUpdate` sets `extra="forbid"` so an old client sending `password` gets a
422 rather than a 200 that silently did nothing.

`must_change_password` is enforced in `get_current_user`: while it is set the
account may call `/auth/me`, `/auth/me/password` and `/auth/logout`, and
nothing else. The 403 carries a machine-readable `code` so the frontend routes
to the change-password screen instead of showing a permission error.

**The sign-in page's settings (UEP-26).** One row in `signin_settings`, seeded
empty by migration `f9d3b7a2c614`, holds the support contact and an optional
planned-update notice. Admin edits it in Admin › Sign-in page (feature
`signin_settings`, Admin = Edit).

| Route | Who | Returns / does |
|---|---|---|
| `GET /auth/signin-settings` | anyone, signed out | `{support: {name, hours, email, phone}, notice: {text} \| null}` only; the notice only while switched on and inside its window (either end may be empty). `Cache-Control: public, max-age=60` |
| `GET /admin/signin-settings` | `signin_settings` View | the full row plus `updated_by_name` |
| `PUT /admin/signin-settings` | `signin_settings` Edit | validates lengths (80 / 80 / 254 / 40 / 140), the email, the notice text when switched on, and from < to; 422 with the sentence to show. Audited as `signin_settings.changed`, before → after |

The username step of the sign-in page calls nothing, so the page never says
whether a username exists. The maths captcha is off unless
`LOGIN_CAPTCHA_ENABLED` is set; `/auth/captcha` and `verify_captcha` remain.
The lockout and its `429` + `Retry-After` are unchanged.

**There is no outbound mail**, which is why "I forgot my password" is a request
an administrator actions rather than a link. Building the usual flow would mean
an SMTP server, a token table and an unauthenticated endpoint that mints
credentials — the largest new attack surface in the system, for a few dozen
internal users who all know their administrator. The request endpoint answers
identically whether or not the account exists, because it is reachable by
anyone who can load the sign-in page.

### The audit log

`audit_logs` is append-only. Nothing in the application updates or deletes a
row, and no endpoint exposes a way to: `GET /admin/audit-logs` and
`GET /admin/users/{id}/audit-logs` are the only routes, both Admin-only. A
record the platform can revise on request is not evidence of anything.

Each row carries who, what (`action`), which record (`module`, `entity_type`,
`entity_id`), when, from where (`ip_address`), the before and after values, and
whether it worked (`result`).

`action` comes from a closed vocabulary in `app/core/audit_actions.py`. Before
it existed the verb was *inferred by the frontend* from the shape of
`new_value` and the wording of a free-text `reason` — so nothing could be
filtered or counted by it, and any event nobody had written a branch for was
described wrongly, confidently, in a table that looks authoritative. Every
`record_audit` call site now names its action; the parameter has no default,
which is what forces each new one to decide.

`result` exists so the log can hold what *failed*. Authentication failures are
written through `record_audit_now`, which commits independently of the request
— an ordinary `record_audit` would leave the row pending in a session that is
about to raise a 401 and never commit, so the log would hold every successful
sign-in and no refused one, which is precisely backwards.

Recorded events: sign-in (success and failure, including against a username
that does not exist), sign-out, password change, password reset, reset request,
user created / updated / activated / deactivated / suspended / reactivated /
role changed — and every operational action across the rest of the portal.

---

## 7. Dates: Jalali and Gregorian

Iran uses the Jalali (Shamsi) calendar. The CPM workbook carries both, and users
expect to see Jalali.

The rule: **store Gregorian, display Jalali.** Conversion lives in
`app/core/jalali.py`. One exception, on Explorer only (UEP-11): every date there
is Gregorian in English digits, "6 Oct 2026" (`lib/dates.formatGregorian`). Reporting periods are Shamsi months, so monthly snapshots
are keyed by Shamsi year and month.

Timestamps are stored as `timestamptz` and written in UTC. Two columns were
historically stored without a timezone; the migration that corrected them
measured which clock the existing values were on rather than assuming — see
`MIGRATION-RUNBOOK.md`.

---

## 8. How the code is arranged

**Pages load through `lazyPage` (UEP-37).** A deploy removes the old page
files, so a tab opened before it gets a 404 for them. `lib/lazyPage.js` then
reloads the tab once per build (a `sessionStorage` key, so it cannot loop);
`main.jsx` does the same on `vite:preloadError`. If that reload was already
used, the page error says "A new version of UEP is ready". Use `lazyPage`, not
`lazy`, for every page in `App.jsx`. nginx sends `index.html` with
`Cache-Control: no-cache` and keeps `/assets/` immutable.

```
backend/app/
  api/         HTTP layer: routing, permission dependencies, request/response
  core/        config, database, security, permission helpers, logging,
               account statuses (user_status.py) and audit verbs (audit_actions.py)
  models/      SQLAlchemy tables
  schemas/     Pydantic request/response shapes
  services/    the business rules
```

**The rules live in `services/`.** `api/` is a thin layer that checks permissions
and calls into them. The frontend contains no rules at all — it shows what the
backend permits, and every check is repeated server-side.

Services worth knowing:

| Module | Responsibility |
|---|---|
| `cpm_import.py` | Reading the workbook, the هدف filter, raising change requests |
| `cpm_columns.py` | Column positions, Persian normalisation, the canonical 31 provinces |
| `health_check.py` | The basket, assignments, results |
| `hc_fixes.py` | The problem sites: moves from team to team (`hc_fix_moves`), confirmation, journey, a team's numbers (UEP-130) |
| `repeat_tests.py` | A second drive test for villages CPM added; the site stays done (UEP-130) |
| `visibility.py` | Row-level scoping — the single source of truth |
| `acceptance_analytics.py` | ICT/CRA reporting (the Acceptance Dashboard) |
| `acceptance_workflow.py` | Acceptance submission, review, the derived verdicts and the queue-status cache |
| `kpi.py` | Who may see delivery numbers, and whose: `require_kpi_access`, `resolve_scope` |
| `performance/` | Roles Performance: the one definitions module, Shamsi windows, owner-at-date, the tab payloads |
| `evidence_store.py` | Content-addressed storage for every uploaded file, in `stored_files`; `FILE_REFERENCES` |
| `workflow.py` | Work-item stage transitions |
| `audit.py` | Audit entries and notifications |

### Two structural decisions

**Alembic owns the schema, alone.** The application used to create and alter
tables at startup through three competing mechanisms that disagreed with each
other. All three are gone. Migrations run at deploy time via `entrypoint.sh`,
before the application starts, so a failed migration stops the deploy instead of
going live half-applied. The application only seeds reference data.
A migration never imports application models or services; data repairs that need them run in `migrate_with_lock` after `upgrade head`.

**Nothing is deleted.** Users move between `Active`, `Inactive` and `Suspended`
and are never removed, because they are referenced by audit entries and
health-check reviews. Work items are soft-deleted. Over a ten-year life with
normal staff turnover, deletion would turn the accountability trail anonymous
exactly where it matters most.

There are three statuses rather than a boolean because an administrator needs
to answer two questions, not one: whether the account is in use, and *why* it
is not. "Left the company" and "locked pending an investigation" were the same
row when this was `active = false`, and the difference is exactly what someone
reading the trail a year later needs. See `app/core/user_status.py`.

### The frontend layout contract

**The browser page never scrolls.** `html`, `body` and `#root` are one
viewport high with `overflow: hidden`; the shell (`.app-shell`) is a
`216px minmax(0, 1fr)` grid, `100dvh` high. `minmax(0, 1fr)` rather than
`1fr` is load-bearing: a `1fr` track's minimum is its content's, so one
`nowrap` cell used to widen the column past the window and scroll the page
sideways. The sidebar scrolls itself; `.main` is a flex column that never
scrolls.

Inside `.main`, `.page-outlet` is the only box that can scroll, and how it
does is the page's choice (`components/pageMode.js`):

| Mode | Opted into by | Behaviour |
|---|---|---|
| scroll (default) | nothing | The page scrolls inside `.page-outlet`, with the usual padding and 1,280px cap. Every page outside the redesign works as before. |
| fill | rendering `<PageFrame>` | The page takes exactly the remaining height: a fixed `PageBar`, a `.page-body` that fills the rest, and the dock slot. Long lists scroll inside their card (`.card-fill` > `.table-scroll`, sticky header). |

The mode is registered by the page through context, not listed by route,
because one URL can be both: `/monthly-plan` is a one-screen board for a PM
and three cards for a contractor. `PageFrame` sets fill mode in a layout
effect, so the first paint is already in the right frame.

A fill page's parts:

```
.main (flex column, overflow hidden)
  .page-outlet (flex 1, min-height 0)
    .page-frame
      PageBar            131px: eyebrow/title · context · actions / tabs · tabsRight
      .page-body         flex 1, min-height 0; padding 20 32 24
        .card-fill       flex 1, min-height 0
          .table-scroll  the only thing that scrolls; sticky <th>
      .page-dock         the AssignDock, rendered here through <PageDock>
```

Two rules keep it honest:

- **Nothing is clipped.** `.page-body` has `overflow-y: auto` as a fallback:
  a long tab that is not a one-screen design (HC Review, History) scrolls
  inside the frame; the document still never does. The
  one-screen designs (DT dashboard Overview, the Monthly Plan tabs, HC Pool, HC In
  Progress, DT Assignment) are laid out to fit at 1440x900 and 1280x800
  without using it -- `e2e/noPageScroll.spec.js` asserts both.
- **Tab panels do not animate their height.** A tab change is a 120ms opacity
  fade with no exit animation (`.tab-panel`), so the page never collapses
  between panels.

The layout tests run the real app on Vite's dev server with the API mocked in
the page (`frontend/e2e/`), so they need no backend: `npm run test:e2e`.
GitHub runs them on four machines side by side, a quarter each; one quarter is
`npm run test:e2e -- --shard=1/4`.

---

## 9. If you are about to change something

Some rules in this system look wrong until you know why they exist. Before
changing any of these, check `FINDINGS.md` and re-read the relevant section
above:

- The **هدف filter** rejecting the `(Verbally)` variants — deliberate.
- **Acceptance counting without deduplication** — deliberate; the obligation is
  per village.
- **Admin being forbidden** from operational actions — deliberate separation of
  duties.
- **Subcontractors not choosing a problem category** — deliberate; the party
  being measured does not assign blame.
- **Sites withheld from the basket** while untriaged or unfixed — deliberate;
  it is what makes the loop close itself.
- **CPM re-import proposing rather than applying** changes — deliberate.
- **No password field on the general user edit** — deliberate; a credential
  reset and a corrected surname must be distinguishable in the audit log.
- **The password reset request granting nothing**, and answering the same for a
  username that does not exist — deliberate; that endpoint is reachable by
  anyone who can load the sign-in page.
- **No character-class rule** in the password policy — deliberate, and the
  reason is in `app/core/passwords.py`. Adding one measurably moves people
  towards `Password1!`.
- **bcrypt still being verifiable** after the move to Argon2id — deliberate;
  removing it locks out every user at once.
- **No route that deletes a user** — deliberate; see "Nothing is deleted" above.
- **Approvals dated by `reviewed_at`, not the letter date** — deliberate; a
  typed letter date would let a late filing rewrite a closed month.
- **Action Center tickets calling the screens' own list functions** instead
  of fast counts — deliberate; a ticket must open exactly what it counted
  (§ 5e).
- **The tracking epoch (1 Mehr 1405)** flooring every clock — deliberate; CPM
  data has no earlier dates, and a 2023 date would make everything overdue.
- **The page itself never scrolling** — deliberate; see "The frontend layout
  contract" above. A page that needs to scroll does so inside `.page-outlet`
  (or its own card), never by giving the body a height.

The backend tests cover all of these. If a change breaks one, the test is
probably right.

---

## 10. Where it runs: Docker Compose and Kubernetes (UEP-23)

UEP runs in two shapes from the same two images. **Docker Compose** on one
machine (`docker-compose.yml`), with its own PostgreSQL container. **IT's
shared Kubernetes cluster** (`mtn-local`, namespace `prd-uep`), against IT's
PostgreSQL server; the manifests are in `deploy/k8s/` and the operator's guide
is `KUBERNETES-RUNBOOK.md`.

```
VPN user -> Ingress (IT) -> Service frontend:8080 -> nginx pods -> Service backend:8000 -> backend pods -> IT's PostgreSQL :5444
```

The frontend nginx stays in the path on Kubernetes, rather than the Ingress
routing `/api` to the backend directly: the security headers, CSP, upload
limit and timeouts live in nginx and are tested, so both shapes behave the
same and IT needs only one Ingress rule.

### What the namespace forces, and the answer to each

| Constraint in `prd-uep` | Answer |
|---|---|
| No storage (PVC quota 0, ephemeral-storage quota 0) | Files live in PostgreSQL (UEP-20). Both containers run with a read-only root filesystem; their only writable paths are memory-backed `emptyDir` volumes. |
| No Jobs | Each backend pod migrates on start, under a PostgreSQL advisory lock (`app/scripts/migrate_with_lock.py`): the first pod migrates and seeds, the second waits, then finds nothing to do. A pod never serves until this succeeds. |
| No live connection over the VPN (exec, log-follow) | The database pre-flight (`app/scripts/db_preflight.py`) runs at every start and writes `[preflight]` lines to the log, readable in Rancher. Manual commands run as one-off task pods (`deploy/k8s/optional/task-pod.example.yaml`). |
| Quota and LimitRange | Every container sets explicit requests and limits (`deploy/k8s/sizing.yaml`); `scripts/check_k8s_manifests.py` checks the sums, including one rolling-update surge pod per Deployment, in CI. |
| No cluster-wide objects, no NodePort/LoadBalancer | Only namespaced objects; Services are ClusterIP; users arrive through IT's Ingress. |

### Database settings

`app/core/config.py` builds the connection URL in one place
(`DatabaseSettings.sqlalchemy_url`), used by the application, Alembic and the
scripts. It comes from `DATABASE_URL` (Compose; wins if set) or from
`DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` (Kubernetes), assembled
by SQLAlchemy so that any character in the password is escaped. Alembic's
configparser treats `%` as interpolation, so `alembic/env.py` doubles it. The
password and URL are excluded from the settings' `repr`, and logs only ever
show `user@host:port/database`.

### Start-up, in order (`backend/entrypoint.sh`)

1. `python -m app.scripts.db_preflight --startup` -- settings present, host
   resolves, port reachable, login, server version, database name, CREATE
   permission (a table created and rolled back), what is already there. Stops
   at the first failure with one plain sentence saying what to ask IT for.
2. `python -m app.scripts.migrate_with_lock` -- `alembic upgrade head` and
   `init_db()` under `pg_advisory_lock`. The lock is held on its own
   autocommit connection (no idle transaction) and is released if the pod
   dies. Gives up after `MIGRATION_LOCK_TIMEOUT_SECONDS`.
3. uvicorn.

### Health

`GET /api/health` is **liveness** and never touches the database: Kubernetes
restarts a pod whose liveness fails, and a database outage must not restart
every pod in a loop. `GET /api/health/ready` is **readiness**: `SELECT 1` with
a 2-second limit, 200 `{"status":"ready"}` or 503
`{"status":"database unavailable"}` and nothing more. Failing it only takes
the pod out of the Service until it passes again.

### Behind proxies: the client's address and HTTPS

**Client address.** Each proxy appends the address it received the connection
from to `X-Forwarded-For`. Whatever the client sent in that header itself sits
to the left, so only the right-most entries can be trusted. `client_ip()`
(`app/core/rate_limit.py`) takes the entry `TRUSTED_PROXY_HOPS` places from
the right: 1 on Compose (nginx), 2 on Kubernetes (Ingress, then nginx). A
header shorter than that means the request did not pass through all our
proxies, and the connection's own address is used. It used to take the
left-most entry, which let a client put every login guess on a fresh per-IP
counter by sending its own header. The per-IP login limit and the audit log's
IP both use this.

**HTTPS.** On Kubernetes, TLS ends at the Ingress and nginx receives plain
HTTP, so nginx's `$scheme` is `http`. nginx now forwards the Ingress's
`X-Forwarded-Proto` when present (`$uep_forwarded_proto`, a `map` in
`http.conf` and `tls.conf`), and its own `$scheme` otherwise. Without this,
session cookies would lose the `Secure` flag for users on HTTPS. On Compose
nothing sits in front of nginx and the behaviour is unchanged.

### How much one process takes on (UEP-94)

`core/load_gate.py` lets `MAX_REQUESTS_AT_ONCE` requests and
`MAX_UPLOADS_AT_ONCE` uploads into a worker process; the rest wait outside,
before their body is read. The two together stay under the database pool (15
connections), so a request that got in never waits for a connection. `/tmp`
must hold the uploads of every worker at once (6 x 2 x 50 MB). Health checks
do not wait.

Two more lines (UEP-116), so that long work never takes a page's place: the
check of a site ZIP, one at a time in each worker, and `MAX_DOWNLOADS_AT_ONCE`
large files being sent. Large files are never whole in memory:
`evidence_store.store_pieces` writes 8 MB pieces that PostgreSQL joins, and
`evidence_store.open_file` fetches what is read, giving its connection back in
between. `core/streaming.send_file` sends them with `X-Accel-Buffering: no`;
without it nginx spools the answer to its 64 MB `/tmp` and cuts it off there.

**Who holds a site.** Whoever changes a site's assignment calls
`dt_workflow.lock_sites` first and reads the site after it, and closes the old
assignment with `hand_over` before adding the next:
`uq_assignments_one_active` takes one active assignment per site.

### Images

Built by GitHub Actions (`.github/workflows/images.yml`) on every push to
`main`, tagged with the short commit SHA (never `latest`), and pushed to
GitHub's registry; a second push job targets IT's registry when configured.
The run also renders `deploy/k8s/` with that tag into one importable file, and
saves both images as a tarball for carrying into a registry by hand. The four
site values (registry, host name, Ingress class, database host) live only in
`deploy/k8s/site.env`; kustomize copies them where they are needed.
