# Problem sites: Fix queue and Review (UEP-130)

A problem of a health check belongs to one team (a role). Every step is a row of
its journey, so a move never erases who asked for it and why.

1. The PM or coordinator sends a site to a team, by category.
2. The team answers *Resolved*, or *Not my area* with another team and a reason.
   The move is direct: nobody approves it. *Other* goes to the PM.
3. *Resolved* waits for the PM or the assignment owner. *Confirm as fixed* sends the site to
   Health check assignment; *Not fixed* returns it to the same team with a reason.

Layout: three cards of one height, the list, the answer and the journey. Ten sites
a page, so nothing scrolls. The problem sites are tabs of Review, not a page.
Under 1400px the tabs use shorter names; the full name stays for screen readers.

Who sees what: a team sees its own sites only. The problem tabs are for the PM and
the coordinator chosen in Admin (`moves_problem_sites`).
