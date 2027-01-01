# Admin

Nine pages, in one frame (UEP-84). The code is `frontend/src/pages/admin/`: a page per file, its parts in the folder of the same name, what they share in `kit/`. The styles are `styles/admin.css`; the only font sizes are 32, 20, 16 and 14.

| Page | Address | For |
|---|---|---|
| Today | `/admin` | what waits for an administrator, one thing at a time |
| People | `/admin/people` | accounts, the provinces map (`?view=provinces`), access by role (`?view=access`) |
| Contractors | `/admin/contractors` | which contractors are offered for each job |
| SLA | `/admin/sla` | the days of every step |
| Problem categories | `/admin/problem-categories` | what a health check can find, who repairs it, how fast |
| Reasons | `/admin/reasons` | the lists people pick from |
| Data | `/admin/data` | every file that comes in, the templates, erasing |
| Sign-in page | `/admin/sign-in-page` | the support contact and the message to everyone |
| System | `/admin/system` | health, backup, what happened |

Who opens a page follows their access. PM and Viewer keep the pages they had and find them in the Data app; without the right to change, a page is read only. Every change is in the audit log (System), with who, when, before and after. Most changes offer **Undo** at once. Province changes and the SLA can also be undone later, from History.

## Today

Asks one thing at a time: a person who cannot sign in, a name nobody has, CPM changes on air that wait for the PM, a backup nobody confirmed, accounts unused for a month. The number in the side bar is how many of them wait. A coordinator who holds provinces is not switched off here: give the provinces to someone else first. PM sees only the CPM changes.

## People

**A person** is one page with tabs: Details, Provinces, Access, Password. Adding a person is the same four, as steps.

- The username is made from the name and can be typed. The phone number is optional.
- The admin types the password or generates one. UEP shows it once and asks for a new one at the first sign-in.
- **Fix team** is one choice with a speciality. Behind it the six roles stay as they are.
- What is typed and not saved waits until it is saved or discarded, also after opening another page. A reload of the browser forgets it.
- A person is never deleted: **Pause** or **Switch off** closes the account, and past work keeps the name.

**Provinces.** Pick a coordinator, then press provinces on the map. A province has one coordinator, so giving it takes it from the other. The provinces chosen on a person's page go the same way: `services/province_assignment.py` is the only writer.

**Access.** Seven apps, each with its tabs: **Off**, **See** or **Change**. Set it for a role, or for one person, who then differs from the role; a reason and an end date are optional. The API checks the same levels. Administrators always keep People and Access. "Sites outside their provinces" cannot be given to a role that is held to its own provinces or company. Small links: new role, settings of a role, see as this role, history. The names of the tabs are in `access/apps.js`; a permission it does not know is listed last in its app.

### Assignment owner (UEP-114)

One coordinator who assigns health checks and drive tests in all provinces.
*Make owner* chooses that person and replaces the one before; *Remove* leaves
nobody, and then only the PM assigns. The PM can always assign. For the PM and
Admin. When the owner gets another role or is switched off, choose a new one.
Access does not list this permission, because only one person can have it.

## Contractors (UEP-31)

### How visibility works

- Every contractor has one switch per job: **health check** (`contractors.show_in_hc`), **drive test** (`show_in_dt`), **acceptance** (`show_in_acceptance`) and **monthly plan** (`show_in_plan`), and one for all four. `GET /reference/contractors?job=` answers the ones offered for a job. Acceptance work is given to a contractor through the ICT and CRA streams of the Monthly plan, so that switch decides those two streams.
- Off means not offered for new work and nothing else: open sites, history and logins stay.
- This switch is separate from `active`, which search, the data import, Monthly plan and analytics read.

### Where contractors come from

- **The CPM import** (DT SC column) creates a contractor the first time it sees a name. A **new name arrives hidden**, so an old or misspelt name is not offered on its own. The one exception is the first import on an empty system, where nobody is shown yet: those names are shown.
- The import never changes a contractor it already knows.
- **Add a contractor** is for one that is not in the file yet. A name that already exists, whatever its case or spacing, is refused.
- The map shows where their sites are, from CPM. There is nothing to choose.

### The first deploy

The UEP-31 migration hides drive-test contractors with no health check and no drive test assigned in the last 180 days and no open work, and writes their names to the migration log. Agree the list of contractors that stay shown with the PM before it runs on production; anyone hidden by mistake is one switch away.

## SLA

The bar at the top is the whole journey of one site, from the health check to acceptance, with every step on its first day. ICT and CRA run side by side, so the longer one counts. A repair, a validation or a second filing is not in the total until you switch it on: then the bar grows by its days. Reminders add no days. The steps, their keys and their rules are those of `services/sla_policy.py`.

## Problem categories

A category has an owner (the team that repairs it), a time to repair (the same number as in SLA) and its open fixes. One with open fixes cannot be switched off.

## Reasons (UEP-40)

Four lists: **ICT rejection** and **CRA rejection** (each reason brings an owner), **Drive test sent back** and **Validation return**. Add one, rename it, move it or switch it off; there is no delete. A switched-off reason leaves the pickers and history keeps its name. A return reason that asks for a note cannot be used without one.

Giving a reason a new owner while villages are open under it asks first, then moves those villages to the new owner's basket.

## Data

Drop any file. UEP recognises which one it is (`POST /admin/files/recognise`), reads it and shows what it changes **before** anything is saved.

| File | Who | After it |
|---|---|---|
| CPM | Admin | what differs waits for an answer, here or on Today |
| Drive tests, ICT and CRA letters | PM | where UEP has another value each one is asked; the file can be taken out again |
| Mojri | PM | |
| Allocated budget, price book, extra costs, ICT depreciated list | PM | takes the place of the last one; taken out again from Budget > Sources |

**Import** has four steps across the top (Upload, Read, Compare, Import), the upload card and the templates beside it. The card shows how much of the file has gone, then what the server is doing, then what the file changes; nothing is saved until **Import**.

**History** (`/admin/data?view=history`) lists every file that was brought in, newest first, with its size, what came with it, who and when, and a button for the file itself. It can be narrowed to CPM, drive tests, ICT letters, CRA letters or budget files; each person sees the kinds they may see. Drive tests and letters are taken out here.

A CPM file travels to the server once: recognising it holds it (`upload` in the answer), and the check and the import name it. A held file that no import keeps is removed by the cleanup job after its grace period.

**What changed** (`/admin/data?view=changed`, UEP-113) shows one CPM file against the CPM file before it. Admin and PM see every province, a coordinator their own (access "What the CPM changed").

**By stage** (UEP-117) is the first view, a line for each changed site:

- **Before on air** (design, site survey, digging, foundation and curing, tower installation): UEP takes the change over with the file. A site that is not in the CPM any more leaves UEP; *Bring it back* in its panel returns it.
- **On air:** waits for the PM on the newest file, *Take* or *Keep ours* for all that changed on the site, saved together. A site counts as on air when UEP or the new file says so, or when it has a drive test.
- **Back to drive test** in the panel is on when a technology or a village came that no drive test covered. Switched off, the drive test stays done.
- A village that leaves keeps its letters and results in the history. A site with a new type keeps its drive test, ICT and CRA.
- What nobody answered is asked again by the next file, with the values of that file.

**By type** has the totals and every change:

- **Totals:** sites or villages by type: before, added, removed, new type, now. Under them, how many other values changed. A number opens its list.
- **The list:** a line for each change, with the old and the new value, and what UEP did where it did not simply take the value over. Excel saves the list as it is shown.
- **One site or village:** what every CPM file changed on it.

A site counts by its target villages, once for each type. A satellite village is listed, and UEP does not use it. History has a button to the same page for every CPM file.

**Erase** (Admin only) needs the exact words, typed. *Erase CPM data* removes the sites, the villages, the work on them, the letters and the imports, and keeps what each CPM file changed; *Erase all data* also removes files, notifications, snapshots and the audit log. Users, roles, provinces, contractors and settings stay. Neither can be undone.

## System

The status, processor and memory (when UEP may read them from Kubernetes), database growth, backup, who was here, and the story of what happened. **User activity** opens from here.

**Backup** (Admin only, UEP-98) has a copy of everything from every Saturday after 02:00 Tehran time, and whenever an Admin presses *Make a copy now*: the database and every uploaded file, in one file to download, kept 14 days. It starts once an Admin has chosen its password; UEP cannot open the file and does not know the password. Admin > Today asks to download the newest, says when the weekly copy stopped, and with a mail server each Admin gets an email. **Put a copy back** replaces everything with a downloaded file: BACKUP-RUNBOOK.md. All of it is in the history.

## Old addresses

`/admin?tab=…`, `/admin/provinces` and `/mojri-tracker` open the page that took their place (`AdminRoute` in `App.jsx`).
