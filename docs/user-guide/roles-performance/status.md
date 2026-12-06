# Roles Performance: Status

*For everyone who opens Roles Performance. It is the first tab.*

Status shows **where things stand right now**, and **why the rest is not done**,
for drive test, ICT and CRA. It is a snapshot as of the last CPM import (the
date is at the top), not a month. Counts are in villages and sites.

## Whose figures

The PM and the general manager choose whose figures in the title: the whole
country (the default), a person, a CRA region or a province. A coordinator or
regional manager sees their own scope, and can pick one of the contractors
working in it. A contractor sees only their own sites and has no choice to
make.

## The progress chain

Six cards, left to right: **Total assigned**, **On air**, **DT done**,
**ICT approved**, **CRA approved** and **Approved by both**. Each card shows
villages and sites, and its share of the card before it (ICT, CRA and both are
shares of DT done). A contractor has five cards: **Assigned to you** comes
first and there is no On air card.

"Total assigned" is the same number as "Total villages" on the Area tab for the
same scope. A site is **approved** only when all of its villages are.

## Why not done yet

Three columns list the villages that are not done:

* **Drive test · not done**: on air, drive test not done. A contractor sees
  **Drive test · waiting for you**.
* **ICT · not approved** and **CRA · not approved**: drive test done, not yet
  approved.

Choose **By reason** or **By owner** above the columns.

* **By reason** groups the rows: *In progress*, *Problematic*, *Waiting*,
  *Rejected*. Each row says who owns the next step. A contractor's drive test
  column has *Waiting for your drive test*, one row per province, then
  *Handed in*.
* **By owner** merges the rows into one line per person or team, with their
  reasons underneath.

Every row shows villages, sites and the **oldest** wait in days. A wait over
60 days is red. The bar is grey for in progress, amber for waiting and red for
problematic or rejected. A zero shows as a dash.

The two rows with the most villages and the longest wait carry **Push**: they
are where a nudge helps most.

A site with open fixes in two categories appears in both rows. The group and
owner totals count each village once, so they can be lower than the rows added
together.

Rows marked *from CPM* have no state in UEP: they are read from CPM's drive
test column and age from the on-air date. Rows marked *imported* come from
before ICT and CRA were filed in UEP.

## Opening the list, and Excel

Every number is a button. A card opens its villages; a row opens the villages
in it; a group of owners opens that owner's. The list opens on the right. It
counts villages, and **Sites** switches it to sites. **Export to Excel** (if
you have the Exports permission) writes exactly the rows you are looking at:
the count in the file is the number you clicked.

## The address

The tab is in the path (`/reports/kpi/status`). The scope and the mode are in
the address too (`?scope=rm:Name&mode=owner`), so a link opens the same view
and Back works.
