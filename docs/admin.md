# Admin

## Contractors (UEP-31)

**Admin › Contractors** (`/admin/contractors`) decides for which jobs each contractor is offered. PM and Admin edit; Viewer reads. PMs open it from the Data app.

### How visibility works

- Every contractor has one switch per job (UEP-84): **health check** (`contractors.show_in_hc`), **drive test** (`show_in_dt`), **acceptance** (`show_in_acceptance`) and **monthly plan** (`show_in_plan`). `GET /reference/contractors?job=` answers the ones offered for a job. Acceptance work is given to a contractor through the ICT and CRA streams of the Monthly plan, so that switch decides those two streams. Until the new page ships, its one switch turns all four on or off.
- The **Contractors** column on Health check · Assign and Drive test · Assign lists only the contractors switched on for that job, A to Z, each with their basket (sites with them now).
- Hiding a contractor takes them out of those columns and nothing else: their open sites, their history and their login stay. Switch them back on at any time. Every switch is audit-logged (who, when, before and after) and can be undone from the toast.
- This switch is separate from `active`, which search, the data import, Monthly Plan and analytics read.

### Where contractors come from

- **The CPM import** (DT SC column) creates a contractor the first time it sees a name. A **new name arrives hidden**, so an old or misspelt name never reaches the Assign columns on its own. The one exception is the first import on an empty system, where nobody is shown yet: those names are shown.
- The import never changes a contractor it already knows.
- When hidden CPM names have arrived since you last opened the page, the page says so ("2 new names from the 27 Nov CPM import are hidden.") and **Review** opens the Hidden tab.
- **Add contractor** creates one by hand: shown at once, source "Added by hand". A name that already exists, whatever its case or spacing, is refused.

### The columns

| Column | Shows |
|---|---|
| Contractor | the name |
| Source | CPM, CPM · new {date}, or Added by hand |
| Works in | the provinces learned from their last 90 days of work (read only) |
| Open now | health checks plus drive tests with them now; red for a hidden contractor who still has open work |
| Show in Drive test | the switch |

### The first deploy

The UEP-31 migration hides drive-test contractors with no health check and no drive test assigned in the last 180 days and no open work, and writes their names to the migration log. Agree the list of contractors that stay shown with the PM before it runs on production; anyone hidden by mistake is one switch away.

## Reasons (UEP-40)

Admin › Reasons keeps the three lists people pick from: **Rejection
categories** (each one is a basket with an owner), **DT send-back** reasons
and **Validation return** reasons. Add a row, rename it, move it up or down,
or switch it off; there is no delete. A switched-off row leaves the pickers
and history keeps its name. A return reason marked "Note required" (Other)
can't be used without a note.

Giving a category a new owner while villages are open under it asks first,
then moves those villages to the new owner's basket. The PM sees the tab
read-only.
