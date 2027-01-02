# Drive test: from the health check to DT done (PM and coordinator)

Every page has the list on the left and the action on the right. The box in the
yellow band finds a site or a village, and the side bar goes from page to page.
The clock on a card opens the history of
the site.

| Page | What you do |
|---|---|
| **Health check › Assignment** | For the PM and the assignment owner. Tick sites, choose a contractor, *Assign*. A site that was fixed says so and shows who checked it before. *History* has one row for each batch: its date, contractor, days and sites. Choose a batch to see how many sites are normal, how many are not, and why. |
| **Health check › Review** | A batch comes here when the contractor has answered it. Its sites stand under *Not normal* and *Normal*. Send the ticked ones to drive test, or to problematic with one or more categories: each category's team gets the site. *History* keeps the decided ones. The PM and the assignment owner also have the problem sites here, see below. |
| **Drive test › Assignment** | As for health checks, for the sites that are ready. *History* says of each batch how many sites passed, were sent back or still wait. |
| **Drive test › Review** | Read the Resolution 283 result of every village: 12 items, green or red, with the value of each. Press an item to see it in full. *Confirm drive-tested*, or *Send back* with a reason: the test starts again as the next round. A test sent before UEP checked reports says *Not checked*. *History* keeps every reviewed test. |
| **Submissions** | See `submissions.md`. |
| **Repeat drive tests** | For the PM and the assignment owner. See below. |
| **Site history** | Every site with its step and how many times it was rejected. *My actions* lists what you did; each can be undone for two minutes. |

A message after an action has *Undo*, for two minutes and until somebody works
on the site.

## Who assigns

The PM, and one coordinator whom the PM chooses: the *assignment owner*. The
owner assigns in all provinces, and moves work between contractors. On the
other pages the owner works in their own provinces, like every coordinator.

The other coordinators open the same two Assignment pages and see the progress of
their own provinces: what waits, what each contractor holds, and who assigns.

## Problem sites, on Health check › Review

| Tab | What it has |
|---|---|
| **Waiting for you** | Sites a team sent with *Other*, and sites a team says are fixed. *Confirm as fixed* sends the site back to Health check › Assignment. *Not fixed* returns it to the same team, with your reason. A site can also go to any other team, with a comment if you want. |
| **With fix teams** | Every open problem, its team and its days. |
| **Moved 3+** | Sites that went from team to team three times or more. |
| **Resolved** | Finished problems, and whether the next health check passed. |

Press a site to see its journey: who had it, for how many days, what they wrote,
and the file of the contractor if there is one.

## Repeat drive tests

When CPM adds villages to a site that is drive tested, the site stays done and is
counted once, with its first date. Only the new villages are tested, as a repeat
drive test. This page lists them with both dates, the contractor and the PO, and
*Export* makes an Excel file.

- **New PO**: the site has a completely new village.
- **No new PO**: the new villages were اقماری in CPM before, and the same
  contractor tests them.

Sites that were passed over before UEP-130 are counted at the top: *Send N sites to assignment* brings them in.

## Paste a list

*Paste a list*, over the list of sites, assigns many sites at once.

1. Paste one site on each line as `Site ID-Site type`, for example
   `S1300-New site`. Two columns copied from Excel work too. At most 500.
2. Each line says *Yes*, or why it cannot be assigned: not found, already with
   a contractor, waiting for a fix. *N cannot be assigned* shows only those.
3. Choose the contractor and press *Assign*. Lines that cannot be assigned stay
   in the box.

The site type can be left out when the ID has only one site.

## Move sites to another contractor

Open the batch in *History* and press *Move N waiting sites*. It lists the
sites the contractor has not answered. Tick them, choose the new contractor,
write why, and press *Move*.
The new contractor's days start again. There is no *Undo*: move them back.

