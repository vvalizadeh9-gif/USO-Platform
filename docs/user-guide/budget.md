# Budget

Insights > Budget. All amounts are in trillion rial (T). For the PM; an admin can open it for others, such as the CEO, under People > Access.

## Two budgets

- **Allocated budget**: the money ICT gives for a year. It is always on the page.
- **Assigned budget**: what the sites assigned in that year cost.

They are different amounts, and the page never calls either of them only "budget".

## The amounts

| Amount | Which sites | Which year |
|---|---|---|
| Assigned | every site assigned | the year of assignment |
| Used | on air | the year whose budget covers the site |
| Drive test | on air, and the drive test is done | same as used |
| Accepted | ICT and CRA have both approved all target villages | same as used |
| Depreciated | accepted, and on ICT's list | same as used |

Each is site cost plus extra cost. **Site cost** is the price in the price book for the resolution of the date, the site type, the technology and the number of villages. **Extra cost** is the access road and power of that site, at its exact cost.

## The tabs

- **Budget**: tick what to compare with the allocated budget. The pale part and the red amount are the gap. **Map** shows the same as one area.
- **Moves year by year**: when the sites of a year need more than its budget, the ones that went on air last do not fit. They first go back to the free budget of the year just before, at their own price. The rest moves to the next year.
- **Provinces**: one year or all, amounts or gaps. The allocated budget is one amount for the whole country, so it is not divided over provinces.
- **Sources**: the Excel files.

Press a year to open its account at the right; press it again to close it.

Two choices on **Sources** change the calculation: the date that sets the price (on air or assignment), and whether a site that moves to the next year takes the new price or keeps its own.

**Export** has the years, the provinces, every site with its price, and the sites to check.

## Bringing in a file

1. Open **Sources** and download the template. Take the one with the rows in use, and add to it: a new file replaces the old one.
2. Drop the file on the page, or on Admin > Data. UEP sees which one it is.
3. Look at what is new, changed and removed. If a row is wrong, nothing is saved; download the list and correct it.
4. Press **Import**.

| File | One row for | When |
|---|---|---|
| Allocated budget | a Shamsi year | once a year |
| Price book | a resolution, site type and technology | with a new resolution |
| Extra costs | a PO line; a site can have many | when there are new POs |
| ICT depreciated list | a site that ICT has depreciated | when ICT sends a list |

Every amount is in rial. To go back, open the files of a source and press **Take out**: the file before it is used again.

Sites, on-air dates, drive tests and approvals come from UEP itself.

## To check

Sites that do not count, or not completely: no on-air date, no row in the price book, an extra cost without a site on air, or a site that fits no year yet. Sources shows how many, the export shows which.
