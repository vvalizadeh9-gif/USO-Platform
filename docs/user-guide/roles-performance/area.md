# Roles Performance: Area / My area

*Area for the PM and the general manager. My area for regional managers,
coordinators and contractors, and the page they land on.*

Area shows **where things stand today**, against national, as of the last
CPM import (the date is in the subtitle). It has no month picker.

The PM and the general manager choose **whose** area in the title: the whole
country (the default), any person, a CRA region or a province. Everyone else
sees their own: a regional manager or coordinator sees their provinces and
CRA regions, and a contractor sees their own sites.

## The pipeline

The list on the left is the area's pipeline, in villages:

1. **Total villages** (for reference; it is not a choice). A contractor sees
   this as **Assigned** and has no On air row;
2. **On air**, **DT done** and **Fully approved**, as a share of all villages;
3. **ICT approved** and **CRA approved**, as a share of **DT-done** villages:
   a village is not eligible for approval until its drive test is done.

Each measure shows its village count and its rate. When you look at anything
other than the whole country, the rate line also shows the gap to national,
for example "94% · +3 pts": red when behind, cobalt when ahead, "±0" when
level.

Click a measure to rank by it. **Fully approved** is selected when the page
opens, and the choice is kept in the address (`?measure=`).

## Ranked against national

The panel on the right ranks the area's provinces, CRA regions or people on
the selected measure. The header says how many are below national, for
example "17 of 30 provinces below national".

Choose the breakdown above the list:

| You are | Breakdowns |
|---|---|
| PM, general manager | Provinces, CRA regions, Contractors, Coordinators, Regional managers (minus the kind you are looking at) |
| Regional manager, coordinator | Provinces, CRA regions, Contractors |
| Contractor | Provinces, CRA regions |

The **National average** row stays pinned at the top. Every other row shows
the name, a bar, the rate and the gap in points. The bar is grey up to the
lower of the rate and national. The difference is solid cobalt when ahead
and red stripes when behind. The black tick is national. Rows are sorted by
the gap, furthest behind first.

A row counts only **your** villages in that province, region or person's
patch.

Every row also shows **done** and **pending** villages for the measure you
picked: pending DT is villages minus DT done; pending ICT, CRA or Fully approved
is DT done minus approved.

**Small sample.** A row with fewer than **10 DT-done villages** is listed last,
with its counts and bar, a grey "Small sample" tag and no gap to national. Three
approvals out of three is not a 100% result. It is three villages.

Click a row to open it in Lifecycle Gaps.
