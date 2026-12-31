# Acceptance: results, validation and baskets (UEP-32, UEP-82)

## The village rule

ICT and CRA acceptance is recorded **per village, per technology**
(`acceptances.ict_status` / `cra_status`). A letter decides a village:

- **any requested technology rejected → the village is rejected**, with **one
  reason and one owner** for the whole village, whatever the other technologies
  say. The village goes to that owner's basket;
- **every open requested technology approved → the village is approved**;
- a letter may answer **only some** open technologies (PM decision, UEP-35):
  those are decided and the rest stay waiting. The page asks "Submit a part of
  the result?" before sending one.

The case states stay three: **Approved, Rejected, Waiting**. Waiting always sits
in the contractor's basket. Every save needs a comment; a result needs the
letter number and the letter date (Gregorian on the pages; the API also takes
Shamsi). Files are optional (UEP-35): **Scan** = PDF or pictures (JPG, PNG,
WEBP, HEIC, TIFF), **Attachments** = XLS, XLSX, CSV or ZIP; up to 10 files of
20 MB each per letter. "Save comment" records a comment and moves nothing.

A **PM or coordinator** filing is decided at once. A **contractor** filing is a
claim: the village waits in ICT / CRA validation until a PM or coordinator
confirms it (and may change the reason and the owner) or returns it with a
reason.

## Reasons and owners

| | Reason | Owner |
|---|---|---|
| ICT | Down Site | CPG Project |
| ICT | Drive Test, Route | Contractor |
| ICT | Coverage, Distance, Blocked | NWG RND |
| CRA | Resolution No. 283, Incomplete Route, Documentation | Contractor |
| CRA | Down Site | CPG Project |
| both | Other | picked with the reason |

- The PM and coordinators may choose another owner. A contractor picks one only
  with "Other"; for the other reasons the server sets it.
- "Other", or an owner that is not the reason's, needs a comment.
- A new owner restarts the days in the basket. A new reason alone does not.
- Admin › Reasons keeps both lists. The categories from before UEP-82 are
  switched off; open villages keep theirs until they get a new reason.

## Recovery

1. The **owner** writes what was fixed; files are optional. The village stays
   rejected and its days go on, but it leaves the basket.
2. It stands first in **ICT / CRA validation**, due on the same clock as a letter
   (SLA step `validate`). No letter and no second recovery meanwhile (409).
3. **Approve**: back to the contractor, "No result yet", for a new letter.
   **Send back** (Not recovered yet, Proof is missing, Other with a note): the
   same owner again, with the reason on top.

A PM's or coordinator's own recovery needs no approval; a contractor's does. A
contractor can only comment on a village in another team's basket.

## Approval journey

`services/acceptance_cases/journey_steps.py` turns what UEP already keeps (the
drive test's approval, sends to ICT HQ, CPM file records and case events) into
steps with the person who did each. Nothing new is stored.

| Read | For |
|---|---|
| `GET /acceptance/villages/{id}/journey` | one village, ICT and CRA, and where each stands |
| `GET /acceptance/people?authority=` | the History tab's "Done by" list |
| `GET /acceptance/actions?authority=&person=&month=&q=` | one person's steps, newest first, at most 500 |

All three follow the History tab's scope. A contractor keeps a village's journey
after ICT and CRA have both approved it. A step from a CPM file has no person.
Drive tests record no sender, so only their approval is a step, never in
the green of an ICT or CRA approval. The page adds a last line for an authority that
is still open, from `sides`.

## Status buckets (the numbers over the list)

Per village, for the page's authority (`services/acceptance_cases/filing_view.py`):

| Bucket | Rule |
|---|---|
| No result yet | Waiting, not in validation, and no comment within the freshness days (`comment_freshness`), or recovered or returned since the last filing or comment |
| Rejected | Rejected (a contractor: only with the contractor as owner) |
| Waiting for ICT/CRA | Waiting, commented recently, not in validation |
| With teams | Contractor only: their village in another owner's basket (comment only) |
| In validation | A letter or a recovery that waits for the check |

A contractor reads With ICT/CRA for Waiting and With MTN for In validation.

The list shows No result yet first, then Rejected, then the rest, each longest
waiting first. The side bar count of ICT / CRA results is that authority's open
villages in the viewer's scope (Home's Pending ICT / CRA; a contractor's
Waiting for ICT / CRA).

## Who sees which page

| Page | Route | PM | Coordinator | Contractor | Basket teams |
|---|---|---|---|---|---|
| ICT results / CRA results | `/filing/ict`, `/filing/cra` | ✓ | ✓ (own area) | ✓ (own sites) | — |
| Fill by letter | `/filing/{ict,cra}/letter` | ✓ | ✓ | ✓ | — |
| ICT validation / CRA validation | `/validation/ict`, `/validation/cra` | ✓ (all regions) | ✓ (own area) | — | — |
| My basket | `/acceptance/basket` | — | — | — | ✓ (own basket) |

Insights › Acceptance baskets is unchanged.

## Validation

Recovered villages stand first, then every filed village, grouped by letter,
late letters first. Recoveries and letters are decided separately. Confirm or return one village or a batch (a letter's checkbox selects all its
villages); a letter can be finished over several batches and leaves the list
when nothing on it is left. Return needs a reason; the note goes with every
returned village. Both are held six seconds for Undo, then sent to
`POST /acceptance/letters/review` or `POST /acceptance/recoveries/review`. The letter opens on the right fitted to the
width; an Excel attachment opens as a read-only grid with the focused village's
row highlighted.

## The dashboard (Insights › Acceptance, UEP-46 and UEP-123)

`/reports/acceptance?tab=village|ict|cra`: how many drive-tested villages are
accepted by both authorities, by ICT or by CRA, and where the rest is.

* **Totals**, in villages; the sites are in the details panel. Remaining =
  drive-tested − accepted = Rejected + No answer yet. *No answer yet* is every
  village without a verdict, also one whose answer still has to be validated in
  UEP. Every percentage is a share of the drive-tested villages. A site follows
  its worst village.
* **What is left.** Both authorities: what ICT and what CRA still has to approve,
  each rejected or no answer yet (a village can miss both). One authority:
  rejected by reason, no answer yet by contractor (`remaining[ict|cra].waiting_by`,
  ages under `wt:<key>`); for one contractor by province or CRA region.
* **ICT works by province, CRA by region.** The CRA figures are cut by CRA region
  (`province_mapping.cra_region`), all others by province. `cra_region` narrows
  the page to the provinces of a region; it cannot go with `province_id` (422).
  The filter offers the province for ICT, the region for CRA, both together.
* **Past years.** Drive-tested, accepted and remaining are rebuilt as of the end
  of the year. Waiting and rejected cannot be: UEP keeps no history of them, so
  they are as of today, named "now", and compared with `totals.dt_done_today`.
* **Plan.** Internal PIP, or Contractor PIP for one contractor, from
  `GET /acceptance/progress`. Never for one province or CRA region. It is
  left out when the plan's own actual differs from the month's approvals, which
  means that the viewer sees only a part of what the plan covers.

### One selection

The details panel, its village list and the Excel files all come from one
`Selection` (`services/acceptance_dashboard.py`), so they always hold the same
villages:

| Endpoint | Answer |
|---|---|
| `GET /acceptance/dashboard/drill` | the count, and the ways to break it down |
| `GET /acceptance/dashboard/villages?limit=&offset=` | the villages, a page at a time (500 at most) |
| `GET /acceptance/dashboard/export` | the same villages as Excel, one row each (feature `exports`) |

All three take `root` (`dtdone`, `approved`, `remaining`, `waiting`, `rejected`),
`stream`, `year`, `province_id` or `cra_region`, `contractor_id`,
`period=YYYY-MM` (only with `approved` and `dtdone`) and any number of
`f=key:value`: `state`, `sub`, `cat`, `age`, `province`, `region`, `contractor`.
