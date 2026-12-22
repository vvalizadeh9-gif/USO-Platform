# Acceptance: filing, validation and baskets (UEP-32)

## The village rule

ICT and CRA acceptance is recorded **per village, per technology**
(`acceptances.ict_status` / `cra_status`). A letter decides a village:

- **any requested technology rejected → the village is rejected**, with **one
  rejection category** for the whole village, whatever the other technologies
  say. The category drops the village into that owner's basket;
- **every open requested technology approved → the village is approved**;
- a letter may answer **only some** open technologies (PM decision, UEP-35):
  those are decided and the rest stay waiting. Filing asks "Save a partial
  result?" before sending one.

The case states stay three: **Approved, Rejected, Waiting**. Waiting always sits
in the contractor's basket. Every save needs a comment; a result needs the
letter number and the letter date (Gregorian on Filing; the API also takes
Shamsi). Files are optional (UEP-35): **Scan** = PDF or pictures (JPG, PNG,
WEBP, HEIC, TIFF), **Attachments** = XLS, XLSX, CSV or ZIP; up to 10 files of
20 MB each per letter. "Save comment" records a comment and moves nothing.

A **PM or coordinator** filing is decided at once. A **contractor** filing is a
claim: the village waits in ICT / CRA validation until a PM or coordinator
confirms it (and may change the category) or returns it with a reason.

## Status buckets (Filing's status card)

Per village, for the page's authority (`services/acceptance_cases/filing_view.py`):

| Bucket | Rule |
|---|---|
| Not filled | Waiting, no comment within the freshness days (`comment_freshness`), not in validation |
| Rejected | Rejected (a contractor: rejected into the Contractor basket, "Rejected · yours") |
| Waiting for ICT/CRA | Waiting, commented recently, not in validation |
| Rejected · teams | Contractor only: their village rejected into another basket (read-only) |
| In validation | A contractor filing waiting for validation |

The list shows Not filled first, then Rejected, then the rest, each longest
waiting first. The rail count of ICT / CRA filing is that authority's open
villages in the viewer's scope (Home's Pending ICT / CRA; a contractor's
Waiting for ICT / CRA).

## Who sees which page

| Page | Route | PM | Coordinator | Contractor | Basket teams |
|---|---|---|---|---|---|
| ICT filing / CRA filing | `/filing/ict`, `/filing/cra` | ✓ | ✓ (own area) | ✓ (own sites) | — |
| Fill by letter | `/filing/{ict,cra}/letter` | ✓ | ✓ | ✓ | — |
| ICT validation / CRA validation | `/validation/ict`, `/validation/cra` | ✓ (all regions) | ✓ (own area) | — | — |
| My basket | `/acceptance/basket` | — | — | — | ✓ (own basket) |

Insights › Acceptance baskets is unchanged.

## Validation

Every filed village waits in one inbox, grouped by letter, late letters first.
Confirm or return one village or a batch (a letter's checkbox selects all its
villages); a letter can be finished over several batches and leaves the list
when nothing on it is left. Return needs a reason; the note goes with every
returned village. Both are held six seconds for Undo, then sent to
`POST /acceptance/letters/review`. The letter opens on the right fitted to the
width; an Excel attachment opens as a read-only grid with the focused village's
row highlighted.

## The dashboard (Insights › Acceptance, UEP-46 and UEP-75)

`/reports/acceptance?tab=village|ict|cra`: how many drive-tested villages are
accepted by both authorities, by ICT or by CRA, and where the rest is.

* **Totals.** Remaining = drive-tested − accepted. With both authorities it is
  Waiting + Rejected; with one it is In review + Rejected + Not filed. Every
  percentage is a share of the drive-tested *villages*, also when sites are
  counted. A site follows its worst village.
* **Past years.** Drive-tested, accepted and remaining are rebuilt as of the end
  of the year. Waiting and rejected cannot be: UEP keeps no history of them, so
  they are as of today, named "now", and compared with `totals.dt_done_today`.
* **Plan.** Internal PIP, or Contractor PIP for one contractor, from
  `GET /acceptance/progress`. Villages only, and never for one province. It is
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
`stream`, `year`, `province_id`, `contractor_id`, `period=YYYY-MM` (only with
`approved`) and any number of `f=key:value`: `state`, `sub`, `cat`, `age`,
`province`, `contractor`.
