# Contractor dashboards

*For contractor accounts. Every figure counts your own sites and villages.*

## Drive test dashboard

* **Total assigned:** every site (work item) that is yours, on air or not.
* **DT done:** assigned sites whose drive test is **approved**. A submitted
  drive test that is not yet approved does not count.
* **Pending DT:** Total assigned minus DT done.

The chart **Assigned vs DT done** places each site in the month it was assigned;
the gap between the lines is what is pending.

**Breakdowns** has two views:

* **By province:** DT done and pending for each province.
* **Assignment → DT done:** days from the assignment date to the drive test
  date, for DT-done sites:

| Band | Days |
|---|---|
| 1W | 0 to 7 |
| 2W | 8 to 14 |
| 3W | 15 to 21 |
| 1M | 22 to 30 |
| 2M | 31 to 60 |
| 3M | 61 to 90 |
| > 3M | over 90 |

Done sites with no assignment date, or no drive test date, are counted on a
line under the chart.

## Acceptance dashboard

* **In acceptance:** your villages that have an acceptance case. Acceptance
  starts when the drive test is approved and the site is on air. It is the same
  set your ICT and CRA results pages show.
* **Fully accepted:** approved by both ICT and CRA.
* **Remaining:** the rest, split into rejected (must be fixed) and no answer yet
  (to follow up).
* **Filters:** the year, and a province or a CRA region. ICT works by province,
  CRA by region.
