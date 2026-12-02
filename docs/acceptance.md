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
