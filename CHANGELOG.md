# Changelog

## Unreleased

- **UEP-130: fix teams, repeat drive tests, batches, and faster pages.** User note: "not my area goes directly to the other team", "site journey person by person", "after fixing an issue by any owner, then pm / coordinator must confirm", "make the landing page better for them", "it is approved, dont change cpm speed"
  - **Fix queue:** *Resolved*, or *Not my area* straight to another team with a reason. *Other* goes to the PM. The journey of the site, the contractor's file and a History are beside it.
  - **A fix is confirmed.** When a team says *Resolved*, the PM or the coordinator chosen in Admin confirms it; then the site goes back to Health check assignment. *Not fixed* returns it to the team with a reason.
  - **Problematic sites is no page any more.** It is in Health check > Review: Waiting for you, With fix teams, Moved 3+, Resolved. Only for the PM and the coordinator chosen in Admin.
  - **Home of a fix team:** total assigned, resolved, sent to others, in the basket, late and average days; then the ten oldest sites. No apps.
  - **Health check:** the contractor can add one file for the whole site.
  - **Repeat drive tests:** when CPM adds villages to a tested site, the site stays done and is counted once. Only the new villages are tested, and the contractor sees them with *New PO* or *No new PO*. The PM has a page for them, with Excel, and can send the sites that were passed over before.
  - **Batches:** a contractor's Drive tests opens with the batches: number, date, sites and how many are done.
  - **Speed:** the yellow screen after sign-in is 0.35 s, not 0.9 s. Home shows the last numbers at once and then the new ones. Home and Monthly plan ask the database far fewer questions. CPM compare and import are as they were.
  - **Deploy:** backend and frontend images together; one migration (`b4d8f2a6c9e3`), no environment change.

- **UEP-98 fix: the copy works on a server that says "18.6.0".** User note: after the PostgreSQL 18 fix the copy still failed with `server version mismatch` (server 18.6.0, pg_dump 18.7).
  - PostgreSQL's tools read three numbers as a version far newer than 18. A few lines loaded in front of them (`backend/pg_version_fix.c`) read it as 18.6.
  - **Deploy:** the backend image only; no migration.

- **UEP-98 fix: the copy works on PostgreSQL 18.** User note: "the last try did not work" on Admin > System > Backup; the log said `server version mismatch`.
  - The backend image now has the tools of PostgreSQL 16 and 18, and uses the set that fits the database. A file made on 18 goes back into 18 or newer, not into 16.
  - **Deploy:** the backend image only; no migration.

- **UEP-98: a copy of the whole UEP every week, to download, and a way to put it back.** User note: "i want to have a copy of UEP every night and UEP give me a download link", "if i erase everything and use this backup file then everything from site village, users and even all uploaded files should be there", "can u make the backup weekly ? ... or add a button for manual backup creation"
  - UEP makes one every Saturday after 02:00 and keeps it 14 days. *Make a copy now* makes one at any time.
  - **Admin > System > Backup**: the newest copy with one *Download*, the earlier ones, and *Put a copy back*. One file has the database and every uploaded file. Admin only.
  - It is locked with a password an Admin chooses once. UEP does not know it.
  - **Admin > Today** asks to download it and says when it stopped. With a mail server each Admin also gets an email.
  - *Put a copy back* checks the whole file first, keeps a copy of UEP as it is, and then replaces everything in one step, or nothing.
  - **Deploy:** backend and frontend images together; one migration (`a9c4e7b1d6f2`), no environment change. The backend image now has PostgreSQL 16's own tools.

- **UEP-129: no flash after sign-in, and fewer jumps.** User note: "after login page there is green and then yellow screen ... check the motions also some screens load with delay", "fix them all and merge pr"
  - Sign-in goes straight to the role's start page. The old side bar no longer shows for a moment in between.
  - A list no longer looks squeezed and then spreads out when you go back to its tab.
  - Home's numbers are asked for while "Opening Home" shows, so they come sooner.
  - A loading work page shows a short card, not a tall blank one that shrinks.
  - The totals on Drive test and Acceptance count up on the first show only.
  - Month names on the Drive test chart are in English, as on Acceptance.
  - **Deploy:** frontend image only.

- **UEP-128: the logo without a frame.** User note: "the logo without yellow and black frame is approved"
  - The Golden tower stands alone, with no dark or yellow square behind it: browser tab, side bar, error page and sign-in. On the yellow bands it is the dark tower.
  - On the phone's home screen it is on white, because a phone icon cannot be see-through.
  - **Deploy:** frontend image only. A phone that already has UEP on its home screen may keep the old icon until UEP is added again.

- **UEP-127: a living Home and one even grey behind every page.** User note: "add some live motions like login page", "always user should refresh the page to see the new task added?", "grey 4 is approved", "B like login and background colors is approved, create pr and merge it"
  - **Home** has the yellow band of the sign-in page, with its moving lines and a pause button that this browser remembers. The numbers stand on the yellow, without the white box.
  - Beside the logo: **"Live, updated 20 s ago"**. When a task comes in, it says "1 new task, Drive test" for five seconds, the digits roll and the line lights up. Nobody has to refresh: Home reads itself every minute, as before.
  - **Every computer page** has one grey, `#dde2e7`, in place of the fade from white. The fields in the top bar have a thin edge.
  - Reduced motion turns all of it off. The phone pages are as they were.
  - **Deploy:** frontend image only.

- **UEP-126: less rounded corners on every computer page.** User note: "all squares are rounded, what if we reduce the rounded corners?", "ok make all 8 px"
  - Cards, side panels and lists 8px (before up to 26), buttons, fields and menus 6px, labels and checkboxes 4px, chart bars 2px. Sign-in too. Round things (dots, switches, faces) stay round.
  - The phone pages keep their own, rounder corners; the small bars they share with the computer are 2px there too.
  - **Deploy:** frontend image only.

- **UEP-125: Explorer has the side bar of every page**: Home, *All sites* and the stages, one press each; the other filters stay. The MTN logo moves from the title to the foot of the side bar. User note: "the logo is not in a good place", "explorer page doesn't have left side bar". **Deploy:** frontend image only.

- **UEP-124: the rest of Insights in the new look, compact lists, a new background and faster motion.** User note: "big numbers [...] there is too big. Make it like to assign", "1+7 is confirmed", "i just want to know what they did", "I need a very fast application with smooth transition and motion"
  - **Compact lists.** To review and History in Drive test, and Validation, ICT, CRA and Submissions in Acceptance, have the small rows of *To assign*.
  - **Background.** The yellow top is gone: white to grey on every page, and the MTN yellow on Home only. The MTN logo stands on Home and, pale, at the foot of the side bar. The side bar is 192px on every page, so it no longer changes width between pages.
  - **Status**: each reason says who has the next step and how much waited up to 3, 3 to 6 and over 6 months. New: what waited over 6 months, what needs only ICT or only CRA, and *By year* for On air and Drive-tested.
  - **Map**: a name on every province, four colours cut between the lowest and the highest place, green for done and orange for pending.
  - **Activity** is new: what each one did, step by step, with the last 14 days. Tabs *All*, *Drive test*, *ICT*, *CRA*; contractors, coordinators, regional managers or provinces; any days from a calendar. It opens on the last 7 days. Nothing about what waits.
  - **Ranking**: **A from 90%, B from 80%, C from 70%, D below 70%**, also on the phone. Inside a grade the higher percentage stands first (before: the higher quantity). Each line has the grade, what the next grade takes, and the grades of all four kinds of work.
  - **Lifecycle gaps, Contractors and Budget** are smaller and calmer. Every gap is one short row, and the two price rules of the Budget are one button.
  - **User activity** is a heat map: one line for each person, one square for each day, the quietest first, and what a person did in any days. **Only the PM sees it now**; the Viewer no longer does.
  - **Motion**: pages, cards, bars and side panels take about half the time, and a new press never waits for the one before.
  - **Deploy:** backend and frontend images together; one migration (`c6e2a8f4d1b7`, takes User activity from the Viewer), no environment change.

- **UEP-123: the new Acceptance dashboard.** User note: "we only focus on villages here", "cra data [...] should be based on CRA region not provinces", "filter for CRA yes, also add cra region filter in ict + cra tab then create pr and merge it"
  - The look of the new Drive test dashboard, **in villages only**. *ICT + CRA*, *ICT* and *CRA* change the whole page. The Gap is gone.
  - **Totals**: Drive-tested and Accepted, then Remaining = Rejected (must be fixed) + No answer yet (to follow up). *In review* and *Not filed* are now one: *No answer yet*, also on the phone and in the Excel file.
  - **The month**: Open + DT − Accepted = Close, how far it is behind its plan and where it ends at this pace. DT, Accepted and Close open their villages.
  - **What is left**: with both, *Approvals missing* shows what ICT and what CRA still has to approve. With one, *Rejected* by reason and, new, *No answer yet* by contractor, with the waiting time.
  - **CRA is by CRA region**, not by province, in the details. New filter **CRA region**: in place of the province for CRA, beside it for ICT + CRA. A province and a region cannot be chosen together, and neither has a plan.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-122: the new Drive test dashboard.** User note: "save this design system and rules", "create pr and merge this now"
  - **Totals**: On air and Drive-tested in one card, Pending = Ongoing + Problematic + Not started in the other. Each has sites, villages and a percentage: drive-tested of what is on air, pending and its parts of what is drive-tested.
  - **One chart with two tabs**, *Progress each month* and *Gap*. The distance from the plan stands on the chosen month, the others show it when pointed at.
  - **The month**, small under the chart: Open + On air − DT = Close, how far it is behind its plan, and where it ends at this pace. Press On air, DT or Close to see the sites.
  - **What waits, and how long**: *Problematic* by reason and, new, *Ongoing* by contractor. A longer wait is a darker part of the bar. A press opens the sites.
  - **One Filters button** for year, contractor and province, and the date of the data beside the title.
  - One meaning for each colour: blue on air, yellow drive-tested, orange problematic or behind, grey waiting. The phone page is as it was.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-121: Insights is back to its previous version.** User note: "roll back all changes of insights and all related tabs to previous version"
  - Drive test, with the site lists it opens, Acceptance, Status, Map, Activity, Ranking, Lifecycle gaps, Contractors and Budget are as they were before UEP-120. *Lifecycle gaps* is a page in the menu again.
  - The side bar, Home and the other apps keep UEP-120.
  - **Deploy:** together with UEP-120; no migration, no environment change.

- **UEP-120: simpler pages, one by one.** User note: "make it simple, avoid any busy area, minimal, modern, direct to the point", "history by batches", "contractors must see the submission process"
  - **Home** shows the total first, then what is late or due soon. Acceptance has one total, then ICT and CRA. Apps are an icon and a name.
  - **Side bar**: page names only, with more room. Each page keeps its own history, so *History* is now *Site history*.
  - **Assignment and Review**, health check and drive test: *To assign* or *To review*, and *History* by batch, with its date, contractor, days and sites. A batch shows how many sites are normal, how many are not, and why. Moving sites to another contractor starts from the batch. The 12 checks of a village are readable at once.
  - **Submissions** has two views, *To send* and *Batches*. A batch is marked as sent **before the letter has a number**; the three letters (MTN to ICT HQ, ICT HQ to CRA HQ and ICT provinces, CRA HQ to CRA regions) come later, each with number, date and PDF, and the PDF may come first. A picture shows how far the batch is. Late villages stand in their batch.
  - **Explorer**: the journey of a site has the SSV letters and the days from step to step. Press a step to see who did what in it, or *Play from A to Z*. The list has a column and a filter *SSV letter*. **Contractors see the letters of their own sites**, with the PDF; their Submissions page is gone.
  - **Modify record** shows the values as lines; a press changes one in place, with *Undo*. The reason is asked after a change.
  - **Acceptance** opens on the list; a village opens beside it. The buttons of the validation stand under the letter.
  - **Admin**: the templates are one menu, the names of inactive users open on demand. A Viewer no longer sees setting pages in the menu.
  - **Deploy:** backend and frontend images together; no migration, no environment change. The phone pages are as they were.

- **UEP-119: the new UEP logo, Golden tower.** User note: "golden tower is confirmed"
  - **One logo everywhere**: a golden telecom tower with its signal, in the style of the app icons. In the browser tab, side bar, Home, Explorer, sign-in, the error page and on the phone's home screen. Before, the browser tab and the error page still had two older blue signs.
  - Small sizes have a simpler drawing, so it stays clear in the browser tab and the side bar.
  - The Drive test app icon was cut off a little at the top. Fixed.
  - **Deploy:** frontend image only; no migration, no environment change. A phone that already has UEP on its home screen may keep the old icon until UEP is added again.

- **UEP-118: UEP's own icons.** User note: "it should be telecom base, exactly match with the data inside", "user must understand what is it in one shot"
  - **The eight apps have icons in full colour**: Home, Explorer, Drive test, Acceptance, Monthly plan, Insights, Data and Admin. The same drawing on Home, in the side bar, in the app launcher and on the phone.
  - **Every page has its own line icon** in the side bar, in one colour. The object says what the page is about (test car, health check clipboard, ministry, scales), and the badge what is done there (assign, review, send). Before, many pages shared a picture.
  - The search and Access use the same drawings. Arrows, close, search and other controls are as they were.
  - **Deploy:** frontend image only; no migration, no environment change.

- **UEP-117: CPM changes by stage.** User note: "all stages before on air it is ok, and automatically should be changed in UEP, we just needs to be informed but for on air and after on air, we should know what happened", "right now i should check each site id manually"
  - **Before on air, by itself.** On a site in design, site survey, digging, foundation and curing or tower installation, a new technology, village or site type goes into UEP with the file. A site that is no longer in the CPM leaves UEP, and *Bring it back* returns it with all it held.
  - **On air, the PM answers.** A site is on air when UEP or the new file says so, or when it has a drive test. All that changed on one site is one answer: Take or Keep ours.
  - **What changed opens by stage**, with how many sites stand where and who waits for an answer. A line says what changed (3G to 4G, villages 1 to 4) and what taking it means. The site panel has the villages with their ICT and CRA, the stage, and the next and previous site. *By type* has the totals, in the same style.
  - **Back to drive test** is chosen for a tested site that got a technology or a village no test covered, and can be switched off.
  - **Nothing is lost.** A village that leaves a site keeps its letters and results, and has them again when it returns. A site with a new type keeps its drive test, ICT and CRA; before, it became a second, empty one. A second type brings its villages at once.
  - **A newer file asks again** with its own values, so an answer is never about an old file.
  - The answers moved from Import and Today to What changed. Import says beforehand how many sites are updated and how many will wait.
  - **Deploy:** backend and frontend images together; one migration (`a9c4e7d2f5b8`), no environment change. Changes of sites before on air that wait from earlier files are taken over by the hourly job, a few minutes after the start. Sites that left the CPM with an earlier file are not touched.

- **UEP-116: site ZIPs of 150 MB and more, with everybody at work.** User note: "each month 100 drive tests and each one 150 MB", "all working at the same time". Found in a lab with one year of data and 26 users.
  - **Downloads arrive whole.** nginx kept what the browser had not taken yet in its own `/tmp` (64 MB on Kubernetes) and cut a larger file off when that was full. Large files now go straight through.
  - **UEP no longer runs out of memory.** A site ZIP was held whole in memory while it was stored, downloaded or put into an ICT package; several at once stopped a backend process. It is now read and written 8 MB at a time.
  - **Uploads and downloads do not take the places of pages.** Checking a site ZIP and sending a large file wait in their own lines.
  - **Persian file names.** Opening a letter scan or a drive test file whose name is in Persian gave a server error. It opens now.
  - **Deploy:** backend image only; no migration. New optional settings: `MAX_DOWNLOADS_AT_ONCE` (6), `CHECK_WAIT_SECONDS` (540).

- **UEP-115: a clean, professional UEP, and the drive test assignment history.** User note: "i need sth clean and focus on subject", "assignment needs assignment history as well as hc history"
  - **Assignment history for drive tests.** Beside *With contractors* on Drive test assignment, as health checks have: every batch, to whom, by whom, when, and what became of each site (drive-tested, to review, sent back, waiting, returned, moved). Assignments from before UEP and from the CPM are in it.
  - **One name for each page**, in the side bar, the title, the search and the browser tab: Health check assignment, Health check review, Drive test assignment, Drive test review, Problematic sites. The step bar at the top of the Drive test pages is gone; the side bar shows the same pages.
  - **Less text.** Advice, repeated words and explanations of the screen are removed. Admin says Import and Revert.
  - **Drive test review shows the result as boxes**, the same as the contractor sees.
  - **Explorer names the next step** in place of *Take action*: Assign, Review or Send drive test. The PM sends a drive test for a contractor with the same site ZIP.
  - No access and page errors use the design of the other pages.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-114: one assignment owner, and assigning from a pasted list.** User note: "i want to choose one coordinator as owner of assignment, so that he/she could have access to all provinces", "there should be a box to assign as bulk, list of sites as site id-site type"
  - **Assignment owner.** Admin, People, *Assignment owner*: the PM (or an Admin) chooses one coordinator. That person assigns health checks and drive tests in all provinces, for the two Assign pages only; everything else stays in their own provinces. A new owner replaces the old one, and *Undo* gives it back. When the owner gets another role or is switched off, there is no owner until a new one is chosen.
  - **The other coordinators only see the progress** of their own provinces on both Assign pages: how many sites wait, who holds them, and who assigns. Reviewing results and drive tests is unchanged.
  - **Paste a list.** Up to 500 lines of `Site ID-Site type`, or two columns from Excel. Each line says at once whether it can be assigned, or why not. The good ones go to one contractor with one press; the rest stay in the box.
  - **With contractors.** The PM and the owner can move sites that a contractor holds to another one, with a reason. All of them move or none. The round and the villages stay, and the new contractor's days start again.
  - Two people who assign the same site for a health check at the same moment can no longer both succeed.
  - **Deploy:** backend and frontend images together; one migration (`d6a9f3c1e8b4`), no environment change. **Choose the owner right after the deployment:** until then only the PM can assign.

- **UEP-113: what the CPM changed.** User note: "change from last CPM as summary", "per site change, per village change", "keep the history as well"
  - **Admin > Data > What changed.** Every CPM file is compared with the CPM file before it. The totals per site type and per village type (before, added, removed, new type, now) and how many other values changed. A number opens its sites or villages, a site opens its own story through every file, and Excel saves the list.
  - **Decide first.** The PM takes the CPM value or keeps ours on this page too. Bring in shows the same totals behind *See it by type*.
  - **Read by meaning.** A date, a space or a letter typed another way is not a change. A site that got its ID, or a village that moved to another site, is one line and not one removed and one added.
  - **What UEP did** is said where it is not simply taken over: waits for an answer, PM kept the old value, UEP keeps its own value, still in UEP but not in the CPM.
  - **The history stays.** The CPM files that are already kept are compared too, by the backend's hourly job. *Erase CPM data* keeps the history; *Erase all data* removes it.
  - **Who:** Admin and PM see everything, a coordinator their own provinces. New access "What the CPM changed".
  - **Deploy:** backend and frontend images together; one migration (`c8f3d1a6e5b9`), no environment change. The older files appear a few minutes after the start.

- **UEP-112: Modify record.** User note: "correct should be modify", "a menu appear in the left of our screen not in that right side bar"
  - **Correct record is now Modify record**, in the site page, the list, the panel, Site history and the messages.
  - **Lists stay inside the side panel.** Some site contractors in CPM have names of more than 100 letters, which made the list wider than the panel and moved it over the page. A long name now takes a second line. The same for every list in a side panel.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-111: RAR accepted for a site upload.** User note: "add rar to the the eligible upload file types".
  - A contractor may send the site as one RAR instead of a ZIP: same folders, same 250 MB limit. No password, not split into parts.
  - The server rewrites the RAR's `ICT` folder as a ZIP (`services/dt_rar`), so checks, village files and ICT packages are unchanged.
  - **Deploy:** backend and frontend images together (the backend image now installs `libarchive`). No migration, no setting.

- **UEP-110: Correct record.** User note: "coordinator and pm needs to modify drive test contractor, status of cra and ict and everything", "even i want to access to modify the uploaded by cpm items as well", "attachments should be included to be modified, removed, added"
  - **One place to correct a site.** *Correct record* on Explorer's site page, and *Correct* for sites ticked in the list (up to 100). PM: every site; coordinator: own provinces; nobody else sees it. On a computer, not on a phone.
  - **What can be corrected:** the DT contractor, its date, the drive test result; ICT and CRA of each village and technology, also back to Waiting, with letter, reason, owner and comment; and every value of the site and its villages that came from CPM. Site ID, site type and village ID stay locked, because UEP finds the CPM rows by them.
  - **Files.** Letter files and the SSV report of each village can be opened, added, replaced and removed. A letter's file changes for every village of that letter on the site. An SSV report has to pass Resolution 283, as a contractor's does.
  - **A corrected CPM value is kept** when the next CPM file comes. The panel shows what CPM says, and *Use CPM* goes back to it.
  - **It counts at once.** Why it is corrected must be written; Site history keeps the old and new values with the name and the date. A save is done whole or not at all.
  - A new DT contractor takes over the open ICT and CRA results. ICT and CRA stop while the drive test is not Done, and their history stays.
  - **Deploy:** backend and frontend images together; one migration (`b5e2c8f4a7d1`), no environment change.

- **UEP-109: one ZIP per site for drive tests.** User note: "contractor should share the zip file instead of ssv report", "approved, go ahead to create PR and merge it"
  - **The contractor uploads one ZIP for the site** (`Site ID/ICT/<village ID_name>/{Log file, KML, Report}`, up to 250 MB) instead of one report per village. An `MTN` folder in it is left out. Every village is checked against Resolution 283; if one fails, nothing is kept and the whole ZIP is uploaded again.
  - **Sent in 8 MB parts.** After a lost connection, Continue upload goes on from where it stopped. No Ingress change.
  - **New Drive tests page:** four steps, one box per KPI with its limit and result (green passed, red failed), and the date and Send in a bar at the bottom. A Help button shows how to make the ZIP and how to fix each error.
  - **ICT package** keeps the contractor's village folder names and their Log file, KML and Report folders.
  - **Staff and reports already in UEP** work as before.
  - **Deploy:** backend and frontend images together; no migration. New setting `MAX_SITE_ZIP_MB` (250, the default). Files are kept in PostgreSQL, 25 to 200 MB for each site: plan disk space and backup time.

- **UEP-108: seven fixes in Drive test, Acceptance, Explorer and the bell.** User note: "try to show site id list, then province", "i filled ICT, but UEP shows CRA is approved as well", "notification icon is half hidden", "explorer should be in attached template", "right side bar is busy and scrollable"
  - **Drive test dashboard.** The panel behind a number names the site IDs first (the 100 that wait longest, or were tested last), then the provinces. For every role, and on the phone.
  - **Approval journey.** An approved drive test is a grey car, no longer the green tick of an ICT or CRA approval. An authority that has not approved ends with what it waits for. A contractor keeps the journey of a village after both have approved it; before, it said "Village not found".
  - **Bell.** The count stands beside the bell, not over it, and the bell is solid while something is unread.
  - **Explorer's Excel file** has two sheets with one row per village: Drive test (type, technology, contractors, stage, health check and drive test dates, aging) and Acceptance (ICT and CRA status, letter, days waiting, reject reason; drive-tested villages only). "Days in stage" and "Days late" are gone.
  - **ICT and CRA result form** fits a laptop screen without scrolling: shorter rows, small file buttons, and the reason and its owner as two lists.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-106: Admin > Data, a new page for bringing files in.** User note: "make the upload smaller, and upload read compare bring in bigger and like premium apps, also change layout of templates"
  - **Four large steps** across the top show where the file is and what each step found. The upload card grows from the progress of the file, with the time left, into the review, and ends on what came in.
  - **Templates** are tiles beside the card.
  - **History** is a tab of its own and takes the place of "Brought in": every file with its size, what came with it, a filter by kind, the file itself, What changed and Take out.
  - **Faster CPM file.** It is sent to the server once instead of three times, and read by calamine, about a third of the time openpyxl took; on the 10,059-row file both readers gave the same values in every column (two village names lose a stray `_x000D_`). A first import no longer risks taking minutes on PostgreSQL.
  - **Deploy:** backend and frontend images together; no migration, no environment change. The backend image has one new package, `python-calamine`.

- **UEP-105: pages open faster and move smoothly.** User note: "Motions and web components is not smooth, also i want that loading of each page should be 0 second"
  - **A page seen before opens at once** (under 0.1 s, before 0.2 to 1.9 s) with its last numbers, and reads the new ones behind them. After a change somebody else made, the old numbers can show for a moment. Saving, deciding or signing out in the tab forgets them.
  - **First openings are faster** where the server converted the same Shamsi dates and technology names again and again: the server answers Ranking in 0.2 s instead of 1.8 s and Acceptance in 0.6 s instead of 0.8 s (measured with the CPM file of 14050914). The numbers are unchanged.
  - **Changing page** on a computer: the old page stays until the next one is ready (at most 0.3 s), then fades over it, and the side bar slides instead of jumping. Not for a person who asked for less motion, and not on a phone.
  - **Long lists** (health check, drive test and acceptance work) draw one screen first and the rest after it.
  - **Unchanged:** every first opening still reads from the server, so it is not 0 seconds. Page files are still downloaded on the first visit.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **UEP-104: Acceptance, search and the contractor's Sent tab.** User note: "comment should be mandatory only for rejected sites", "there should be an export on village base", "pm and coordinators should have access to modify old data", "put search box in all screens", "there should be the history of cpm as well as what we did in uep"
  - **Comments.** A letter for ICT or CRA needs a comment only for a rejected village. In Fill by letter each village has its own comment behind an icon: an outline while empty, solid once written, red when a rejected village still needs one.
  - **History holds the CPM files too.** Every ICT and CRA result that a CPM file brought stands next to the work in UEP, marked "CPM file", with its letter and comment. A result opens the whole story of the village, oldest first. **All months** is a choice beside the months.
  - **Correct this result.** In History, the PM (all villages) and a coordinator (own provinces) can change the result, the letter, the reason, the owner and the comment of a village's latest confirmed result. It counts at once. Why it is corrected must be written; the old and new values stay in the history with the name and the date. A contractor cannot; the page tells them to email the PM.
  - **Export** on ICT and CRA results (To do and History), validation and My basket: Excel with one row per village, the ones that the page shows.
  - **Search** is a full box at the top of every page, also in the Drive test app. The site list behind the Drive test dashboard can be searched by site, village or province, and its Excel file follows.
  - **Sent** in the contractor's Drive tests keeps every drive test the company sent, newest first: Waiting, Approved or Sent back, with its SSV files and the reviewer's comment. Before, a test left the tab once it was answered.
  - **Explorer** shows the site contractor and the DT contractor side by side. Everywhere else "contractor" is the DT contractor.
  - **Deploy:** backend and frontend images together; one migration (`d4f7b1c9e6a2`), no environment change. The CPM files imported earlier are read into the history by the backend itself, within the first minutes after it starts. Do not use Erase data before that: it deletes those files.

- **UEP-103: a compact size for every page on a computer.** User note: "i think everything is too big"
  - **Smaller, so more is on the screen.** Text is 13px (never below 12), page titles 22px, rows, buttons and filters 32px, and the side bar of Insights 200px with one line per page. Boxes, padding and icons are about four fifths of what they were. Explorer shows about two more rows at Windows 125% and four more at 150%.
  - **For everybody,** with no setting. It replaces the 90% page of UEP-96.
  - **Unchanged:** phones and the sign-in page.
  - **Deploy:** frontend image only; no migration, no environment change.

- **UEP-102: the yellow side bar is the Viewer's only.** User note: "refine left side bar of viewer only, not other users, roll back those users to previous version"
  - **Back as before UEP-101** for every other role: the white side bar of Insights, its order of pages (Drive test, Acceptance, Status, Map, Activity, Ranking, Lifecycle gaps, Contractors, Budget), Home's Apps, and Insights opening on Status for a regional manager. The order on phones is back too, for everybody.
  - **Who has the yellow one:** whoever starts on Rollout today, so a role made in Admin with that start page has it too. The Rollout today page does not change.
  - **Deploy:** frontend image only.

- **UEP-101: Rollout today, drawn anew.** User note: "light to gold and yellow left panel is approved"
  - **One golden curve** in place of the funnel, from assigned to accepted. ICT and CRA stand side by side, because they work in parallel. Villages are the number everywhere, sites the second one. A step opens its Insights page.
  - **This month:** each tile has its sites and, where Monthly plan has an Internal PIP, how far it is ahead of or behind what is due by today. Drive tests are compared in sites, ICT and CRA in villages, as they are planned. On air has no plan and keeps its six months.
  - **Highest and lowest:** ICT by province, CRA by its nine regions, as a share of the drive-tested villages. Under 10 tested villages a place is not ranked. A press opens it on the Map.
  - **The side bar of Insights is MTN yellow,** for everybody who opens Insights. Pages stand under "How far are we?", "What is stuck?" and "Who delivers?", each with a line of what it shows. This order is also the one on phones, and Insights opens on the Map for a regional manager, not on Status.
  - **The Monday email** is a switch at the foot of that side bar, not a button on the page. What it says has not changed.
  - **Gone from the page:** the date line, the chart's title, and the list of three provinces at each end.
  - **Deploy:** backend and frontend images together; no migration, no environment change.

- **A contractor sees Assignment, not On air.** User note: "on air should be removed for contractor, it should be replaced with assignment"
  - **Drive test and Map, on desktop and phones.** A contractor's sites count from the day they were assigned. The Map, its Excel and its PDF have no On air layer for a contractor; the first step is Assignment. The site list shows "Assigned on" and "Days assigned". Everybody else sees On air as before.

- **The CPM numbers count what the file says.** User note: "make sure everything is counting correctly"
  - **ICT and CRA.** The Status column decides: Pending and Remain are waiting, WF Letter is not approved, a Reject is rejected. A 0 in a technology cell is a blank. A later file can take back an approval that came from CPM; what was decided in UEP is kept.
  - **No Site ID.** Each village without a site ID is a site of its own, in its own province. Before, all of them were one site in one province.
  - **A site with rows that disagree** takes its stage from its first row on every import, not only on the first one.
  - **Deploy:** backend and frontend images together; no migration. Import the CPM file again.

- **Pending ICT and CRA acceptance follows the drive test contractor.** User note: "when we say contractor, it means DT contractor"
  - **Rule.** A village's pending ICT and CRA acceptance is on the Home and in the ICT and CRA results of the site's drive test contractor (DT SC in CPM, or the drive test approved in UEP). That contractor files the letters. Where CPM names no DT SC or says "Site SC", only the PM and the coordinators follow it. The site contractor never has it.
  - **No change:** the PM sees all, a coordinator every contractor in their provinces, a Viewer has no pending work on the landing page and reads it in Insights.

- **Contractors start at zero: drive tests finished in CPM are not work to do.** User note: "everything must be zero at the beginning for contractors"
  - **Cause.** The CPM import keeps the assignment date of a site whose drive test is Done, as an assignment. The drive test lists read that assignment as open work, late from its old date.
  - **Rule.** A Done site whose assignment came from an import, with nothing tested in UEP, is finished: it is not in a contractor's Drive tests, the PM's and coordinators' "DT with contractors", the "With contractor" tab, the assign panel's open sites, or any late count, and its stage stays DT Done. An assignment made in UEP on a Done site, for villages added later, is still work.
  - **Kept.** The assignment dates in Explorer and Insights, and villages waiting for ICT and CRA.
  - **Deploy:** backend image only; no migration, no CPM import.

- **Only companies are contractors.** User note: "company list is site id-site type, while it should be only DT SC from CPM and also from added contractor in admin"
  - **CPM import.** DT SC is found by its header, not by its place in the file, and a value that starts with the row's site ID is never a company. A file with no DT SC header gets a warning before it is imported. A drive-tested site with no contractor gets the one CPM names; a name already in UEP is not changed.
  - **Admin > Contractors.** A company known only as a site contractor can be added, and shows by itself when CPM names it as DT SC.
  - **Deploy:** backend image only; run the migration `c6f1a9d3e7b4` (it takes the wrong names out), then import the CPM file again.

- **UEP-100: Insights, Contractors.** User note: "only pm, coordinators and viewer can see this page"
  - **One new page** that compares every drive test contractor, with four boxes of one size: drive test, ICT approval, CRA approval, and both approvals.
  - **Progress:** the share done at each step and the average days it takes. A day count in red is slower than all contractors together.
  - **Late work:** who holds the waiting work, and what is over 30 days. A press on a contractor lists the oldest sites or villages.
  - **Monthly:** twelve months of work done against the approved monthly plan (PIP), for all contractors or one.
  - **Who sees it:** PM, Coordinator and Viewer. Admin > Access cannot give it to a role limited to its own contractor, provinces or regions. Not on phones.
  - **Deploy:** backend and frontend images together; one migration (`b2e8d4f6a1c9`), no environment change.

- **Ranking is for the PM, coordinators and the general manager.** User note: "ranking should be visible only to pm, coordinator and viewer". Contractors and regional managers no longer see it; Admin › Access can give it back. **Deploy:** backend and frontend, run the migration `a4d9c1e7b3f2`.

- **The drive test report check looks at the measurements only, for now.** User note: "keep only technical check and remove matching the report with the site id or village id for now". A report that names another village is no longer refused. Of several forms in one ZIP, the worst one decides. To turn the comparison back on, set `MATCH_VILLAGE` in `dt_report_check.py`. **Deploy:** backend image only, no migration.

- **UEP-99: Explorer's filters in one menu, and steps that stand still.** User note: "merge the filters in top bar in a very beautiful menu"
  - **Filters.** One button in Explorer's top bar holds all filters and says what is chosen. It opens the categories first; a press on one opens its list, with a field to find a name when the list is long. The search box covered the last filter since the page became 1400px wide; with the bell in the bar there was no room for them.
  - **The list.** The Waiting column is gone and its room is shared by the others. A late site still says "Late" beside its stage.
  - **Long names.** A contractor's name that is cut is shown in full with the mouse on it, on the list and on the site page.
  - **Drive test app.** From step to step the bar, the bell, the title and the cards stand still, and only the list changes. The bell used to leave on every page until the server answered. The tabs inside the lists (To do and Sent, Ready and Batches and the others) no longer blank the page: the list stays until the next one has come.
  - **Deploy:** frontend image only, no migration, no environment change.

- **The Kubernetes test on GitHub fits a private repository.** Private repositories get 2 processors instead of 4, so the test cluster had no room for the frontend, the tests of `main` failed and no image was built. The backend asks for less CPU in that test only; `deploy/k8s/sizing.yaml` is unchanged. The browser tests have 60 seconds each there instead of 30, and the phone tests wait until the page is drawn. The Kubernetes schemas are in `deploy/k8s/schemas/`, because their download was refused.

- **A restore gives every uploaded file the mark it had that day.** When a damaged copy was made again, a restore of an older backup could leave a file marked "keep forever" that was not marked then. No file was lost. **Deploy:** update the `scripts/` folder on the machine that runs the backup.

- **UEP-97: motion that is smooth and short.** User note: "fix them all in one shut"
  - **Nothing arrives twice.** Status, Health check and the Drive test forms no longer vanish and slide in again two seconds after they open. When a filter changes, a chart's bars go once from the old length to the new one; before, they grew again, or did not move at all.
  - **Opening a page.** The yellow band is still between pages: its lines move on the first page only. Titles, cards and charts come in together and are at rest in about 0.6 seconds, where they took 1.3 to 2.3.
  - **Explorer, one site.** The whole journey is there at once. The small signals run along it one time, then the page is still.
  - **Side panels.** Every one, also on Home and in Admin, slides in from the side and out again.
  - **Buttons.** Every button goes down and up softly, in 0.12 seconds.
  - **Messages.** One look and one place on every page: the foot of the page, in the middle. The newest message takes the place of the one before.
  - **Less motion.** Who asks Windows or UEP for less motion still gets none of it.
  - **Deploy:** frontend image only, no migration, no environment change.

- **UEP-96: Explorer, Drive test and ICT validation, the details.** User note: "dt review for PM is empty !", "Error uploading SSV", "the PDF can't be read bcz u spend too much space to village in the left"
  - **The empty review.** CPM writes technologies in one word ("2G3G4G") and the review page got them so, and drew nothing for any site with more than one. They are split now, and the page draws a report also when it does not know the technologies.
  - **SSV upload.** A site with one village takes a file with any name. For several villages UEP asks which village a file is for when its name has no village ID. The server still refuses the report of another village. Village names are no longer cut.
  - **Drive test app.** HC, HC review, Assignment, DT review, Submissions, Problematic and History stand in a bar at the top again. The tabs of a list, such as To do and Sent, its filters and "N late" are on the list itself. Results no longer has a heart as its icon, and Drive test has its colour. Normal is green and Not normal is red.
  - **Assignment history.** Health check, Assign has a second tab with every batch: contractor, who assigned it and when, its sites, and what came back.
  - **Explorer.** The site page no longer says how long a site waits along its journey, and has no "Open in My Work" and "File letter". Both pages are centred, at most 1400px wide.
  - **ICT and CRA validation.** The list of villages is as wide as its rows need, and the letter has the rest. The PDF opens without its strip of small pages.
  - **Page size.** A 1920x1080 screen at Windows 125% shows every page at 90%. Other screens, phones and a browser already at 90% stay as they are.
  - **API.** `GET /hc/assignments` also gives `contractor`, `assigned_by`, `due_at` and `site_codes`, and the newest 1,000 instead of 200.
  - **Deploy:** backend and frontend images together, no migration, no environment change.

- **UEP-95: each uploaded file is backed up once.** User note: "actually more than 1,000 sites; i asked it to share 300 GB"
  - **Backup.** The nightly copy no longer holds every drive test report again. Each file is copied once into `backups/files/` and once, encrypted, to the other machine; the rest of the database is copied every night as before. For 2,000 reports that is about 54 GB in each place instead of 54 GB for every night kept.
  - **Checks.** Every Sunday all copies are checked, here and on the other machine, and a damaged one is copied again. The restore test puts 50 files back.
  - **Restore.** `restore.sh` stops before it changes anything when a file is missing. It also works on IT's database now, with UEP stopped. Old backups restore as before.
  - **GitHub tests.** A change is tested once, on its pull request, and only the parts it can break. `main` still runs everything before an image is built. `scripts/test-backup.sh` proves the backup and the restore.
  - **Deploy:** no image, no migration. Update the folder on the machine that runs the backup, and give `backups/` and the other machine as much space as the database. The first night copies everything and takes long.

- **UEP-94: ready for many people at once.** User note: "I don't want to see any error after production; fix all"
  - **Memory.** Each backend process takes 6 requests and 6 uploads at a time, and the others wait their turn. After a minute of waiting the answer is "UEP is very busy right now. Please try again in a minute." A backend pod gets 3 GB instead of 1, 2 CPUs instead of 1, and 640 MB of /tmp.
  - **Home.** Built in about half the time, and a browser tab nobody looks at no longer asks for it every minute.
  - **One contractor per site.** Of two people who assign one site, the second is told who has it. The database refuses a second active assignment. Replacing a contractor is Reassign, as before. A site that already has two keeps the newest.
  - **One decision per health check.** Of two people who decide one result at the same moment, the second is told.
  - **Sign-in.** An address is held back after 100 failures in a row, for 2 minutes (was 20 and 15 minutes), so an office cannot lock itself out. One account still locks after 5, for 15 minutes.
  - **Sign-out.** A tab left open signs out after 30 idle minutes. The notifications, activity and access checks kept it signed in.
  - **ZIP files.** A ZIP of drive test reports is unpacked one workbook at a time.
  - **API.** `POST /work-items/assign` and `/work-items/{id}/assignment` answer 409 for a site a contractor holds, and 404 for a contractor that does not exist. Any request can answer 503 with `Retry-After`.
  - **Deploy:** backend and frontend images together and **one migration** (`f3c8e0a2b5d7`). On Kubernetes import the whole new file, not only the image tag: memory, CPU and /tmp change with it. On the single server set `LOGIN_MAX_ATTEMPTS_PER_IP=100` in `.env`, and the server needs 3 GB free for the backend. New optional settings: `MAX_REQUESTS_AT_ONCE`, `MAX_UPLOADS_AT_ONCE`, `REQUEST_WAIT_SECONDS`, `LOGIN_IP_LOCKOUT_SECONDS`.

- **UEP-93: UEP on the phone, to see and to export.** User note: "all users should see their landing page which is customized for mobile and once they click see the list and could get export, customized explorer for mobile, also customized insight (all tabs)"
  - **Screen.** On a phone every role except Admin has pages of its own, not the computer's page made narrow: Home by step of the work (Before drive test, Drive test, Acceptance, Plans), Explorer with the site page, and every Insights report they have on the computer. A number opens its list. Pages with figures fit one screen from 360x640; only lists scroll. Back, the bars and the sheets follow iPhone and Android.
  - **Contractors: sending is on the computer now.** Health checks, drive test reports and the monthly target could be sent from a phone until today. On a phone these pages now say "Open this on the computer". Nothing changed on the computer.
  - **Export.** The same files as on the computer, to the phone's share menu or saved.
  - **No connection.** A page already opened stays readable, with the time of its figures. It is kept in memory only, and is gone on sign-out, when the access changes, or when UEP is closed. An export needs a connection.
  - **Home screen.** UEP can be added to the home screen with its icon: docs/user-guide/phone.md. There is no store app.
  - **Exports are recorded.** Every export of Explorer and Insights, from a phone or a computer, is in Admin > User activity with the person, the report and the filters, not the rows. Home and the export of one site already were.
  - **Removed.** The phone header, the bottom bar and the narrow layouts of the computer's pages.
  - **API.** No new endpoint and no changed answer.
  - **Deploy:** backend and frontend images together, no migration, no environment change. The frontend image serves `/manifest.webmanifest`.

- **Production readiness: the fixes of the audit of 24 December.** User note: "make UEP ready for production and make it 100 from 64"
  - **Import and Home.** A CPM file that changes the type of a site with a launch date is accepted again. The first Home after an import opened 14,000 acceptance cases one by one inside the page; the import does that now, in groups. Home loads less for everyone.
  - **Waiting days changed.** A village handed in before UEP waits from its drive test date on every page. Home and Status counted from the day of the import. Old villages therefore show as late on Home from the first day. No status changes, only the days.
  - **Two people at once.** A drive test can be decided once: the second person is told it was already decided. The same form sent twice at the same moment gets an answer, not an error. A fix can move to a team that already closed one on the same check. My health check shows every open check, however old.
  - **Map.** On PostgreSQL the village counts of the province detail left the server as text. They are numbers now.
  - **Backup.** `scripts/backup.sh` checks that the file can be read, copies it encrypted to another place, restores it as a test every Sunday, and tells UEP. It can also run between the nights. A failed copy stops with an error. BACKUP-RUNBOOK.md has the setup, and the part for Kubernetes.
  - **Alerts.** Admins get an email when a problem starts and when it ends: backup late or not copied, daily jobs, disk, sign-in without HTTPS, slow pages. Checked every hour.
  - **Server.** A query has a time limit, PostgreSQL is tuned, log files have a size limit, answers are sent compressed (the submissions list is 35 KB instead of 1 MB). In Kubernetes HTTPS is on.
  - **Libraries.** Python, Node 24, nginx, PyJWT, Pillow, axios, react-router, vite and vitest are current.
  - **Tests.** The backend suite also runs on PostgreSQL. Production images are built only after the tests pass.
  - **Screens.** Rollout today: the Monday button has its style and the chart fits a small laptop. Explorer: the late days are whole. Monthly plan: many regions no longer push the page sideways. Drive test history: step names do not touch. Long province names are shortened by words. Admin shows the real sign-in page. A page that is refused says why. IBM Plex is removed.
  - **Deploy:** backend and frontend images together and **two migrations** (`d1a6c8e0f3b5`, `e2b7d9f1a4c6`). New optional settings: the database limits in `backend/.env.example`; the alerts use the mail settings of the daily digest. On the single server: recreate the database container once for its new settings, fill in `scripts/backup.env` and renew the crontab lines from BACKUP-RUNBOOK.md. In Kubernetes: section 13 of KUBERNETES-RUNBOOK.md, before go-live.

- **UEP-92: Budget, the big picture of the ICT budget.** User note: "the CEO wants the big picture: the total budget, then the yearly budget, against assigned, on air, drive test, accepted and depreciated, and how much moved to another year"
  - **Screen.** Insights > Budget has four tabs. **Budget** compares the allocated budget of each year with the assigned budget, used, drive test, accepted and depreciated, as bars or as a map of the money, with every gap named. **Moves year by year** shows the budget that did not fit its year and where it went. **Provinces** shows who did what on the map of Iran, for one year or all. **Sources** holds the Excel files.
  - **Files.** Allocated budget, price book, extra costs and the ICT depreciated list go in as Excel, on Sources or on Admin > Data. UEP recognises the file, shows what changes, and saves nothing until every row is right. A new file takes the place of the old one; taking it out brings the old one back. Sites, on-air dates, drive tests and approvals come from UEP.
  - **Templates.** Each budget file has a template, empty or with the rows in use. CPM has one too, on Admin > Data.
  - **Rules.** docs/user-guide/budget.md. What a site costs follows the price book of its on-air date, or of its assignment date. What does not fit the budget of its year first goes back to free budget of the year before, then forward, at the new or the same price.
  - **Access.** Two new permissions, `insights_budget` and `budget_sources`, for PM on the first day; an admin gives them to others. The page is for people who see every province, because the allocated budget is not divided over provinces.
  - **API.** New: `/budget`, `/budget/export.xlsx`, `/budget/sources` (list, templates, preview, errors, commit), `/budget/files/{id}` and its `take-out`, `/admin/cpm/template.xlsx`.
  - **Deploy:** backend and frontend images together and **one migration** (`c9f5a1b3d7e8`), no environment change. After it, bring in the four files once.

- **Drive test dashboard: the numbers start under one top row.** User note: "my eyes look at the top, but the screen starts 20 percent lower; the titles below are too big; move everything up"
  - **Screen.** Title, filters and search share the top bar, so the totals start 68px higher and the yellow band is shorter. The search says only "Search", in bold, and a click anywhere on the field starts it. The titles of the month, Waiting time and Why problematic are 16px. The chosen month is marked at its name instead of by a tall yellow column. Persian month names under the chart are written whole. For a past year the line under the title says "Pending as of today".
  - **Waiting time.** Sites with no start date are a column of their own, "No date", so the columns add up to the total. No count has changed.
  - **For the next pages.** `oneRow` on `InsightsPage` gives a page this top. No other page uses it yet.
  - **Deploy:** frontend image only, no migration, no environment change.

- **UEP-85: every drive test report is checked against Resolution 283.** User note: "every report must pass the criteria, and only when it is green do we submit it; the checking should be automatic"
  - **Check.** The contractor uploads one report per village: the regulator's Excel form, or the SSV ZIP that has it, up to 50 MB. UEP reads it at once and compares up to 12 items with their limits: signal level and quality of 2G, 3G and 4G, and the FTP speeds of 3G and 4G. Only the technologies the site was asked for are checked. What the report does not have, such as call KPIs, is listed and does not fail it. A report for another village, a PDF, or one that cannot be read is refused with the reason.
  - **Send for approval** stays locked until the report of every village has passed, and the server refuses it too. A village's report is replaced on its own; one that passed in the last round is kept. A report from before this change has to be uploaded again when its site is sent back.
  - **Screen.** Drive tests shows rings: the outer one is the upload, inside it one for each technology, cut into its items. Beside them are the same rings laid flat, with the value of each item, or its limit before the check. Percentage, size and time left move while a file is on its way. Nothing moves when motion is reduced, and no value is rounded up.
  - **PM and coordinator** see the same result in Review, can open each report and download the result as Excel. The lists show which tests passed all items, and several can be confirmed at once with their total. "About this check" has who uploaded the file, when, the rules and the file's fingerprint (SHA-256).
  - **Which villages.** The form and the server now ask for the same villages: the targets, one per village code. A site with other villages could not be sent before.
  - **API.** New: `PUT` and `DELETE /work-items/{id}/villages/{village_id}/report`, `GET /drive-tests/{id}/result.xlsx`. `POST /work-items/{id}/drive-test/upload` no longer takes files for a site with villages. `check` is added to each report, `ssv_ready` to a contractor's queue, and `ssv_ready` and `ssv_villages` to the Explorer record.
  - **Deploy:** backend and frontend images together and **one migration** (`b8e4f0a2c6d7`). New setting `MAX_REPORT_MB` (50). The Ingress must allow 55 MB instead of 25. Reports are kept in PostgreSQL, about 27 MB for each village: plan disk space and backup time for it.
- **Monthly plan for DT contractors only.** User note: "monthly plan should be based on DT contractor, not site contractor"
  - **Rule.** The Contractor PIP lists the drive test contractors: the ones CPM names as DT contractor and the ones added in Admin > Contractors, with their Monthly plan switch on. Site contractors are out of the board, the targets and the PIP lists. One that already has a PIP for the month stays until the PM sets it to 0. Past plans stay.
  - **Deploy:** frontend and backend images, no migration, no environment change.
- **A smaller side bar and one icon set.** User note: "side bar is too big, the headers should be a bit bold, icons must match for the whole UEP"
  - **Side bar.** 208px on every screen (it was 224 to 256px), 36px rows, 14px names and 20px icons. Group names such as Health check, Drive test and Exceptions are bold headings. The pages not redesigned yet (Province owners, User activity, the site list) have the same side bar sizes, in light and dark.
  - **Icons.** Every line icon is Phosphor bold now; the app mixed it with IBM Carbon, and `@carbon/icons` is removed. A page has one icon, declared in the app registry. The app launcher draws the same app icons as Home.
  - **Deploy:** frontend image only.
- **UEP-84, part 2: the new Admin.** User note: "be creative and create a simple, clean and premium admin page"
  - **Screens.** Nine pages instead of sixteen tabs, in the frame of the Insights pages: **Today** (one thing at a time), **People**, **Contractors**, **SLA**, **Problem categories**, **Reasons**, **Data**, **Sign-in page** and **System**. PM and Viewer keep the pages they had, in the Data app. Old addresses open the new pages.
  - **People.** A person is one page with four tabs: Details, Provinces, Access, Password. Adding one is the same four as steps. The admin types or generates the password; it is shown once and changed at the first sign-in. Provinces are given by pressing them on a map. Access lists all seven apps with every tab: Off, See or Change, for a role or for one person.
  - **Contractors.** One switch per job, and a map of where each one works, read from CPM.
  - **SLA.** The whole journey of a site as one bar, with the days it adds up to; a repair or a rejection lengthens it.
  - **Data.** One place for every file: UEP recognises CPM, Mojri, or drive tests and letters, and shows what changes before anything is saved. The Mojri tracker page is part of it.
  - **Changes** can be undone at once, and stay in the audit log.
  - **Deploy:** frontend and backend images, no migration, no environment change. Part 1 goes first or together with it.
- **UEP-84, part 1: a permission for every page, coordinators per province, contractors per job.** User note: "in access there should be all apps and which tabs; provinces instead of CRA regions; which contractors are shown for each job". The server side of the new Admin; the Admin pages themselves follow in part 2.
  - **Access.** Pages that shared one permission have their own now: Insights (six pages), Drive test (Assign, Results, Problematic, History, and the contractor's three pages), Acceptance (ICT and CRA results, ICT and CRA validation, My basket), Import history and the Mojri template. The server refuses a page that is Off and a change on a page at View; at View a page shows its lists without its buttons.
  - **Nobody's access changes on the day.** The migration copies every role's level and every running personal exception, with its reason, its end date and who gave it. A test compares each role and exceptions before and after.
  - **Provinces.** A coordinator is given single provinces, and a province has one coordinator. Today's coordinators stay. Provinces given on the user form go through the same rule and the same history. Taking a province from a coordinator without a new one leaves it with "No coordinator". Reports by CRA region are unchanged.
  - **Contractors.** One switch per job instead of "Show in Drive test": health check, drive test, acceptance and monthly plan, each starting as the old switch was. Hidden means not offered for new work; open work and history stay.
  - **Users.** An optional phone number.
  - **API.** `PUT /admin/province-assignments` takes `province_id` instead of `cra_region`. `/admin/contractors` answers and takes `jobs` instead of `show_in_drive_test`, and adds `sites` per province. `GET /reference/contractors` takes `job`. Users have `phone`.
  - **Not changed for staff:** a Viewer can no longer fetch the Excel of a health check batch by its address; no page ever offered it to them.
  - **Deploy:** backend and frontend images together and **one migration** (`a7d3e9f1b5c2`), no environment change.
- **UEP-84: Monthly plan with an Internal PIP for each coordinator and a Contractor PIP for each contractor.** User note: "PM assign this pip and coordinator confirm or put their comment, finally PM could modify that and decide and automatically approved in system"
  - **Workflow.** A contractor shares a target, which only fills in the PM's number. The PM sets both PIPs on one board and presses **Assign both PIPs**; Contractor PIPs are approved at once. A coordinator confirms each own PIP or asks for another number with a comment. The PM keeps or changes it, and that approves it.
  - **Screens.** **Next month**, **This month** (done against both PIPs, red when the month will miss at this pace) and **History**, in the frame of the Insights pages. A coordinator and a contractor open on their own three cards. Plans, Internal PIP, the contractor's form and the change request of the running month are gone. Older links open Next month.
  - **Rules.** The Internal PIP of a month is the sum of its coordinators' PIPs, saved where every dashboard already reads it. Months before this keep their number. Fully accepted is no longer planned; its old data stays. Every change is kept with who, when, old and new number and comment.
  - **Home and notifications.** "Decide PIP comments" for the PM, "Answer your PIP" for a coordinator and "Share your target" for a contractor.
  - **API.** New under `/pip`: `GET /board`, `POST /target`, `/assign`, `/answer`, `/decide` and `/remind`. Removed: `/my*`, `/queue`, `/revisions`, `/internal-target`, `/{id}/approve`, `/approve-adjusted` and `/return`.
  - **Deploy:** frontend and backend images and **one migration** (`a7c3e9d5b182`), no environment change.

- **UEP-74: Drive test dashboard in the new UEP design, with the contractor's basket.** User note: "totals without percentages, each month against its plan, and one simple picture of what we had, what came in, what was tested and what is left"
  - **Screen.** `/reports/drive-test` has the frame of the other Insights pages, always light, no page scroll from 1280×720 up. Sites or Villages, year, contractor and province stand in the title row, with an x that resets them. Six totals, **Pending = Ongoing + Problematic + Not started**; Not started opens its details too. **Month by month** shows on air, drive-tested, the plan and what was missed; **Gap, cumulative** the pending since the project began (not for contractor accounts). The month card has four steps instead of the PIP ring. **Why problematic** shows up to six reasons, or the five largest and "Others"; a reason filters **Waiting time**. The details panel has the new look and says "Drive-tested" for "DT done".
  - **The basket of a contractor.** With one contractor chosen, or signed in as one, the month starts with the sites they had on day 1, then **New**, **Tested** and what is left. **Moved** is a fifth step, only in a month when sites went to another contractor.
  - **Rules.** No existing count has changed. Start + New − Tested − Moved is always the end of the month, the end of a month is the start of the next, and the end of the open month is Pending. A site without an assignment date counts from its on-air month, as does one tested before its first assignment. Consecutive rounds with the same contractor are one stay. The open month is measured against its plan by today.
  - **Shared parts.** The filters, the month chart, the month card and the arrow keys of the Acceptance dashboard moved to `components/insights-kit/` and both pages use them. The Untitled UI look (UEP-63) is gone. On a phone the line between two parts of a sum no longer crosses their names, on Acceptance as well.
  - **API.** Each period of `GET /drive-test/dashboard` adds `basket: {start, new, tested, moved, end}`, null without one contractor. Nothing is removed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-83: Drive test app in the new UEP design, with the history of a site and what the contractor submitted.** User note: "list left, action right; the problematic sites and the history of each site are too important; the contractor sees how many of their sites are in the submission list"
  - **Screens.** Assign health checks, Results, Assign drive tests, Review, Submissions, Problematic, History and the contractor's Health check, Drive tests and the new **Submissions** have the frame of the Insights pages, always light: the list on the left, one card with the action on the right, no page scroll. The step strip, the team tiles, the DT done page and the full-width lists with a panel below are gone. Older links open the page they mean.
  - **History of a site.** The clock on every card opens who did what, by round: rejected, sent to a team, fixed, checked again, drive test, SSV reports, batch and Mojri. **History** lists every site with how many times it was rejected; Drive tests, Health checks and My actions (with Undo) are views of it.
  - **Problematic.** The list shows the category of the problem; the contractor's words are on the card and in the history. A PM or coordinator can **Mark fixed** for a team, with what was done; the site goes back to a health check as the next round.
  - **Submissions.** **Ready | Batches | Follow up | No SSV.** Chosen villages, not only a whole batch, can be shared: a link (7 days, signed-in Submissions users only, can be turned off), the Excel or the SSV ZIP. The letter date has a Shamsi calendar. The PDF of any letter of a sent batch can be added or replaced later; its number and date do not change. In Ready nothing is ticked at first, before everything was.
  - **Contractor.** Submissions shows each drive-tested site as submitted, partly submitted or not submitted, with batch and letter date. A site counts as submitted when all its target villages went to ICT or are in Mojri. No other contractor's site, letter number or file is shown.
  - **API.** New `GET /hc/sites/history`, `GET /hc/sites/{id}/card`, `GET /submissions/mine`, `POST /submissions/share` with `/link`, `/excel` and `/zip`, `DELETE /submissions/share/link/{id}`, `POST /submissions/batches/{number}/letters/{kind}/file`, `POST /drive-test/lists/{key}/export` and `GET /drive-test/lists/history/export.xlsx`. `GET /hc/sites/{id}/history` adds submissions, Mojri and the round of each line; `GET /hc/results` adds `province`. Nothing is removed.
  - **Not changed:** the Fix queue of the teams and `/drive-test/sites`.
  - **Deploy:** frontend and backend images and **one migration** (`d8b1f4c6a2e9`), no environment change.

- **UEP-82: Acceptance app in the new UEP design, with recovery.** User note: "reason and owner are separate; the owner recovers the village, a PM or coordinator approves it, and then it goes back to the contractor"
  - **Screens.** ICT filing and CRA filing are now **ICT results** and **CRA results**. They, Fill by letter, ICT and CRA validation and My basket have the frame of the Insights pages, always light: the list on the left, the form on the right, no page scroll. The numbers above a list filter it. **To do | History** on the results pages. Fill by letter takes **site ID-village ID**, one per line or two Excel columns, suggests while typing and keeps every refused line in view with the reason. Typed work is asked about before it is lost. Addresses have not changed.
  - **Reasons and owners.** Each authority has its own reasons, and every reason brings its owner (Admin › Reasons). The PM and coordinators may choose another owner. "Other" has none, so whoever picks it picks the owner. "Other" and an owner that is not the reason's need a comment. A new owner restarts the days, a new reason alone does not. The seven old categories are switched off; open villages keep theirs until somebody gives them a new reason.
  - **Recovery.** The owner writes what was fixed, with files if there are any. The village stays rejected, leaves the basket and stands first in validation, due on the same clock as a letter. **Approve** gives it back to the contractor for a new letter, **Send back** to its owner with the reason. A PM's or coordinator's own recovery needs no approval, a contractor's does. For a village in another team's basket a contractor can now only comment (UEP-36 also let them file a letter).
  - **Counts.** Recoveries are part of "ICT / CRA to validate" on the page, the badge and Home. A recovered or returned village is "No result yet" until the next filing or comment. Status reads the owner from the village, not from the reason.
  - **API.** New `POST /acceptance/recoveries/review`, `POST /acceptance/villages/resolve` and `GET /acceptance/recoveries/{event_id}/files/{index}`. `GET /acceptance/categories` takes `authority` and answers `reasons`, `owners` and `can_choose_owner`. `cases/update`, `cases/{id}/basket` and `letters/review` take `owner` beside `category`. `GET /acceptance/filings` adds `counts`; the validation list adds `recoveries`. `/admin/rejection-categories` carries `authority` and `owner`, and a new one needs `authority`.
  - **Data import.** The template lists the reasons per authority. "Other" needs a comment and goes to the PM. Download the template again; the old reasons are refused.
  - **For the next pages.** Lists, forms, tabs and messages of a work page are shared parts in `frontend/src/components/work-kit/` (`docs/design-system.md`, "Work pages").
  - **Deploy:** frontend and backend images and **one migration** (`c5e8b2d7f1a3`), no environment change.

- **UEP-81: Explorer in the new UEP design, with the ICT and CRA letters and the history of a site.** User note: "a table to find a site; its journey clean and easy to read; which user did what, from beginning to end"
  - **Screen.** The yellow band with its own top bar and search, always light, no side bar. The background keeps moving, with a Pause button. The list is one table: site, province, villages, technology, DT contractor (not for a contractor) and the stage as six marks and a word, red with the days when it is late. New filters **Stage** and **Late only**. The stages before on air and before the first ICT filing are called **Not on air** and **Not sent to ICT**.
  - **Site page.** Previous and next site, one card with province, target villages, type, technology and contractors, and one Journey card: four steps with the days between them, then ICT and CRA, always as two lines, and the answers by village. Each answer opens its letter. The aging figures and the target village panel with its Excel are gone; village changes are lines of the site history.
  - **Letters.** Everyone who can open a site can open the ICT and CRA letters of its confirmed answers, with the attachments: PDF, picture, email and Excel in place, any file as a download. A letter that also answers villages of other sites says how many, never which. A letter with only a number and a date says it has no scan.
  - **Site history.** Who did what, one block per round, from the referral to today; a village's name opens its own. "Not recorded" where UEP has no user, as for imported work. A contractor does not see the numbers of submission batches.
  - **API.** `GET /explorer/sites` takes `stage` and `late` and adds `stage_late_days`; `GET /explorer/sites/{id}` adds `status.late_days`, `letters` and `letter_id` on each answer; new `GET /explorer/sites/{id}/history` and `GET /explorer/sites/{id}/letters/files/{file_id}` with `/sheet`, `/email`, `/email/attachments/{i}` and `/download`. Nothing is removed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-80: Lifecycle gaps in the new UEP design.** User note: "try to refine current one in UEP"
  - **Screen.** Same frame as Status, Map and Ranking, always light. Three cards with two gaps each, ICT over CRA: **Waiting for approval**, **One approved, one waiting** and **Missing in Mojri**. Each gap has its number, its share and 100 squares, and says how many villages one square is; the squares name their parts under the mouse or the keyboard, "unclear in file" included. A click opens a side panel with who holds the gap by province, coordinator, CRA region or regional manager, and one step further the villages of one holder, each a link to its site. Villages without a province are the last row of the panel, with the reason, in place of the "data note" button. The Mojri card is hidden without its section, and says so before the first import.
  - **Rules.** No count has changed. A gap below 1% reads "<1%". A click on a number opens the panel; it no longer downloads.
  - **Export.** The top bar writes a sheet per grouping and one row per village; the panel the villages of the gap or of the open holder. The village sheets add Site ID and Drive test. Hidden without the Exports permission.
  - **API.** New `GET /gaps/villages` (`gap`, `lens`, `key`, `limit`, `offset`) and `GET /gaps/export.xlsx`. `GET /gaps/overview` has not changed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-79: Ranking in the new UEP design, by quantity, percentage and grade.** User note: "90 of 100 must stand before 200 of 500; show quantity, percentage and grade; one month alone as well as to date"
  - **Screen.** Same frame as Activity, Status and Map, always light. **Contractors | Coordinators | Regional managers** beside the title; lists for the work (Drive test, ICT approval, CRA approval, ICT + CRA), the period (One month, Year to date, All to date) and the month, and a cross that puts them back. One card with three columns, Quantity, Percentage and Grade, and one line per person through them: names by quantity on the left, by grade on the right, with "3 up", "2 down", "same" or "new" against the month before. A person opens a panel with their places, how many more bring the next grade, what they are measured against, and every province. The info button explains the grade. Old links work (`tech`; `month=0` is Year to date; `by` is ignored).
  - **Rules.** The percentage gives the grade: A from 85, B from 70, C from 50, D below. The quantity gives the place inside the grade. One month and Year to date are measured against the approved plan (PIP), the open month by today; All to date against the assigned sites, or the drive-tested villages. A site that is not tested counts only once its drive-test SLA has passed. Coordinators and regional managers carry each contractor's plan by their share of its list. No grade without a plan, with fewer than 10 to compare (5 in one month), or while nothing is planned by today. Work without a date counts only in All to date. The 0-100 score of UEP-70 is gone.
  - **Export.** The top bar writes the three groups and one row per village; the panel the villages of one person. Hidden without the Exports permission.
  - **API.** New `GET /kpi/ranking/grade` and `/kpi/ranking/grade/person`, each also as `.xlsx`; `work`, `span`, `year`, `month`, `group`, `person`. `GET /kpi/ranking/score`, its `drill` and `drill.xlsx` are removed. The points API of UEP-44 has not changed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-78: Activity in the new UEP design (was Daybook).** User note: "Daybook becomes Activity: Day, Week and Month only, four totals, one table, and the activity list always open"
  - **Screen.** Same frame as Acceptance, Status and Map, always light. **Day | Week | Month** beside the title, the date with its arrows on the right, and Back to today. Four totals: DT done, Filed, ICT approved, CRA approved. One sortable table, **Who did what**, by contractor, coordinator or province, with everyone listed also with 0. The activity list is always open beside it; a filing or a decision opens in place with its letter and village IDs. Every number filters the list, never the totals or the table. The gauge, "vs usual", Year, Custom, the CRA region grouping, the import note, "waiting" and "last action", and the details panel are gone. Old Daybook links open the nearest view.
  - **Rules.** A coordinator is now credited with all the work of their provinces, not only what they recorded themselves, so every grouping adds up to the totals. Work without an owner is a last row ("No contractor"). Only work done in UEP counts, no CPM imports, as before.
  - **Export.** Two Excel files, both with one row per village: the top bar writes a sheet per grouping and Activity by village, the list exactly what it is filtered to. Hidden without the Exports permission.
  - **API.** Paths keep their name. `GET /kpi/daybook/summary` answers `period`, `lens`, `lenses`, `totals` and `rows`; `GET /kpi/daybook/feed` adds `total` and `counts`; new `GET /kpi/daybook/feed.xlsx`. `period` is `day`, `week` or `month`; `type` is `dt`, `filed`, `ict` or `cra`. `to`, the `region` filter and lens, `GET /kpi/daybook/drill` and `drill.xlsx` are removed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-77: Map in the new UEP design, with Excel and PDF.** User note: "Map on the same design: easy to find Done and Pending, % and quantity; add PDF and Excel export"
  - **Screen.** Same frame as Acceptance and Status, always light. The title row holds five layers (**On air**, **Drive test**, **ICT**, **CRA**, **Both**) and two switches, **Done | Pending** and **% | Qty**. On the left the map with its colour scale, where a step filters the map; on the right the chosen place step by step against the national share, and below it the list of all provinces (CRA regions on the CRA layer), sortable, for the chosen state only. The arrow opens the details panel of Status. The top bar search also finds the provinces on the map. The left column of controls, the rate ring and the browser print are gone. Replaces the UEP-71 map, its icon panel of PR 247 included.
  - **Rules.** Shares have the same bases as Status: on air of all sites, drive test done of the on-air sites, the three approvals of the drive-tested villages. The drive test layer counts only sites that are on air, so done and pending add up; a drive-tested site that is not on air is counted by Status and not here. A contractor's map now covers the same sites as its Status page (work assigned in the app included), so its numbers can differ from before. Fewer than 10 in the base is hatched and not ranked.
  - **Export.** The top bar's Export has **Excel** and **PDF**. Excel: Provinces, CRA regions and Villages (one row per village, only the chosen place when one is chosen); the Summary sheet is gone. PDF: one A4 landscape page of the view on screen, downloaded with one click.
  - **API.** `GET /gaps/map`: every layer adds `villages: {approved, reached}` beside `sites`. `GET /gaps/map/export.xlsx` takes `province` or `region` (422 for both or an unknown place, 403 outside the account's area). `GET /kpi/status/panel` adds the stages `on_air_pending` and `both_pending` and the filter `onair`.
  - **Deploy:** frontend and backend images, no migration, no environment change. New frontend dependency `jspdf` (MIT), loaded only when a PDF is made, and the Inter and Poppins font files it embeds (OFL-1.1).

- **Home and Sign-in (UEP-73, UEP-72): smaller sizes.** User note: "sign in and landing page is too zoom in; at around 80% it seems better"
  - **Screen.** Text, icons, buttons and rows on Home and on the sign-in pages are about 80% of before, so they match the other pages (names 14px) and fit a laptop at Windows 125% or 150% with no page scroll. Page widths, layout and behaviour are the same. Nothing is zoomed or scaled.
  - **Deploy:** frontend image only, no migration, no environment change.

- **UEP-76: Status in the new UEP design.** User note: "Status on the same design: why not done, who holds it and against national; say sites, not work items; village based exports"
  - **Screen.** Same frame as Acceptance: yellow band with its own top bar, Insights side bar, always light. A switch beside the title: **Why not done**, **Who holds it**, **Against national** (`?tab=`). The scope is two lists, the kind and then the member; until a member is chosen the page stays on the whole country, and a cross goes back to it. Totals: Total villages, On air, Drive test done, and ICT, CRA and Both approved in one card; each opens the details. **Why not done** has one list of reasons per card, largest first (more than ten: nine and Others), where the colour says ongoing, problem or not started; a reason filters the waiting time of its own card. **Who holds it** splits every bar by state, sorts by any title and opens a province into its contractors. **Against national** ranks everybody in columns of at most eleven: green is done, the black line is the country, pale red the gap. A contractor reads its own name, five totals from Assigned to you, its drive tests by province, and **By province** with nothing to compare with. The Biggest line, the Top 3 sentence, the find box, "pts" and "vs national" on the totals are gone.
  - **Rules.** A drive-test site with several open fixes counts once, under the fix opened first; the others are named in the village file. So a card's reasons, its total and its panel now always add up. Against national uses the same shares as the totals (On air and Drive test done of sites, the approvals of the drive-tested villages); Home's area figures and `/kpi/area` did not change. Fewer than 10 in the base is not compared.
  - **Export.** Always one row per village, with Village ID and name. The top bar exports every village in scope, on all three views; the details panel exactly the villages it counts. These replace the summary files of Who holds it and Against national.
  - **API.** New `GET /kpi/status/national?group_by=&scope=`. `GET /kpi/status` adds `groupings` and per reason `label`, `state` and `ages` with `no_date`; `national_pct` is gone. `GET /kpi/status/holders` rows add `states`. `GET /kpi/status/panel` takes exactly one `col`, now also a chain step (`assigned`, `on_air`, `dt_done`, `ict_approved`, `cra_approved`, `both_approved`), a new `age`, and `reason` more than once (any of them). `GET /kpi/status/panel/villages` answers `{total, rows}` to `limit` and `offset`. `GET /kpi/status/holders.xlsx` is removed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-75: Acceptance dashboard in the new UEP design.** User note: "same re-design for the acceptance dashboard; KPI cards must have percentage based on village quantity; every export is village based, one row per village"
  - **Screen.** A yellow band with its own top bar (search, Export, notifications, account), the Insights side bar, and one switch beside the title: **ICT and CRA**, **ICT** or **CRA** (`?tab=`). Always light. Totals: Drive-tested, Accepted and Remaining with its parts (Waiting + Rejected, or In review + Rejected + Not filed); each opens the details. **Month by month** shows drive-tested beside accepted, against the plan, with the missed part in red, or the gap since the project began. The month card reads At start + Tested − Accepted = Now. **Waiting time** by age, and last **Where it is stuck** (six places) or **Why rejected** (six largest and Others); a line there filters Waiting time. A contractor sees its own name, its basket on day 1 and no gap view.
  - **Rules.** Every percentage is a share of the drive-tested villages, also when Sites is chosen, rounded so Accepted + Remaining is 100 and the parts add up to Remaining. A past year's parts are as of today, are named "now", and are compared with every village drive-tested by today. The plan is the Internal PIP for MTN and the Contractor PIP for one contractor; there is none for sites, one province or all years, nor for staff who see only a part of what the plan covers. The open month is judged by its plan by today.
  - **Export.** Always one row per village, with Village ID and name. The top bar exports every drive-tested village of the current filters, a details panel exactly the villages it counts. Before, the panel's file ignored the status and reason that were picked.
  - **API.** New `GET /acceptance/dashboard/villages` (`limit`, `offset`) and `GET /acceptance/dashboard/export`, with the same parameters as `/acceptance/dashboard/drill`: `root`, `stream`, `f`, `year`, `province_id`, `contractor_id` and the new `period=YYYY-MM` (approved in one month). `drill` adds the section and filter `age`. `GET /acceptance/dashboard` adds `totals.dt_done_today` and age counts per rejection category.
  - **For the next pages.** The frame, filters, cards, charts and details panel are shared parts in `frontend/src/components/insights-kit/`. The Drive test page has not changed.
  - **Deploy:** frontend and backend images, no migration, no environment change.

- **UEP-73: Home in the new UEP design.** User note: "make Home on the same design system as the sign-in page, not too big, no extra data"
  - **Screen.** Home has a yellow band with its own top bar (search, pause motion, Export, notifications, account), the greeting and the key numbers: To do, Late, Due soon, On time and With others (No date only when there is one). A number filters the cards; To do, Esc or the chip clears it. "Your work" is a white card per area, each row opens its list as before. The Apps list is on the right, with a red "N late" for the viewer's own late work. Home has no side bar and no page header, and is always light; the stored theme returns on the next page. The page is never scaled with the screen. "Plans" is called "Monthly plan". Done this week, the 7-day change and Contractor PIP are gone from Home.
  - **Rules.** Sites waiting for HC assignment (`hc_assign`) are no longer a Home row and are not in Home's totals for a PM or Coordinator (`HOME_HIDDEN`). They stay on Drive test > Assign health check with its side bar count (`rail_tickets`), on the Action Center board and in the daily email. No endpoint or field changed.
  - **Deploy:** frontend and backend images, no migration, no environment change. New frontend dependency `@fontsource/poppins` (OFL-1.1).

- **UEP-72: Sign-in in the new UEP design, with Change password.** User note: "sign-in on the new design system in MTN yellow; change a password from the sign-in page without signing in first"
  - **Screen.** Sign-in and `/change-password` move to the UEP design system (`docs/design-system.md`): an MTN yellow band over a pale layer, Poppins titles and Inter text, a 512px card, ink buttons and bold links with no underline. Always light, also when the app is dark. The waves are five still arcs and two travelling rings, with a pause button at the top right (WCAG 2.2.2). No shake and no spinner: a yellow line runs under the button while it works, it turns green when signed in, and a yellow circle opens. Under reduced motion the arcs stay, still. Both steps end with "Need access?" and **Change password**, which opens in the same card at `/login?view=change`. Errors on both change-password screens now sit under the field they belong to, and focus moves there. The preview card in Admin › Sign-in page follows the new look.
  - **API.** `POST /auth/change-password` `{username, current_password, new_password}`, public. Returns `{"status": "ok"}` and starts no session. 401 for a wrong password and an unknown username alike, 403 for an account that may not sign in, 429 with `Retry-After` when locked out, 400 or 422 with the sentence to show when the new password is refused.
  - **Rules.** It shares the sign-in lockout in both directions, and the captcha when that is switched on. A change ends every session the account has and clears a forced change. Every outcome that reaches the account checks is audited as a password change, a refusal with the username that was tried; a new password the policy refuses outright (422, too short or too common) is answered before that and not audited, as on `/auth/me/password`. The new password must differ from the current one, now also checked in the browser.
  - **Deploy:** frontend and backend images, no migration, no environment change. New frontend dependency `@fontsource/poppins` (OFL-1.1).

- **UEP-70: Insights fixes (15 items).** User note: "DT filter = DT contractors, Site SC shown as Site SC, acceptance monthly bars, ICT/CRA categories, map measures, Ranking by points, remove Month book, village based acceptance exports"
  - **Site SC.** A CPM DT SC of "Site SC" is kept as the contractor "Site SC" (a drive-test contractor row, hidden from plan lists), so DT done, the filter and exports show it literally. The Drive test contractor filter lists only drive-test contractors (and Site SC).
  - **Acceptance.** CPM letter dates (ICT BG, CRA BO) date an approval from 1 Farvardin of the current Shamsi year (was the last 3 months), so the monthly bars fill; an empty year says where the dates come from. "Where the remaining is" is two lists, ICT not approved and CRA not approved, by category: the CPM ICT/CRA status text first, UEP's reason only where CPM is blank; approved villages are never listed. Status boxes use the same order. Drill panels and exports are village based: one row per village with its site repeated and a village name column.
  - **Screens.** Where the pending is wraps its names; the running total shows the gap per month; Who holds it has a find box, a top-3 line and shares; Against national drops "pts" for above/below with "x of y villages"; the Map has Done %, Pending %, Done qty, Pending qty; Daybook loses the clock bar and the Year period.
  - **Ranking.** `GET /kpi/ranking/score?tech=&year=&month=` (empty month = year to date). Qty approved (villages approved in the period) and a 0-100 score = 40 x plan delivery (approved / plan, at most 1) + 40 x completion ((approved to date + 100 x national rate) / (villages + 100)) + 20 x quality (1 - returned / filed); a part with no plan or no filings is dropped and the rest scaled. Approvals only (ICT, CRA, ICT + CRA), no drive test. Coordinator and RM plan = sum of their contractors' plans by village share; Replay is gone. A row's Qty opens the villages behind it (`GET /kpi/ranking/score/drill`, `.xlsx`). The old step-by-step ranking endpoints stay.
  - **Month book removed.** Page, menu entry, API, daily freeze job and code are gone; `/reports/kpi/month` now lands on Status.
  - **Deploy:** one image tag and **one migration** (`a7d3c1e9f4b2`: drops `month_book_snapshots` and `month_book_snapshot_history`; frozen months are deleted for good), no environment change. Import the CPM file again after deploying (Site SC and the letter dates for the year).

- **UEP-65: Drive test export matches the dashboard.** User note: "export of dt done is not working at all; export is showing 47 sites while in chart it is about 18"
  - **Cause.** The details panel's Export sent the selection to the site list export, which has no year and no time-on-air or year-tested filter, so they were dropped: DT done exported every done site to date whatever year or row was picked, and a past year exported today's sites. A month's DT done (the chart bar and the month card) had no export at all.
  - **Fix.** `GET /drive-test/dashboard/drill/export` (same parameters as `/dashboard/drill`) writes exactly the work items the panel counts, so the file's row count is the panel's Sites figure; the header names the breadcrumb, year, province and contractor. DT done › By year tested is now drillable, and the month card's "− Drive-tested" row opens "DT done › Done in <month>" with its own Export (drill filter `dt_month:YYYY-MM`). "Open site list" opens the matching list (one month = the delivered list) and is hidden when the list cannot show the same selection (past year, year tested, time on air).
  - **Not changed.** The header Export (delivery workbook) still covers the whole scope by province, as before.
  - **Deploy:** one image tag, no migration, no environment change.

- **UEP-64: CPM categories in Status, and dated CPM approvals.** User note: "where the pending is categories should be shown in Status and Drive test not done; where should I put the dates to show the monthly progress, only last 3 months; ICT and CRA categories from ICT status and CRA status, count all except approved"
  - **Rules.** Status > Drive test not done names a CPM Problematic site by the category the Drive test dashboard shows (health-check category, else CPM column AX); "Problematic (from CPM, no category)" stays only for sites with neither. ICT and CRA not approved name a village by CPM's ICT Status / CRA Status cell (BA, BI: Reject, Pending, Remain, WF Letter, Verbally Approval, Partiall...) where UEP has no reason of its own (rejected with no category, not sent to ICT, waiting for feedback); a cell starting "Reject" is Rejected, anything else Waiting, marked "from CPM". A category, filing or sending recorded in UEP still wins. Which villages are pending, and every total, is unchanged; only labels and the Rejected / Waiting split move.
  - **Dates.** The CPM import dates an approval from ICT Letter Date (BG) / CRA Letter Date (BO) when the date is in the last 3 Shamsi months, this one included (`LETTER_DATE_MONTHS`). Real dates, Excel day numbers and Shamsi text (1405-07-21, 1405/06/31) are read; 0, "Depreciated", future and older dates are ignored, so those approvals stay in the opening balance. A date already set (app, Admin > Data import) and app-decided verdicts are never changed.
  - **Deploy:** one image tag and **one migration** (`e1a7c4b9d2f5`: `villages.cpm_ict_status`, `villages.cpm_cra_status`), no environment change. Import the CPM file again after deploying.

- **UEP-63: Untitled UI look for Drive test and Status; SSV "sent" from the Mojri tracker.** User note: "a village is sent to ICT only if the Mojri tracker says so; Drive test and Status in the Untitled UI style"
  - **Rules.** The UEP-62 cut-over is gone: a CPM import never counts a village as sent. Each Mojri import re-computes the flag (audited with the import): a DT-done village the tracker lists on the ICT side, with no submission item, is counted as sent with the Mojri run id (no submission item, no sent date, so acceptance aging is unchanged); every other flag is cleared. A counted village is never Ready. A village in the tracker that is not DT done is never sent; it is listed as a mismatch. The Mojri commit no longer creates "sent outside UEP" items. Send to ICT after all and Erase CPM data work as before; rules 2 to 8 of UEP-62 stay. The tracker needed no new import: its per-village ICT status is the fact.
  - **Screen.** Submissions › DT done in CPM, no SSV in UEP adds "In the Mojri tracker but not DT done" (mismatch). The Mojri preview says how many villages will be counted as sent and how many are mismatches. Drive test dashboard and Insights › Status take the Untitled UI look (Inter 400/500/600, sizes 12 to 24, Untitled greys, brand purple for On air, teal DT done and PIP, orange ongoing, red problematic, 12px cards, 40px controls, pill badges, purple focus ring, blurred scrim, Untitled download icon) through one `.uui` class on the shell main of those two pages; other pages do not change. Counting, toggles and layout are unchanged.
  - **Map (four tabs).** Drive test, ICT, CRA and ICT + CRA (`?tab=dt|ict|cra|both`; default ICT). Drive test = drive-tested over on-air work items by province; ICT and ICT + CRA = approved over drive-tested villages by province; CRA by CRA region. **CRA's base changed**: it was ICT-approved villages, now drive-tested villages, so ICT + CRA is a real subset of both (not yet confirmed by Vahid). The panel's journey adds "Approved by both"; each step shows sites and villages, ICT and CRA keep their rates, and the picked shape shows its rank and points against national on every tab.
  - **Status tiles.** On air is a share of assigned and DT done a share of on air, both in work items (their second figure says "work items"); ICT, CRA and the new **Approved by both** tile are shares of DT-done villages. "vs national" uses the same basis. Rollout today keeps its own pass rates.
  - **Lifecycle gaps.** Insights look: plain card titles (Waiting for approval, One signed one waiting, Missing in Mojri), tile titles and "of drive-tested" share lines, neutral chips, pending colour only. The side bar groups by Province, Coordinator, CRA or Regional manager for **every role** (a non-PM's own villages regrouped; `GET /gaps/overview?lens=` no longer answers 403 to another lens). Contractor stays out of the picker.
  - **API.** `GET /gaps/map` adds `dt`, `both`, `detail.both` and national rates for all four; `GET /status` chain adds `tile_pct`; `GET /submissions/cpm-only` adds `mismatch` rows; the Mojri preview and commit `submissions` add `mismatch` (commit also `counted`, `uncounted`).
  - **Deploy:** one image tag and **one migration** (`d4b8e2f6a1c3`: clears every flag the cut-over set and points `villages.counted_as_sent_import_id` at `mojri_import_runs`), no environment change. Import the Mojri tracker once after deploying to set the flags. New frontend dependency `@fontsource/inter` (OFL-1.1).

- **UEP-62: Automatic SSV submission to ICT.** User note: "contractors upload SSV per village; UEP finds villages not sent to ICT, makes the Excel and the log files ZIP by Persian province, Site ID and village, and shares one link; the coordinator issues the letter in the MTN automation system"
  - **Screen.** Submissions › Ready lists only villages approved in UEP, each with an SSV tag; a village without one cannot be ticked. A **DT done in CPM, no SSV** switch shows villages DT done through CPM alone, and (tick box) the villages counted as sent, each with **Send to ICT after all**. A batch page has **Package for ICT**: Make 7-day link, a download per part, Copy link, Revoke, and the Persian letter text with Copy. The owner is notified when a draft batch is created and again after 3 days with no letter number.
  - **API.** `GET /submissions/cpm-only`; `POST /submissions/counted/clear` `{village_ids}`; `POST` and `DELETE /submissions/batches/{n}/link`; `GET /submissions/packages/{token}?part=` (streamed ZIP). `GET /submissions/batches/{n}` adds `letter_text`, `link`, `parts`; Ready villages add `ssv`.
  - **Rules.** The first CPM import marks every DT-done village counted as sent (import id; no submission item, no sent date, so acceptance aging is unchanged); later imports never count. Ready = DT approved in UEP, not sent, not counted (an approved village stays Ready even if counted); Ready reasons and Mojri follow-up ignore counted villages. A batch needs each village's SSV to be a ZIP with an `ict` folder (case-insensitive), else 422 "SSV has no ICT folder". Package: `MTN_Irancell_Drive_Test_{n}.xlsx` (Comment = the village's folder), `README.txt`, `<Province>/<Site ID>/ICT/<Village code>/` with only the `ict` folder's files (no `cra`); built on the fly, stored not recompressed, UTF-8 names, ZIP64, split by province above about 2 GB. Province folders use `provinces.name` with ي/ك as ی/ک, half-space kept, `\ / : * ? " < > |` removed. The link is for signed-in PM and owner only, lasts 7 days, one per batch (a new one revokes the old); every download is in the audit log. No call to the MTN system; the signature stays human.
  - **Deploy:** one image tag and **one migration** (`c2f7a9e4d1b6`: `villages.counted_as_sent_import_id`, `submission_package_links`), no environment change. No backfill: the cut-over applies at the first CPM import after Erase all CPM data.

- **UEP-57: Explorer assignment dates, aging and letters.** User note: "Explorer shows assignment only for sites assigned inside UEP; add aging for each step; where do I see the ICT and CRA letter number and date?"
  - **Rules.** CPM column AY (assignment date) now becomes a real assignment for a site CPM reports Drive test Done, for its DT contractor (AV), on every import. It fills a missing date only: a site that already has an assignment (app or Admin > Data import) is never changed. So Explorer, Drive test and the dashboard read one date.
  - **Screen.** The Journey's ICT lane shows days from Drive test to Sent to ICT; each lane shows days from Drive test to all approved (or so far). In Acceptance by village, each side shows the letter number and date of its latest round under the status.
  - **API.** Each village side in `GET /explorer/sites/{id}` has `letter: {number, date} | null`.
  - **Deploy:** one image tag, no migration. Re-import the CPM file to fill existing sites.

- **UEP-56: Status refinement.** User note: "refine Status, remove the oldest numbers, drive test area counted per work item, sorted big to small"
  - **Screen.** **Why not done** boxes group reasons by status (In progress, Problematic, Not started; Waiting, Rejected) with group counts, a "Biggest" line and a share of the stage; everything is sorted big to small. **Who holds it** has no Total or Oldest column; headings sort, default Drive test. **Against national** lists highest first. Oldest is gone everywhere, including the panel.
  - **API.** `oldest_days` is removed from the status and holders payloads; the holders `total` is removed.
  - **Rules.** Drive test counts work items (distinct sites); ICT and CRA stay villages. Drive test age bands use the oldest village of each work item. The Excel exports follow: no Oldest, no Total, Drive test header says work items. The drill panel rows stay in villages; its headline shows work items for a Drive test filter.
  - **Deploy:** one image tag, no migration, no environment change.

- **UEP-55: Rollout today, the Viewer landing page.** User note: "the PSO GM and CPO land on one screen that says where the rollout stands and who leads or lags"
  - **Screen.** Viewer signs in to **Rollout today** (`/rollout`) instead of Insights › Status. One screen, no page header: an Overview strip (On air, Drive Test, ICT approved, CRA approved this month, each with a six-month bar chart and a percent against the same days of last month), the funnel from Assigned to Fully accepted (ICT and CRA as two parallel branches, a Bottleneck chip, villages as the main number, sites under the first three steps, a pass rate under each; a step opens its Insights page and hover shows count, share of all, share of the previous step and this month), and the best and worst three provinces for Fully accepted by number and by share of their own villages (a province opens Insights › Map with it picked). Light and dark. **Send me this every Monday** switches a personal email on and off. The Viewer rail is Rollout today and Insights; Viewer no longer has the Drive test and Acceptance apps (Explorer, Monthly plan and Data stay).
  - **API.** `GET /kpi/rollout` (PM and Viewer, whole country); `PUT /kpi/rollout/subscription` `{subscribed}` (the caller's own).
  - **Rules.** Counts are Status's (`status.stage_counts`), "this month" is Month's same-days comparison, so the page cannot disagree with Insights. A percent is hidden when last month is not recorded or is 0. Approvals before Mehr 1405 read "not recorded". The Bottleneck is the step with the lowest pass rate (the later step on a tie). The weekly email carries the same numbers, goes out Mondays from 08:00 Asia/Tehran through the hourly backend job that also freezes the Month book, at most once a week per person, from `MAIL_FROM` through the existing SMTP settings (nothing is sent while `SMTP_HOST` is empty). Viewer's grants on `submissions` and `acceptance_cases` are removed.
  - **Deploy:** one image tag and **one migration** (`b8d3f1a6c7e2`: `rollout_subscriptions`; removes Viewer's two grants and bumps the access version). No new CronJob and no environment change.

- **UEP-53: Erase all data button (Admin, testing phase).** User note: "add a button in admin page so that we can use a button instead of doing with scripts"
  - **Screen.** Admin → CPM Import → Danger zone has a second button, **Erase all data**, next to Erase all CPM data. It asks you to type `ERASE ALL DATA`.
  - **API.** `POST /admin/wipe-all-data` with `{confirm}`; same permission as the CPM erase, same result shape.
  - **Rules.** Erases everything Erase all CPM data does, plus uploaded files, notifications, monthly snapshots, daily action snapshots, digest log, error events, system health history and the audit log; one new audit entry records the erase. Kept: users, roles and access grants, contractors, provinces, categories, reasons, plans, SLA and ranking rules, sign-in and submission settings, backup confirmations, login attempts. No undo.
  - **Deploy:** one image tag, no migration, no environment change.

- **UEP-52: Explorer, Journey and Drive test restyle; SSV report per village.** User note: "Explorer and the Drive test app on the new design system with dark mode; Journey too much space and acceptance too complicated; not-on-air journey shows nothing; the contractor must upload an SSV report per village when sending drive test feedback"
  - **Screen.** Explorer and every Drive test page follow the app theme (light and dark) through the same token remap Home uses. The site page keeps its title bar and passport bar. **Journey** is equal-spaced: On air, Health check, Assigned, Drive test with the days between as pills, then Acceptance split into ICT and CRA lanes (each with its own progress; Sent to ICT sits on the ICT lane), and one sentence on top saying where the site is. A site that is not on air shows Referral, the CPM stage and On air (waiting), with an "After on air" strip. **Remediation** is renamed **Problematic basket** everywhere. The contractor's send panel (My drive tests and Take action) has one SSV row per village with a drop zone that routes files by village code; Send stays locked until the date and every SSV are in. The reviewer's Tests list downloads every village's report as one ZIP.
  - **API.** `POST /work-items/{id}/drive-test/upload` takes `village_ids` beside `files` (file i belongs to village i). New `GET /drive-tests/{id}/ssv` (list) and `GET /drive-tests/{id}/ssv.zip`. The explorer `general` adds `referral_date`, `cpm_stage`, `power_status`; the contractor queue and the Take action `workflow` add `ssv_kept`.
  - **Rules.** One SSV per village (PDF, XLSX or ZIP, 20 MB), required on every send; a file for another site's village, a repeated village or a wrong type is refused (422) and the message names missing villages. After a send-back only the changed villages need a new file, the rest carry over from the earlier round. The Insights Drive test dashboard is untouched.
  - **Deploy:** one image tag and **one migration** (`a7e4d2c9b815`: `drive_test_evidence.village_id`, nullable, with index; older evidence keeps null), no environment change.

- **UEP-51: Insights refinement.** Visual and removals only. User note: "refine the Insights side bar, Drive test, Acceptance, Status, Map and Ranking to one design system"
  - **Screen.** The Insights side bar shows a Carbon icon on every page (collapsed too, instead of the first letter) and groups its pages under the Insights heading with a guide line. **Drive test** has no Overview / Breakdowns / Contractors switcher; its details panel drops By status and By contractor on On air, and By stage on Ongoing. **Acceptance** drops DT done from the month chart, running total, legend and tooltip, and the Month in focus compares Approved with the Internal and Contractor PIP. **Status** chain cards are the same stat tile as Drive test and Acceptance (dot, share, bar); a card opens the "who holds it" panel for the stage holding its villages. **Map** has no zoom, entrance fade, hover dimming or panel cross-fade: a pick lifts the shape and fades the rest to 40% (360ms), labels keep one size (name 12, figure 14) and show only where they fit, and the panel adds the big rate with "+n pts vs national". **Ranking** is approvals only: no Points mode, flip digits, pulsing dot or scrolling ticker; rows slide in 240ms and Latest moves is one static line. Radii follow 2/4/8/16, charts use flat fills.
  - **API:** none added. The drill sections change in `dt_dashboard.py` (On air: province only; Ongoing: no stage). The ranking rules endpoint stays but nothing in the app calls it.
  - **Deploy:** one image tag, no migration, no environment change.

- **UEP-50: Insights restyle.** Visual only.
  - **Screen.** Drive test, Acceptance, Status, Map, Daybook, Ranking, Month book, Lifecycle gaps and Admin › User activity move to the UEP-49 look: IBM Plex Sans 400/600 at 12/14/16/20/32, one stat tile everywhere (`components/StatTile.jsx`), 16px cards, 36px rows, and one data colour (grey on air, one teal for done, approved and the map, the UEP-49 red-to-grey scale for pending). The map gets a muted petrol ramp, a 6-step legend under it (hover isolates, click locks), click-to-zoom with "Whole country" and Esc, and hover and selection outlines. One motion set (load rise, count up, bars grow, card lift, panel cross-fade), all off under reduced motion. Every page follows light and dark, Lifecycle gaps included. `@fontsource/plus-jakarta-sans` is removed.
  - **API:** none. **Deploy:** frontend only, one image tag.

- **UEP-49: Home and side bar restyle.** Visual only.
  - **Screen.** Home and the side bar move to the approved MTN look: IBM Plex Sans at 400/600 and five sizes, neutral greys with MTN yellow (To do tile, current rail item) and red (late) as the only accents, app colours only on icon tiles, and a soft charcoal dark theme that now covers Home too. The greeting and date move into the 52px header with search and Export. Work cards get a status bar per card and count-box rows; the Apps panel is 248px with 44px tiles. The side bar is 200px, starts collapsed on Home and lists only Home there; inside an app it lists Home, the app and its pages as plain rows, with a Light | Dark switch at the bottom. Page titles app-wide are 20px Plex 600.
  - **API:** none. **Deploy:** frontend only, one image tag.

- **UEP-48: Insights rebuild.** User note: "rethink Role & Performance tabs and all of Insights ... rebuild from scratch"
  - **Screen.** Insights is one flat menu of eight pages: Drive test, Acceptance, Status, Map, Daybook, Ranking, Month book and Lifecycle gaps; Roles performance and its inner tabs are gone. **Status** has Why not done (three boxes; a reason opens a panel of who holds it and for how long), Who holds it (remaining work by province, CRA region, contractor, coordinator or RM; a province opens into its contractors) and Against national (the old Area ranking). **Map** keeps its rules and gets a six-step teal ramp, labels on every shape, a band legend with counts, a ranked list and a detail panel with ‹ › stepping. **Month book** shows every month from 1404 on a strip, frozen at month end, with compare (shift-click), a PM note, Excel and a one-page PDF. **Admin › User activity** (PM and general manager) shows sign-ins, actions per person per day and quiet users. Acceptance baskets is removed. Exports moved to Data as **Province owners**. Every old `/reports/kpi/...` link redirects.
  - **API (additive).** `GET /kpi/status/holders(.xlsx)`, `/kpi/status/panel`, `/kpi/status/panel/villages(.xlsx)`; `/month-book/months`, `/month-book/{month}`, `/{month}.pdf`, `PUT /{month}/note`, `POST /{month}/reopen`; `/admin/activity/summary` and `/feed`. `/insights/acceptance-baskets*` answer 410.
  - **Rules.** No definition changes: every count is the one Status, Month, Area and UEP-46 already define. A month freezes at 23:59 Tehran time on its last day and is never recalculated; only the PM note changes, and a PM reopen (with a reason) keeps the old copy. Age bands are under 1 month, 1 to 3, 3 to 6 and over 6 months. User activity reads `audit_logs` (sign-ins are `LOGIN_SUCCESS`). Viewer now lands on Status. Overview (Pulse) is paused and not built.
  - **Deploy:** one image tag and **one migration** (`f5c2a9d7e3b1`: `month_book_snapshots`, `month_book_snapshot_history`, an `audit_logs(action, created_at)` index), no environment change. Run `python -m app.scripts.backfill_month_book` once after the migration to rebuild the months already closed.

- **UEP-47: Compact page header (Design C).** User note: "i don't want to loose too much space in top bar! can u merge the search"
  - **Screen.** The two stacked bars (about 157px) are now one 52px page header on every signed-in desktop page: breadcrumb line and title, tabs inline, the global search (Ctrl K, ⌘K or `/`; 280px, 420px on focus), one filter button with a pill popover, and the page's actions with Export last. The logo, app launcher, notifications, theme switch and account menu moved to the left rail, which is always shown and becomes a 56px icon rail below 1380px or when collapsed. Drive Test and Acceptance use the filter button ("1405 · Villages · All provinces · All contractors"). A page that still has its own title bar gets a plain header from the shell for now. Phones keep their slim header and bottom bar.
  - **API:** none.
  - **Rules.** The header's slot order is fixed for every page: Title, Tabs, Search, Filters, Actions (docs/design/navigation.md). The theme is app-wide now: one switch in the rail, stored per browser (it keeps an earlier Drive Test pick), following the system until chosen, applied as `body.light` / `body.dark`.
  - **Deploy:** frontend only. One image tag, no migration, no environment change.

- **UEP-46: Acceptance dashboard redesign.** User note: "UEP-46: the Acceptance dashboard is one screen like Drive test: Fully accepted, ICT and CRA tabs, five tiles (DT done, Approved, Remaining, Waiting, Rejected) in villages and sites, month by month with both PIPs and the remaining change, the month in focus, where the remaining is and how long it has waited, and a click-through details panel."
  - **Screen.** `/reports/acceptance` is rebuilt to the approved mockup on the Drive Test dashboard's components and tokens: sliding stream tabs, year picker (1397 to now, or All years), province and contractor filters with chips, Villages/Sites (villages by default), Export, light and dark themes. `?tab=`, `?year=` and `?month=` stay in the address. The panel's "Open village list" reads the existing `/acceptance/sites` list and exports it.
  - **API (additive).** `GET /acceptance/dashboard?year=&province_id=&contractor_id=` (totals per stream, monthly or yearly DT done and approved with running totals, remaining rows and age bands per stream) and `GET /acceptance/dashboard/drill?root=dtdone|approved|remaining|waiting|rejected&stream=village|ict|cra&f=key:value…`. Plans still come from `/acceptance/progress`. Every count comes in villages and sites.
  - **Rules.** No definition changes: approved, waiting and rejected are the existing bucket and verdict rules, and they add up to DT done in each tab. Agreed 9 Dec: Waiting splits into Not filed yet and In review (ICT/CRA); a rejection's reason is its case category, else "Uncategorized"; a site follows its worst village, so site figures add up too; waiting age runs from the DT date (not filed), the case date (in review) or the last rejection; one province hides the PIP. A past year rebuilds DT done and approved from their dates; waiting and rejected are today's and marked "today only".
  - **Deploy:** one image tag. No migration, no environment change.

- **UEP-45: Drive Test dashboard redesign.** User note: "UEP-45: the Drive test dashboard is one screen: five tiles (On air, DT done, Pending, Ongoing, Problematic) in sites and villages, month by month with the PIP and the pending change, the month in focus, where the pending is and how long it has waited, and a click-through details panel."
  - **Screen.** The Overview tab of `/reports/drive-test` is rebuilt to the approved mockup: year picker (1397 to now, or All years), province and contractor filters with chips, Sites/Villages, light and dark themes (stored per browser). The Breakdowns and Contractors & provinces tabs are unchanged and linked from the title row.
  - **API (additive).** `GET /drive-test/dashboard?year=&province_id=&contractor_id=` (totals, monthly or yearly series with cumulative values and the approved DT PIP, pending by state and problem category, age bands per state) and `GET /drive-test/dashboard/drill?root=onair|dtdone|pending&f=key:value…` for the details panel. Every count comes in sites and هدف villages.
  - **Rules.** No definition changes: On air, DT done, Ongoing, Problematic, Not started, problem category and contractor use the existing `drive_test_analytics` predicates; pending = not started + ongoing + problematic. A past year rebuilds On air, DT done and Pending from the launch and DT dates; the status split is always today's and marked "today only" (CPM keeps no date for DT status). Waiting is measured from launch (not started), the live assignment (ongoing) or the start of the current problem spell (problematic). The PIP is per contractor, so it is not shown for a single province. A contractor sees only their own sites.
  - **Deploy:** one image tag. No migration, no environment change.

- **UEP-44: Roles Performance gets Ranking, a live league of contractors, coordinators and regional managers by points or by ICT/CRA approvals.**
  - **Screen.** A new tab between Status and Month for everyone with Roles Performance: three columns (each group against its own kind) with flip tiles, sliding rows, a "Latest moves" ticker, playback by week or Shamsi month, a date chip (Total or custom) and a drill panel with Excel. Points mode has a "Points per item" panel; Approvals has Technology (ICT, CRA, Both) and Approved or Remaining.
  - **API (additive).** `GET /kpi/ranking`, `PUT /kpi/ranking/rules` (PM and Admin), `GET /kpi/ranking/drill` and `/drill.xlsx`.
  - **Rule change.** Everyone now sees every peer group, with names, on the Ranking tab; other tabs keep their visibility. Basket teams get no access.
  - **Deploy:** one image tag and **one migration** (`ranking_point_rules`), no environment change.

- **Fix: the frontend container always showed "unhealthy".** Its health check used `wget`, which the nginx image does not have; it now uses `curl`. The app was never affected, only the Docker status.
  - **Deploy:** no image change; `docker compose up -d` recreates the frontend container to pick up the new check. No migration, no environment change.

- **Roles Performance gets Daybook (UEP-43b).** User note: "UEP-43b: Roles Performance gets Daybook (who did what by day, week, month, year or custom range, with a live activity list)."
  - **API (additive).** New: `GET /kpi/daybook/summary`, `/feed`, `/feed/new`, `/drill`, and the Excel files `/drill.xlsx` and `/export.xlsx` (the file's rows are exactly the rows of the number clicked). A contractor asking for the contractor lens or another company gets 403.
  - **Screen.** A new first tab on Roles Performance for everyone: a time gauge, four tiles with "vs usual", "Who is moving" by contractor, coordinator, province or CRA region, and an Activity list that is live on Day. Every number opens its sites or villages in the side panel, with an Excel file. The whole view is in the URL (`/reports/kpi/daybook?period=&lens=&province=`). The landing tab for each role is unchanged.
  - **Rules.** Events are derived from existing records, nothing new is stored. DT done is a drive test confirmed in UEP, approvals count on the day they were recorded, imports never count, and Daybook covers target villages like Month. The bell's notification rules are unchanged (shared queries, golden test).
  - **Deploy:** one image tag, **one migration** (three indexes: `drive_tests.coordinator_reviewed_at`, `acceptance_submissions.submitted_at`, `acceptance_case_events.created_at`), no environment change.

- **Roles Performance gets Status (UEP-43a).** User note: "UEP-43a: Roles Performance gets Status (where drive test, ICT and CRA stand, and why the rest isn't done, by reason or owner)."
  - **API (additive).** New: `GET /kpi/status?scope=` (`{as_of, scope, own, chain, columns}`), `GET /kpi/status/drill?column=&reason=&owner=&scope=&unit=`, and the Excel files `GET /kpi/status.xlsx` and `GET /kpi/status/drill.xlsx` (the file's rows are exactly the rows of the number clicked). `GET /kpi/lenses` adds `contractors` for a coordinator or regional manager, so they can look at one contractor in their own scope. A contractor asking for another company's scope gets 403.
  - **Screen.** A new first tab on Roles Performance for everyone: a six-card progress chain (five for a contractor) and three columns, Drive test not done, ICT not approved and CRA not approved, each By reason or By owner. The two rows with the most villages and the longest wait carry Push. Every number opens its villages in the side panel, with an Excel file. The tab is in the path (`/reports/kpi/status`); scope and mode are in the query (`?scope=&mode=`). The landing tab for each role is unchanged.
  - **Rules.** "Total assigned" is Area's "Total villages". A site counts as approved only when all of its villages are. A village that sits in two rows (open fixes in two categories) is counted once in a group, an owner and a total. A contractor never sees health check, problematic sites or on-air totals: their drive test column lists their assigned sites by province, then what they have handed in.
  - **Deploy:** one image tag. No migration, no environment change.

- **Fix: backend crashed on start when upgrading a database with approved in-app drive tests (UEP-34 migration) (UEP-42).**
  - The UEP-34 repair now runs after all migrations, once per database, and logs its counts. A failure stops the start, as a failed migration does.
  - A migration may no longer import application code; a test enforces it.
  - Build images failed when the short commit SHA was all digits (`6249509`): the image tag is now quoted.
  - **Deploy:** one image tag. No new migration, no environment change.

- **History, notifications and the PIP card (UEP-41).** User note: "UEP-41: ICT and CRA filing have a History tab; the filling panel shows one status and a full village history on demand; a notification center for contractors, teams, coordinators and the PM with read/unread; the Acceptance PIP card shows plan, actual and gap for internal and contractor plans."
  - **API.** New: `GET /acceptance/filings` (a month of filing rounds, 50 a page, cursor) and `GET /acceptance/filings/{id}`; `GET /me/notifications/feed?unread=`, `POST /me/notifications/read`, `POST /me/notifications/read-all`. Removed: `GET /acceptance/updates` (its only reader was the old bell). A village's history (`/acceptance/cases/{id}/history`) adds `filed` and `returned` steps. `/acceptance/progress` stream months add `internal_actual`, `contractor_actual`, `internal_gap`, `contractor_gap`, `internal_expected_today`, `contractor_expected_today`, and `contractors_with_plan`/`contractors_total` (staff) or `plans_waiting`, `plan_submitted`, `contractor_plan_approved_on` (contractor).
  - **Figures that change.** For a coordinator, the PIP card's Contractor PIP is the plans of the contractors working in their regions (it was every contractor's), measured against those contractors' approvals; the Internal PIP is measured against programme-wide approvals. The chart's Contractor PIP line follows.
  - **Read state** moves from the browser to the server, so unread counts start fresh after the deploy.
  - **Deploy:** one image tag, **one migration** (`notification_reads`, `users.notifications_read_all_at`, index `ix_acc_sub_authority_submitted`), no environment change.

- **Bug round 2 (UEP-40).** User note: "UEP-40: Tests page has no tabs and uses Confirm; dropdowns open upwards near the bottom; contractors say what they changed when resending a sent-back drive test; filing buttons say Submit; returned villages show in the contractor's own work; Roles performance pipeline matches the Drive test dashboard and shows pending; Admin manages rejection categories and reasons."
  - **API.** Resending a sent-back drive test (`POST /work-items/{id}/drive-test` and `/drive-test/upload`) needs `comment`: 422 without one. `/drive-test/tests` rows add `contractor_comment` (round 2 and later). Explorer's workflow adds `dt_sent_back`. `/kpi/area` adds `full_pending`, `ict_pending`, `cra_pending` to the totals and `pending` to each row. New: `GET /reasons/dt-send-back`, `GET /reasons/validation-return`, `GET|POST|PATCH /admin/rejection-categories`, `GET|POST|PATCH /admin/reasons/{kind}`. Home gains the contractor queue `case_returned`.
  - **Figures that change.** A contractor's Roles performance pipeline counts the sites of their in-app assignments (the Drive test dashboard's work items), not CPM's subcontractor column; "Waiting for ICT/CRA" no longer counts returned villages, which move to "Returned". Rail badges are unchanged.
  - **Rules.** A validation return or a DT send-back whose reason needs a note (Other) is refused without one.
  - **Deploy:** one image tag, **one migration** (`drive_tests.contractor_comment`, `workflow_reasons` + seed, feature `reasons`), no environment change.

- **Validation and the contractor Monthly plan (UEP-39).** User note: "UEP-39: ICT and CRA validation show full village names, labelled Confirm and Return buttons and a letter panel you can hide; the contractor Monthly plan is one screen with a month stepper, four plan cards and where you stand for DT, Acceptance, ICT and CRA."
  - **API (additive).** `GET /pip/my` returns `current_month` and `history` for the stream asked: drive tests as before, villages for Acceptance, ICT and CRA. It adds `contractor_name`.
  - **Fix.** A toast no longer makes a page that is showing it reload; on the Monthly plan this erased the numbers just typed.
  - **Deploy:** one image tag. No migration, no environment change.

- **Contractor dashboards and UI clean-ups (UEP-38).** User note: "UEP-38: contractors see their own Drive test dashboard (Total assigned, DT done, Pending DT, assigned-basis chart, province and duration breakdowns) and Acceptance dashboard (In acceptance); Roles performance shows real counts and Pending for every province and region; Map switch is ICT | CRA; simpler Health checks drawer for contractors; cleaner Lifecycle gaps drawer; the Insights menu is never cut off."
  - **API (contractor only, additive).** `/drive-test/overview` adds `total_assigned`, `total_dt_done`, `total_pending`, `by_province`, `by_duration`, `no_assignment_date`, `no_dt_date`; `/drive-test/flow` places sites by assignment month and returns `basis: "assigned"`; `/drive-test/sites` accepts buckets `assigned_all`, `assigned_done`, `assigned_pending`; `/acceptance/overview` adds `kpis.in_acceptance` and `/acceptance/sites` the metric `in_acceptance`. Staff responses are unchanged.
  - **Figures that change for contractors.** Acceptance dashboard figures, drill lists and the progress chart now count the villages that have an acceptance case (drive test approved and on air, the basket contractor), as Filing does. In a queue whose SLA is shorter than a week, "due soon" is one day or less left, on Home's bar, rail, rows, trend and export.
  - **Export.** The area export has a Pending column beside each measure.
  - **Deploy:** one image tag. No migration, no environment change.

- **Safety and data fixes (UEP-37).** User note: "UEP-37: pages no longer crash after a new version goes live; Filing and Validation badges never count a village twice (Filing shows grey for PM and coordinators); return reasons are Letter missing, Attachment missing, Wrong attachment, Other; contractors' Insights show only their own sites."
  - **API.** For a contractor only: `/drive-test/trend` returns no `months` and a live `latest_flows` (adds `new_assignments`, `moved_away`); `/drive-test/overview` has no deltas and only their provinces; `/drive-test/plan-delivery` contractor counts are null; `/kpi/area` `national` rates are null; the deprecated `/kpi/summary`, `/kpi/export.xlsx` and `/kpi/export.pdf` are a 403. Everyone else's responses are unchanged.
  - **Home.** Pending ICT/CRA and a contractor's waiting rows drop villages that are in validation.
  - **Deploy:** one image tag. The nginx config changes ship inside the frontend image. No migration, no environment change.

- **Updates on my villages (UEP-37).** A contractor, or a team that owns a basket, hears what others did on their villages without opening each one.
  - **Feed.** `GET /acceptance/updates`: the last 30 days of comments, approvals, rejections, fixes and basket moves written by somebody else on the cases the caller may see (a contractor: every open case on their sites, in any basket; a team: its own basket). A return reads "Returned: reason". Staff get an empty feed. Nothing is stored and there is no migration.
  - **Bell.** A bell in the header shows the unread count (newer than the last time this browser opened it, kept per user) and a list that links to the village in ICT/CRA filing. A role with no updates sees no bell.
  - **Follow-up.** A contractor's comment on a village held by another team (UEP-36) reaches that team's feed; the village list shows the holder under the status pill, and "no update" in red when its last comment is stale.
  - **Deploy:** one image tag. No migration, no environment change. In-app only, no email.

- **The contractor acts on every village of theirs; returned villages say so (UEP-36).** A contractor is accountable for all their villages, also those held by another team's basket, and must see why a village came back.
  - **Acts everywhere.** A contractor can comment and file a result (a claim for validation) on villages held by another team; `POST /acceptance/cases/update` now loads all open cases on their own sites. Those villages are still not in To do, Home or the rail. Another contractor's village stays out of reach (404). Rows carry `with_others` (`read_only` is now always false); the panel says the letter goes to validation and moves the village only when confirmed.
  - **Returned.** Rows carry `returned` (who, role, when, reason, the filed per-technology results, category, letter number and date, comment). The panel shows "Returned by the PM/coordinator on ..." with the reason and starts from those values; leaving without edits does not ask "Leave this village?".
  - **ICT/CRA validation.** The viewer is the wider side (list 0.62fr, viewer 1fr); the letter header is a thin section row and reads "1 village".
  - **Deploy:** one image tag. No migration, no environment change.

- **ICT / CRA filing refined (UEP-35).** User note: "UEP-35: the letter starts empty with a Gregorian date picker; Scan (PDF or pictures) and Attachments (Excel, CSV, ZIP) are optional drop boxes with preview and remove; a letter may answer only some technologies after a confirmation; Save says what is missing next to each field; moving away from unsaved work asks first."
  - **Letter.** Letter number starts empty (grey hint "Number on the letter", never a sample number); letters, digits, spaces, `/ - .`, at least one digit, 30 characters max. Letter date uses the shared Gregorian field (`28 Nov 2026`, `2026-11-28`, `28/11/2026`, or a Saturday-first calendar; no future days). The server accepts ISO Gregorian `letter_date` beside Shamsi; validation pages still show letter dates in Shamsi.
  - **Files.** Scan: PDF, JPG, PNG, WEBP, HEIC/HEIF, TIFF. Attachments: XLS, XLSX, CSV, ZIP. Several files per box, both optional, up to 10 per letter, 20 MB each; type, size and count are checked in the browser before upload and again on the server (magic bytes; CSV parsed as text). PDF and JPG/PNG/WEBP preview in a new tab; HEIC and TIFF download (browsers cannot show them). No RAR.
  - **Partial letters.** `POST /acceptance/cases/update` `items` may name only some open technologies; those are decided, the rest stay waiting, and the comment and letter still go in the history. The panel asks "Save a partial result?" first. Any rejected technology still rejects the village with one category.
  - **Panel.** Save is never silently disabled: it lists what is missing beside each field ("Fix 3 things to save"); the per-technology rows show state only when it matters (Approved, Rejected before); leaving a village or the page with unsaved work asks first. The list's technologies are quiet dots (read-only, nothing looks clickable); an empty chip group's caption is hidden; tablets (768–1279px) drop the site and contractor columns and narrow the panel to 380px.
  - **Tokens.** `--uep-placeholder` (#6B7280), `--uep-field-border` (#8792A2, 3.15:1), `--uep-kbd-on-accent`. `DriveTestDateField` takes `label`, `placeholder`, `required`.
  - **Deploy:** one image tag. No migration, no environment change, no new secrets.
- **Acceptance starts when the drive test is approved (UEP-34).** User note: "UEP-34: approved drive tests start acceptance in the drive-test contractor's basket; contractors send the drive test with the date only (type or pick, Gregorian), no report file needed."
  - **Acceptance.** Approving a drive test (PM or coordinator) creates every eligible village's ICT and CRA case in the same transaction and records the contractor of the assignment it was submitted under as the site's drive-test contractor. For these sites that contractor's basket comes before the CPM site contractor; every other site keeps site contractor, then CPM drive-test contractor. Eligible still means on air: a site that is not gets its cases once CPM shows it on air.
  - **Filing follows the basket.** A contractor files ICT and CRA letters only for villages whose basket is theirs. This also fixes a site contractor who saw a case but got "not found" when filing a letter.
  - **Contractor screen.** My drive tests asks for the date only: it starts empty, accepts `28 Nov 2026`, `2026-11-28` or `28/11/2026`, or a Saturday-first Gregorian calendar; late sites come first; a sent drive test is locked. "Today" is Tehran's.
  - **No report rule.** Sending and approving need no report. The "no report" 422, the approval check, its `report_checked_outside` field, the "I checked the report outside UEP" box and the "No report" label are gone (PM decision, 1 Dec 2026). The upload endpoints and stored files stay.
  - **API.** `execution_date` is required on `POST /work-items/{id}/drive-test`. `GET /drive-tests/my/queue` rows add `villages`, `requested_technologies`, `site_type` and `on_air_date`; To do also adds `sla_days`.
  - **Deploy:** one image tag. Migration `a6d3f1b8c724` (data only, reversible) repairs sites already approved in the app. **Check the counts it prints** (`sites`, `fixed`, `created`, `moved`, `no_contractor`, `no_eligible_village`). Contractor figures on the acceptance dashboard and the monthly plan may change for repaired sites.
- **Acceptance refined (UEP-32).** User note: "Acceptance refined (UEP-32): ICT filing and CRA filing as separate pages with a status bar and a village list, an always-open filling panel per technology (one rejected tech rejects the village, one category per village), Fill by letter by village code or site ID with an optional Excel attachment; ICT/CRA validation as one village inbox with single or batch Confirm / Return and the letter plus its Excel attachment on the right; team roles move to My basket."
  - **Pages.** `/filing/ict`, `/filing/cra`, `/filing/{ict|cra}/letter`, `/acceptance/basket`. `/filing`, `/filing?authority=`, `/my-work`, `/acceptance`, `/my-acceptance` redirect (authority and village kept; basket teams land on My basket). The ICT | CRA switch, the By letter / By site switch, the letters column, the checklist and the deadline bar are gone.
  - **Who sees what.** ICT / CRA filing: PM, coordinators, contractors (Viewer no longer). Basket teams (NWG RND, CPG PSO, CPG PMO, CPG Power, MS) see only My basket, the UEP-22 Filing page moved as is. Validation stays PM and coordinators.
  - **API (additive).** `GET /acceptance/inbox?view=villages[&contractor_id=]` returns one row per village (`status_bucket`, `province`, `contractor`, `techs`, `last_comment`, `read_only`), `buckets` and `contractors`; a contractor also reads their villages in other baskets, read-only (inbox counts, saves, Home and the rail keep the narrow scope). `POST /acceptance/cases/update` takes optional `items` (a result per technology per village; any rejected tech → Rejected with one required category; every open tech needs a result; one PDF scan, at most one xlsx) and a `comment` choice (comment only). New `GET /acceptance/my-work/validation/villages` and `GET /acceptance/my-work/evidence/{id}/sheet` (first sheet, ≤1,000 rows × 26 columns, 415 for non-xlsx, same access as the download). Letter evidence gains `role: scan | attachment`.
  - **Deploy:** one image tag. No migration, no environment change, no new secrets.
- **Drive test pages refined (UEP-31).** User note: "Drive test pages refined (UEP-31): quiet flow strip with late counts, no repeated numbers, contractors as a narrow button column with basket counts, villages as a count with names on click, site type instead of requested tech, Checks as an inbox with status colours and reasons, Tests report column, Remediation team tiles, contractor page locked results; new Admin · Contractors page to show or hide contractors and add them by hand."
  - **API.** `GET /hc/basket` and `GET /hc/queues/dt-assignment` rows add `villages: [{id, name, code, is_new}]` (`village`, `village_count`, `new_villages` stay). `GET /hc/batches/{id}` site rows add `not_normal: [{technology, comment}]`. `GET /hc/my/assignments` adds `due_at`. New `GET/POST /admin/contractors` and `PATCH /admin/contractors/{id}` (audited as `contractor.created` / `contractor.visibility_changed`).
  - **Contractor visibility.** Both Assign columns list only contractors with `show_in_drive_test`; hiding one keeps their open sites, history and login. A new drive-test name from the CPM import arrives hidden, except on an empty system; existing names are never changed by the import.
  - **Access.** New feature `contractors` (View, Edit): PM and Admin edit, Viewer views.
  - **Deploy:** one image tag. Migration `d2b8f4a6c1e3` adds `contractors.show_in_drive_test` (default true) and `contractors.source` (default `cpm`; `created_at` already existed), hides drive-test contractors with no health check or drive test assigned in 180 days and no open work (their names are written to the migration log), and seeds the feature. **Check the list of contractors that stay shown with the PM before running it on production.** Idempotent and reversible. No environment change and no new secrets.
- **Explorer site passport refined (UEP-30).** User note: "Explorer site passport refined: one text rule (bold titles, medium values), no visible Province label, plain site type, technology tiles showing only requested technologies, contractor rows with tower and car icons, History shows the number of changes in words, village IDs in Plex Sans." Frontend only: no API, database or environment change. Token `--uep-explorer-tech-bar` removed; `--uep-explorer-contractor-tile` and `--uep-explorer-contractor-icon` added.
- **Admin › Data import: drive test and acceptance from Excel (UEP-29).** User note: "Admin → Data import: load drive test and acceptance data from Excel, review before saving, undo any upload."
  - **Template.** Generated by UEP at download: one sheet, one row per live pure هدف village (keys Site ID, Site type, Village code written as text), drive test columns (per site, repeated on every village), ICT and CRA columns (per village), dropdowns from a hidden Lists sheet. "Fill in current UEP values" pre-fills what UEP holds today.
  - **Upload → preview.** Headers matched by name; Gregorian or Shamsi dates; every §5.3 rule checked per row (a verdict with a letter date but no letter number is filed as `NO-LETTER`, counted as a warning, and never replaces a letter UEP already holds); drive test values grouped per work item (villages that disagree refuse that site's drive test). Each non-empty cell is New, No change or a Conflict with UEP's value and its source. Nothing outside the staging tables is written; a preview expires after 24 hours.
  - **Confirm.** Blocked until every conflict is Keep UEP or Use file. One transaction, written through the app's own records: an imported HC (one `IMP-{n}` assignment per batch) so "HC before DT" holds with no bypass, a new official assignment and drive test (the previous ones made inactive, never deleted), a new validated acceptance round (source `Import`) projected by the workflow and moved through the acceptance cases (a rejection lands in its category's basket). No notifications. Every record is audited as `data_import.applied`; Explorer's site history shows "Imported · batch #n · by {user}".
  - **Undo batch** reverses every record still holding the batch's value and lists the rows changed since. History offers the original file, the change log and the error file.
  - **Access.** New feature `data_import` (View, Edit); PM = Edit on day one, grantable in Admin › Access. API under `/api/v1/data-import`.
  - **Deploy:** one image tag. Migration `c5e1a7d3b920` creates `import_batches`, `import_rows`, `import_changes`, adds `source` and `import_batch_id` to `assignments`, `drive_tests`, `hc_assignments`, `hc_tasks`, and seeds the feature; idempotent and reversible. Preview expiry runs in the hourly jobs. No environment change and no new secrets.
- **Explorer redesigned (UEP-28).** User note: "Explorer redesigned. List: Stage column (step + days, red over SLA), village match under its row, filter pills, site type tag, no footer. Record: site passport (map, villages, site type, technology, contractors), a real-time journey timeline with ICT and CRA lanes, one village table without aging, and village history from CPM imports. Total aging now counts from the health check."
  - **List.** `GET /explorer/sites` items add `stage`, `stage_days` and `stage_late`, and `village_match.more`; `sort=stage` orders by journey step, then the longest in its step. Export adds Stage and Days. Late uses Admin › SLA policies: health check = assign + check + decide; assignment = assign DT; drive test = DT test + review; Sent to ICT = submit cycle; acceptance = max(file ICT, file CRA) + validate + max(ICT, CRA decision).
  - **Record.** `GET /explorer/sites/{id}` adds `general.site_type`, `journey.lanes` and `village_history`; `journey.aging` drops `longest_step` and `current_step_days`, and `total_days` now runs from the health check done date. New `GET /explorer/sites/{id}/villages/export` (Exports feature, audited as `EXPORTED`). Spreadsheet text is never written as a formula (every export using the shared sheet builder).
  - **CPM import** now stores a removed village's name with its code; applying a change reads both the old and the new shape. Removals still delete the village (open decision: soft delete).
  - **Deploy:** one image tag. Migration `a8c4e2f7b913` adds `work_items.lifecycle_stage` and `lifecycle_stage_since` with an index; idempotent. Start-up fills them (about 2 s for 4,201 sites); a commit listener keeps them current and the hourly jobs refresh all. No environment change and no new secrets.
- **Home: To do, Waiting on others, and a list behind every number (UEP-27).** User note: "Home now shows To do and Waiting on others; click any number to see the list and export it."
  - **Overview.** One **To do** figure (items where you act next) with a bar split into Late, Due in 1 week, On time and No date, then **Waiting on others** (items ICT, CRA, contractors or teams hold and you chase) and **Done this week** against last week. The four KPI tiles, their sparklines, card totals and "SLA 14 days" are gone. Clicking a part of the bar, a legend item or Waiting on others filters the cards; Esc clears it.
  - **Every number opens its list** in a right-side panel: To do, Done this week, every queue row, every app badge and Contractor PIP. A list has status chips, search, grouping by province or contractor, an age bar against the SLA per item, **Export to Excel** (the whole filtered list; needs the Exports feature; audited as `home.export`; formula cells escaped) and **Open in {app}**.
  - **Due soon is now 1 week** (`HOME_DUE_SOON_DAYS` default 7, was 3); the digest and snapshot read the same setting.
  - **Imported items with no date** are their own status, hatched grey, and never late on Home. The board and digest rules are unchanged. The DT pipeline strip's "late" now matches its Home row (undated sites are no longer counted late there either).
  - Work cards: each row has a status strip and its unit; rows others hold sit under "Waiting on others". Apps: a three-column tile grid. Footer: "CPM data from {date}".
  - New endpoints: `GET /me/queues/{key}/items`, `GET /me/queues/{key}/export.xlsx`, `GET /me/home/export.xlsx`, `GET /me/done`, `GET /me/pip/by-contractor`. `GET /me/home` gains fields only.
  - **Deploy:** one image tag. No migration and no new table; the only setting change is the `HOME_DUE_SOON_DAYS` default.

- **New sign-in page; Admin › Sign-in page (UEP-26).** User note: "New sign-in page. Admins can set the support contact and a planned-update notice in Admin → Sign-in page."
  - **Sign-in.** One centred card on a deep cobalt band with the big title *USO Enterprise Platform*. Username first (Continue asks the server nothing, so the page never reveals whether a username exists), then the password. A remembered username opens on the password step with "Not you?". Five wrong passwords in 15 minutes still lock the username for 15 minutes; the page now shows a calm "Too many attempts" box with a countdown instead of an error. "Forgot password?" and "Need access?" open a help panel with the contact Admin sets. Privacy, Terms and Help links are gone until their texts exist; `/forgot-password` and `/request-access` open the help panel, `/privacy`, `/terms` and `/help` go to sign-in.
  - **The maths question is gone.** New setting `LOGIN_CAPTCHA_ENABLED` (default `false`): the captcha is never required and a sent one is ignored. `/auth/captcha` stays; setting it to `true` restores the server behaviour from before.
  - **Change password** uses the same frame, with a live checklist (12 characters; both match) instead of the helper paragraph. Rules and messages are unchanged.
  - **Admin › Sign-in page** (`/admin/sign-in-page`, Admin only: new feature `signin_settings`): support contact (team, hours, email, phone) and a planned-update notice with a Tehran-time window, with a live preview. Saves are audited as `signin_settings.changed` with before → after. Public read: `GET /auth/signin-settings` (cached 60 s); Admin: `GET`/`PUT /admin/signin-settings`.
  - **New UEP logo** (a corner with signal arcs) on the sign-in page, in the header and as the favicon.
  - **Deploy:** one image tag. Migration `f9d3b7a2c614` creates `signin_settings` with one empty row and grants the new feature to Admin; idempotent, run by `migrate_with_lock` at start-up. No environment change and no new secrets.

- **Access is managed in Admin › Access; System health page (UEP-25).** Nobody's access changed today.
  - **Admin › Access.** Grant or remove any feature for a whole role or one person (None · View · Edit), with a reason and an optional expiry for a personal exception. Duplicate a role to make a new one (CPO from Viewer), set its landing and data area. "View as this user" previews someone's launcher and Home read-only. History lists every change with before → after. PM and Viewer read the page; only Admin changes it. Changes apply on every pod within 30 seconds; open browsers pick them up within 5 minutes or on reload.
  - **Admin › System health.** App (version, pods, restarts), CPU and memory against the namespace limits (needs DevOps read access: `deploy/k8s/uep-reader-serviceaccount.yaml`), database size and 90-day growth, the five largest tables, stored files, the last confirmed backup (entered by Admin; red after 7 days), data freshness (CPM, Mojri — red after 30 days — and migrations), and usage. The Overview summary and the footer status read the same verdict.
  - New tables: `features`, `role_feature_grants`, `user_feature_overrides`, `access_version`, `system_snapshots`, `backup_confirmations`, `error_events`. A daily job (inside the backend, one pod at a time) takes the snapshot and removes expired exceptions.
- **Fixes from the 3-month lab (UEP-24).**
  - **What changed for users.** Rejection owners (CPG Power, CPG PSO, CPG PMO, MS, NWG) can now add a comment and **Mark fixed** on cases in their own basket in Filing, with an optional file; a fixed case goes to the contractor's basket. The PM's and coordinators' Home has four new rows: **DT with contractors** and **Fixes open** on the Drive test card, **In team baskets** and **Mojri tracker** (days since the last upload, red when stale) on the Acceptance card. Their late counts are in the digest. A Viewer now lands on Roles Performance. A new regional manager sees a calm note instead of an error until provinces are linked.
  - Health check can only be assigned to a site that is New or waiting for a re-check; sites in drive test, in a check, awaiting triage or with a fix open are refused with 409, naming each site. The pool flag, the `pool_assignable` count and Home's HC assignment row follow the same rule.
  - One drive test waiting for review per site (409 on a second). A submission needs an execution date that is not in the future and not before the site's on-air date, and a report file or link (422 otherwise). Files now go with the submission (`POST /work-items/{id}/drive-test/upload`). Old duplicates are marked **Superseded**: kept in history, counted nowhere.
  - Acceptance letter dates must be between the village's DT date (its import date when undated) and today.
  - Monthly plans can be sent for this month or next month only.
  - Assigning a drive test in UEP sets the site's DT status to Ongoing (undo puts the old value back); a CPM import never overwrites an in-app Ongoing or Done. Sites CPM imports as DT Done get the stage DT Done.
  - Admin: a Contractor account needs its company, a Coordinator a region or province, a Regional Manager its provinces (it is then linked to them in the province mapping). Suspending or deactivating the ICT-submission owner clears the owner ("No owner"; the PM can still act).
  - HC review pre-selects the category the contractor gave, and many problematic results are sent to remediation in one action (`POST /hc/results/review-bulk`).
  - `ict`/`cra` and `ICT`/`CRA` are accepted everywhere.
  - **Deploy:** one image tag. Migration `d2a7f4c9e815` marks duplicate drive tests Superseded, adds the partial unique index `uq_drive_tests_one_submitted`, and moves CPM-done sites from New to DT Done; each step logs how many rows it changed and is safe to re-run.

- **UEP runs on IT's shared Kubernetes cluster (UEP-23).** No visible change.
  - `deploy/k8s/`: kustomize manifests for namespace `prd-uep` (two Deployments, two ClusterIP Services, ConfigMap, Ingress applied last), shaped for its quota and LimitRange: explicit requests and limits on every container, read-only root filesystems, memory-backed `emptyDir` only, no storage, no Jobs, nothing cluster-wide. The four site values (registry, host name, Ingress class, database host) live only in `deploy/k8s/site.env`; replicas and resources only in `deploy/k8s/sizing.yaml`. The Secret is a template (`secret.example.yaml`, all `CHANGE_ME`), created by hand in Rancher.
  - Database settings from parts: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSLMODE`, `DB_CONNECT_TIMEOUT_SECONDS`. The URL is built by SQLAlchemy, so a password with `@ : / % #` works (and no longer breaks Alembic through configparser's `%`). `DATABASE_URL` still wins, so Compose is unchanged. Start-up stops, naming the missing settings, if neither is complete. The password and URL never reach a log.
  - Database pre-flight: `python -m app.scripts.db_preflight` checks settings, name, port, login, version, database name, CREATE permission (rolled back) and contents, one plain sentence each, saying what to ask IT for on a failure. Every backend start runs it first (`[preflight]` lines at the top of the log).
  - Migrations and seeding run under a PostgreSQL advisory lock (`app.scripts.migrate_with_lock`), so two backend pods starting together take turns. `MIGRATION_LOCK_TIMEOUT_SECONDS` (600).
  - `GET /api/health/ready`: readiness (database `SELECT 1`, 2 s; 200 or 503). `GET /api/health` stays liveness and never touches the database.
  - **Security fix (also Compose): the per-IP login limit could be dodged** by sending a forged `X-Forwarded-For` header; the left-most entry was trusted. The client address is now counted from the right, `TRUSTED_PROXY_HOPS` entries in (1 on Compose, 2 on Kubernetes).
  - nginx passes the Ingress's `X-Forwarded-Proto` through (its own scheme when absent), so session cookies keep `Secure` behind an HTTPS Ingress.
  - `.github/workflows/images.yml` (**Build images**): builds both images on every push to `main`, tagged with the short commit SHA, renders the ready-to-import `uep-k8s-<sha>.yaml` (and a `-no-ingress` variant), checks it, and uploads both images as a tarball artifact (30 days); pushes to `ghcr.io/<owner>/uep-backend|uep-frontend`, and to IT's registry when `UEP_REGISTRY` is configured.
  - `scripts/check_k8s_manifests.py` fails CI on a forbidden kind or field, a missing or out-of-range request or limit, a quota overrun counting one surge pod per Deployment, a disk-backed `emptyDir` or a `latest` image. CI also validates the manifests for Kubernetes 1.30, smoke-tests both images read-only with a special-character database password and two backends starting together, and runs the runbook's kubectl steps on a kind cluster with prd-uep's quota and LimitRange.
  - `python -m app.scripts.empty_database` empties UEP's tables before go-live (look-only without `--confirm <database>`; refuses while a backend is connected). `deploy/k8s/optional/task-pod.example.yaml` runs such commands from Rancher without `kubectl exec`.
  - `KUBERNETES-RUNBOOK.md`: the whole path for a non-programmer, Rancher screens first.
  - **Deploy (Compose):** nothing to do; `TRUSTED_PROXY_HOPS` defaults to 1. **Kubernetes:** follow KUBERNETES-RUNBOOK.md.

- **Uploaded files are kept in PostgreSQL; the application is stateless (UEP-20).** No visible change.
  - Every uploaded file -- ICT/CRA letters and evidence, drive-test evidence, MTN submission letters, My Work scans, CPM workbooks -- is stored in the new `stored_files` table (one row per distinct file, keyed by SHA-256, bytes in BYTEA) instead of the `upload_dir` folder. The same letter attached to a hundred villages is still stored once. Writes happen in the request's own transaction, so a rejected or rolled-back filing leaves no file behind.
  - The backend mounts no volume and runs with a read-only root filesystem (`/tmp` excepted). The `uep_uploads` volume, the `UPLOAD_DIR` setting and the `/data/uploads` folder in the image are gone. `backup.sh` / `restore.sh` are database-only: the dump now contains the files.
  - CPM import reads the workbook from memory and keeps it forever (`retain = true`, `cpm_import_batches.source_sha256`); a failed import keeps nothing. New `GET /admin/cpm/imports/{batch_id}/workbook` (Admin only; API, no button).
  - **Fixed: the upload cleanup job would have deleted drive-test evidence and MTN submission letters.** All files shared one folder, but `reclaim_uploads` counted references from `acceptance_evidence` only. The rewritten job works on the database and counts references from every table in one registry (`evidence_store.FILE_REFERENCES`), kept complete by a test. It removes a file only when it is not retained, not referenced anywhere, and older than 7 days. It is a manual command (RUNBOOK.md); the monthly cron line is gone, and CPM workbooks are never removed.
  - A database login without CREATE permission now stops the container at start-up with one readable line naming the user and database, instead of a stack trace.
  - `seed_sightings` reads the CPM workbooks kept in the database.
  - **Deploy:**
    1. The login needs CREATE on schema `public` (or to own the database). Migration `c4e8a2f6b310` adds `stored_files` and `cpm_import_batches.source_sha256` (structure only; reversible, but a downgrade discards the stored files).
    2. Only where an older installation has files in an uploads volume: `python -m app.scripts.migrate_uploads_to_db --upload-dir <folder> --dry-run`, then without `--dry-run`; check the report (it exits non-zero while any row points at a missing file), and only then retire the old folder. BACKUP-RUNBOOK.md has the commands. A new database needs nothing.
    3. Expect the database to grow by about 10 GB a year from files; size disk and backup storage accordingly.
  - Must be merged before UEP-23 (Kubernetes).

- **Acceptance › Filing is a focus inbox of acceptance cases; Insights › Acceptance baskets (UEP-22).**
  - Every village in the acceptance universe (live, pure هدف, DT done, on air; one per site, site type and village code) has one ICT case and one CRA case, each **Waiting** (always the site contractor's basket), **Rejected** (in the basket its rejection category names) or **Approved**. A comment is required on every save, and a case with no comment in 7 days is flagged everywhere. History is written by every save: who, when, letter, file, comment.
  - Filing (`/filing`, replacing My Work at `/my-work`, which now redirects): an ICT | CRA switch; the inbox (All · Waiting · Rejected · No comment; waiting with the contractors and rejected in the team baskets, oldest in basket first; search or paste codes; tick many villages to record one letter for all); the village with both authorities' status boxes (the other box opens that authority); the Update card (Waiting · add comment / Fixed · back to contractor, Approved, Rejected with a category; letter number, Shamsi date and file for a verdict); the case history with +days between status steps. Keys: J/K move, W/A/R choose, Ctrl Enter save.
  - Aging no longer starts at CPM's old DT date (the "4,341 d"): a case ages from the village's send to ICT HQ (Submissions), else the drive test's approval in the app, else the first CPM import.
  - Rejection categories (`acceptance_rejection_categories`, master data): Parked → PM, NWG R&D → NwgPlanning, Contractor → the site contractor, CPG PSO → CpgPso (new role), CPG PMO → CpgRolloutPM, CPG Power → CpgPower, MS → ManagedService. A team role sees only its basket and can comment and mark Fixed; only a PM or coordinator changes a basket (logged with the reason).
  - A contractor's Approved/Rejected still goes to ICT/CRA validation; the case moves only when a coordinator confirms, and the coordinator confirms or changes the rejection category there. A PM's or coordinator's save lands directly.
  - Insights › Acceptance baskets (`/insights/acceptance-baskets`; PM, coordinators in their regions, Viewer): baskets against time in basket (under 3 months · 3–6 · 6–12 · over 1 year), No comment and Total; a cell lists its villages and opens Filing filtered to it.
  - Home: a contractor's Acceptance card is Waiting for ICT, Waiting for CRA and Rejected · Contractor; a team role's is Your basket; the PM's and coordinators' Pending ICT / Pending CRA, and the Filing rail badge, read the cases. Each row says over SLA and no comment. Explorer's acceptance details show each side's basket and days.
  - SLA policies: `acceptance_basket` (14 days) and `comment_freshness` (7 days), under Acceptance.
  - API `api/acceptance_cases.py`; services `services/acceptance_cases/`; permission-map areas `acceptance_cases` (Filing, with the team roles) and `acceptance_baskets`.
  - **Deploy:**
    1. Back up, then run migration `a3c7e9b1d522` (three tables, the seven categories, the `CpgPso` role; reversible).
    2. Backfill once: `docker compose exec backend python -m app.scripts.backfill_acceptance_cases` (approved → Approved, rejected → Rejected with **Needs category**, everything else → Waiting). Filing, Baskets and Home also create cases for new villages by themselves.
    3. Coordinators set a category on every backfilled rejection (Filing › Rejected, "Needs category" rows: change basket).
    4. An Admin creates or confirms users for the team roles: NWG planning, CPG PSO (new), CPG rollout PM (CPG PMO), CPG power, Managed service.
  - Letter files go through the existing evidence store, which still writes to the upload volume until UEP-20 moves it to PostgreSQL. A letter file is required for a verdict, as for every acceptance letter.

- **Submissions moved to the Drive test app; Change owner is a list (UEP-21 follow-up).**
  - Submissions is now in the Drive test rail (section Drive test, after Tests), the step after the test. Home's "Submit to ICT" and "Follow up with ICT" rows move to the Drive test card, and SLA policies lists `submit_cycle` and `mojri_follow_up` under Drive test. The Acceptance rail is Filing and the two validation pages again.
  - Change owner shows every active coordinator as a radio row with the CRA regions they hold and "Current owner", instead of a dropdown that opened clipped inside the dialog. With no coordinator account it says an Admin adds one in Admin › Users & roles. `GET /submissions/owner/candidates` adds `regions` and `is_owner`.
  - No migration.

- **Acceptance > Submissions: DT-done villages sent to ICT HQ, batch by batch (UEP-21).**
  - New page `/submissions` (PM, Coordinator, Viewer; first in the Acceptance rail, the app still opens on Filing): three views as tiles, Ready, Batches, Follow up, and a batch page `/submissions/batches/:n`. Ready lists drive-tested villages not yet sent, by site, with one reason each (New DT site, Missed, Became هدف, Re-send), a "New since" filter and the two-week cycle bar. A draft locks its villages; the batch page downloads `MTN_Irancell_Drive_Test_{n}.xlsx` in the 18-column ICT format, records the MTN letter (scan through the evidence store) and, once sent, the two optional onward letters, which never age or warn. Follow up lists villages sent 30+ days before the latest Mojri file and still not in it: Mark raised (with a note), Send again, Export list for ICT. Coordinators other than the owner see their own regions, read-only.
  - UEP's own record is the source of truth for "sent". Mojri only confirms: the Mojri import takes a file date, stamps confirmations, records villages in Mojri that UEP never sent as "sent outside UEP", and shows both counts in its preview. Lateness is measured against the Mojri file's date, so a stale file pauses the count (banner). Only `in_tracker` confirms; `needs_look` does not.
  - Home: "Submit to ICT" and "Follow up with ICT" on the Acceptance card, for the PM and the owner. Explorer: a "Sent to ICT" journey step. SLA policies: `submit_cycle` (14) and `mojri_follow_up` (30).
  - CPM: non-هدف village keys are remembered (`cpm_village_sightings`); villages carry their own county / district / rural district. An accepted CPM change that adds a brand-new هدف village to a DT-done site sends that site back to drive test (DT status cleared, no contractor chosen, audited); a village that was اقماری is listed as Became هدف instead.
  - The Mojri template also lists drive-tested villages; the Lifecycle Gaps Mojri card still counts approved villages only (its figures do not change).
  - API `api/submissions.py` (summary, ready, batches, follow-up, villages, owner, past-batch import); permission-map area `submissions`.
  - **Deploy:** back up, then run the migration `e7b3c9d1a542` (five new tables, `mojri_import_runs.file_date`, three nullable `villages` columns; reversible). The owner is empty until the PM sets it (Submissions > Change owner). Then, once: `docker compose exec backend python -m app.scripts.seed_sightings --dry-run`, then without `--dry-run`; re-run the CPM import so villages get their county / district / rural district; the PM imports past batches #1-#39 (Batches > Import past batches); finally re-upload the current Mojri file with its date.
  - Letter scans use the existing evidence store, which still writes to the upload volume until UEP-20 moves it to PostgreSQL.

- **Role access and landing pages: one central permission map, Mojri internal, a Region and a Work landing.**
  - One permission map (`backend/app/core/access_matrix.json`, mirrored at `frontend/src/lib/accessMatrix.json`; `tests/test_role_access.py` fails if they differ). The launcher, Apps panel, rails, route guards and API read it through `core/access.py` and `lib/access.js`. See README › Roles and permissions.
  - The Lifecycle gaps "ICT vs CRA vs Mojri tracker" card is PM's, Coordinator's and Viewer's only. `/gaps/overview` no longer sends the two Mojri gaps, their bases or `last_mojri_import` to anyone else; the four Mojri export keys answer 403 and the Mojri column leaves their workbooks. The page closes the gap with two cards. (Roles performance never carried Mojri content.)
  - Regional manager: Explorer, Roles performance and Lifecycle gaps only, inside their provinces. The Drive test and Acceptance dashboards, Acceptance Filing and the Monthly plan are gone from their navigation and 403 on the API. They land on Home's region variant: their region's On air, DT done, ICT approved and CRA approved (from `GET /kpi/area`), each opening Roles performance › My area, with "Your provinces: N" under the greeting.
  - NWG planning, Managed service, Huawei cleanup, CPG power, CPG rollout PM: no Insights (403), Explorer and header search over every site, read-only. Home's work variant shows only their own items and, with nothing waiting, one quiet line.
  - Refused pages show a standard no-access screen instead of redirecting to the start page; a live site outside a person's scope is a 403 on `GET /explorer/sites/{id}` (and its villages), shown as the same screen. An unknown site is still a 404. `/home` still takes Viewer and Admin to their own start page.
  - "Open in My Work" on a site record is shown only to roles with Acceptance Filing.
  - No migration, no new service, port or environment variable. Deploy: rebuild and restart the app containers, then sign in once with each role's test account.

- **Monthly plan is three pages: Plans, History and Internal PIP, one family (UEP-18).**
  - Plans (default; `?tab=approvals` opens it) replaces Approvals and the old Plans list: a KPI bar per stream (contractors submitted, asked, total after your decisions, Internal PIP still to cover), contractors grouped as Revision requests / Needs your decision / Not filed / Decided / Other streams (ICT, CRA), and two stacked bands for the selected contractor. The PM confirms the number as asked, or moves it with − / + (hold to repeat) and writes a comment; `Confirm all as asked` approves every waiting stream at once. A returned plan no longer counts as submitted. Revision requests and ICT/CRA plans open the existing decision drawer. Viewers read plain numbers.
  - History: each contractor's PIP, actual delivery and assignment across one Shamsi year (dropdown), both streams stacked, as a Trend (PIP line, actual line, running-month capsule, Gap and % rows, red under 85%) or a Table (Assigned for DT only, pinned Total). The list is worst first.
  - Internal PIP: planning and running month, both streams, last month beside each number, one Save and one Discard for the page.
  - Backend, additive only: `contractor_monthly_plans.asked_count` and `decision_comment` (nullable); `POST /pip/{id}/approve-adjusted {committed_count, comment}` (PM only; 422 for the same number, a negative number, an empty comment or a row that is not `Submitted`); `asked_count` / `decision_comment` on `MonthlyPlanOut`, the `/pip/queue` rows and `/pip/my` (`planning`). `/approve`, `/return`, the day-15 revision cutoff and `in_force_plan` are unchanged; an adjusted plan is in force through the existing rule. The audit entry carries both numbers and the comment. The contractor's form shows one line when the PM changed the number.
  - Migration `b8d4f2a6c913`: two nullable columns, no backfill. Back up first, then follow RUNBOOK.md; rollback leaves the columns in place and the previous release ignores them.
  - Not built (defaults taken): the Remind button for contractors who have not filed (no notification mechanism exists); a due line on Not filed (SLA policies has no plan-filing step); returning a first submission from the UI. The Internal PIP is one number per stream and month on the server, so each band has one card, not one per coordinator.

- **Admin › Province assignments replaces the Province Assignments tab: one coordinator per CRA region, given with one click (UEP-17).**
  - Page `/admin/provinces` (PM and Admin edit, Viewer reads, others 403): the 9 CRA regions, each with its province count and every province as a tag, against one column per active coordinator (colour by account creation order, never green). One click moves a region's owner badge; edited rows are tinted with `A → B` and a dashed previous-owner circle, counts and load bars update at once. Discard, `Update N`, a toast with Revert, a History drawer, ←/→ and ↑/↓ keys. Loading, load-error, 409, no-coordinator and Viewer states. `?tab=provinces` redirects here; PM reaches it from Data.
  - The old per-province coordinator and regional-manager selects are gone. Regional managers are no longer edited in the UI.
  - Backend: `services/province_assignment.py` writes a region's coordinator to `provinces.coordinator_user_id`, the open `province_mapping` rows' `pso_coordinator` and the coordinators' province grants in one transaction, so Home, Acceptance Validation, Lifecycle Gaps and Roles Performance follow immediately. The change overwrites in place (no effective dates), so past months move to the new coordinator. API `GET/PUT /admin/province-assignments` (409 stale, 422 invalid), `/history`, `/revert/{change_id}`; audit-logged as `Admin` / `CraRegionCoordinator`.
  - `PUT /admin/provinces/{id}/assignment`, `PUT /kpi/mapping/{id}` and `POST /kpi/mapping/{id}/reassign` refuse a coordinator other than the region's (422); regional managers are unchanged. Every active coordinator account is a column and can be given any region at once: an account with no `kpi_person_name` yet is recorded under its full name on its first region (audit-logged; 422 if another coordinator account already holds that name).
  - Migration `a3c9e6f1d274`: `province_assignment_history`; a consistency check that makes both stores agree per region (majority across both, ties to `province_mapping`), grants the owner the region's provinces and prints every fix; one System history entry. Back up first and read the output.

- **Acceptance is three pages: Filing, ICT validation and CRA validation (UEP-16).**
  - Rail: Filing (`/my-work`) · ICT validation · CRA validation, each with its colour tile; no Dashboard (Insights keeps it) and no Letters. `/my-work?tab=filled` → `/validation/ict`, `/my-work?tab=all` → `/my-work`. The launcher opens Acceptance on Filing.
  - Validation pages (PM, Coordinator): By letter (default) or By site (remembered per user), Late / Has rejection / Contractor filters (PM: Province, CRA region), a table per authority with Requested and Filed result (`2G not filed` in amber), bulk Confirm / Return with Undo, per-village return reasons, J/K/X/C/R shortcuts, and an evidence viewer for PDF, images and email (`.eml`/`.msg`, plain text only). By site shows the site's other authority in its own panel; each panel sends its own request. Letter dates in Shamsi with the Gregorian date on hover, here and on Filing.
  - Fixes: the PM now has the `ict/cra_to_validate` queues (Home row, rail badge and header agree); the Filing rail badge reads the new rail-only `acceptance_filing` queue, the same number as the Filing header (each village once).
  - Filing: `PageHeader`, `--uep-hover`, the standard selection; `filled` and `all` are no longer offered as buckets (still accepted as `tab=`).
  - Backend: `GET /acceptance/my-work/validation`, `/validation/{group}/{key}`; `POST /letters/review` takes `items` (version, own reason), `shared_reason`, `evidence_checked_outside`, and answers 409 with who decided a stale item; letters carry up to 10 files (`scan_ids`); evidence view / download / zip / parsed email, each audited. SLA from SLA policies step `validate`.
  - Migration `d6f2b8e4a915`: `acceptance_submissions.version`. nginx: only `/api/v1/acceptance/my-work/evidence/{id}` may be framed by the site.
  - Not yet: pdf.js and `extract-msg` are not added (the build machine had no network). PDFs use the browser's own viewer in a frame; `.msg` is accepted and downloadable, and is parsed once `extract-msg` is installed.

- **Admin › SLA policies replaces the Action SLA tab: every step's SLA in days on one page, applied across UEP on Update (UEP-15).**
  - Page `/admin/sla` (PM and Admin edit, Viewer reads, others 403): five cards in lifecycle order, a −/+ stepper per step (typeable, arrow keys, Enter updates), changed rows tinted with the old value struck through, `Use 1–365 days`, Discard, `Update N`, a toast with Revert, and a History drawer. `?tab=action-sla` redirects here. Problem categories' SLA column is read-only, "Set in SLA policies".
  - Admin rail grouped People / Workflow / Data with 24px `--uep-app-admin` tiles; SLA policies uses `timer`.
  - Backend: `sla_policy` + `sla_policy_history`, `services/sla_policy.py`; every SLA read (queues, pipeline, contractor load, Home, digest, remediation due dates) goes through it. API `GET/PUT /admin/sla-policies` (409 stale, 422 out of range), `/history`, `/revert/{change_id}`; all writes audit-logged. `/admin/action-sla` is a deprecated alias. Open fixes move with their category's SLA; closed fixes store `sla_days_applied` and `on_time`.
  - Migration `c5e1a9d7f342`: seeds `sla_policy` from `action_queue_sla` and category `sla_days`, then the defaults; one System history entry. Old columns stay read-only for one release. Back up first.

- **Drive test work pages rebuilt around one flow: Health check 1 Assign → 2 Checks, Drive test 3 Assign → 4 Tests, Exceptions (Remediation), History (UEP-14).**
  - Rail: grouped Health check / Drive test / Exceptions / History, each item with a 24px colour tile and a white Carbon icon; Drive test app icon `connection-signal`; "HC check" is now "Health check". Old `?tab=` links redirect (`pool`, `basket` → Assign; `running` → Checks; `review`, `results` → Checks › To decide; `assignment` → DT Assign; `in-progress`, `review`, `sent-back` → Tests).
  - Pipeline: two bands plus an Exceptions box; tiles show an owner line, the count, "N to decide" and overdue only when > 0.
  - Assign: contractor cards are a radio group; only `Assign N sites · M villages` assigns. A re-check pre-selects its previous contractor; otherwise coverage then remaining capacity. No `DT ongoing` tag.
  - Checks: one row per batch (SLA pill, result bar, to decide), batch detail with the decision bar. Tests: site-based, To review / With contractors / Reviewed, sortable Aging, expandable rows.
  - Backend: contractor load lists `drive_test` contractors only; the CPM import never makes a contractor from a status word; HC results are locked after submit (409); `GET /hc/batches`, `GET /hc/batches/{id}`, `GET /drive-test/tests` (the work list; `/drive-test/sites` stays the dashboard's), PM-only reassign with a reason; send back opens round N+1 with the same contractor and a new clock; villages stored per HC task and DT assignment; `villages.first_seen_at` puts a site back in DT Assign for villages CPM added later. No hard-coded remediation SLA.
  - Migration `b8d2f6a4c019`: `hc_task_villages`, `assignment_villages` (backfilled), `villages.first_seen_at`, `assignments.round_no`; deactivates status-word contractors with no assignments and logs the rest. Back up first.
  - Styles: `--uep-hover` / `--uep-hover-strong`; toolbar above the sticky header; entrance animations fill `backwards`; one box per dropdown.

- **UX audit fixes: error screens, one count per queue, DT review safety, one design system (Plex, Carbon, one blue), one page header, rail-is-the-menu, a date rule, less red, one dropdown, full-height pages, Explorer as its own app, copy and polish, contractor pages on a phone (UEP-13).**
  - Trust: card / page / app error screens with an Error ID posted to the new `POST /api/v1/client-errors` (logged, 30/min per user). Page headers lead with the `/me/home` count; plan approvals now count only what the Approvals page lists. DT review sorts longest waiting first, shows `N files` / a grey "No report", and Approve without a report needs "I checked the report outside UEP" — the API answers 422 otherwise and audits the flag. Meta lines never end on " · "; "0 rejected · 0 waiting"; the PIP "Today" label sits above the bar; the Mojri card has one compact empty state.
  - Foundation: the Cobalt `:root` block, Inter and Lucide are gone; every value is a `--uep-*` token (missing ones moved into `uep-tokens.css`), radii 4/8/12/999, type on the `--uep-fs-*` steps; ESLint and stylelint guard it; `design-system-cobalt.md` deleted. Coverage map in six blues (`--uep-map-1…6`), ICT/CRA chips on Explorer, freshness dot never green.
  - Consistency: `PageHeader` (64/104px) on every page; Acceptance rail Filing / Validation / Letters; Monthly plan, Admin and Data without duplicate tabs; `DateText` / `MonthText` and `lib/dateRule.js` (Gregorian day dates, Shamsi months in Persian digits, the other calendar on hover); waiting bars red only past the SLA; Area ranking red on three rows only; `Select` replaces every native `<select>`; Lifecycle gaps and Home fill the viewport.
  - Structure, copy, polish, phone: Explorer app with the record breadcrumb in the header; Insights "Drive test dashboard"; Lifecycle gaps map tab → Roles performance › Map; sentence-case titles and the copy table; flat sparklines, quieter Explorer rows, one tile style, footer status icon; a bottom bar and card rows below 768px.
  - Tests: unit tests for ErrorBoundary, joinMeta, PageHeader, Select, DateText use, map bands, flat sparklines, the review gate and the registry; e2e `designSystem.spec.js` (fonts, colours, icons, screenshots), `phone.spec.js`, and Home / Lifecycle gaps in `noPageScroll.spec.js`; backend `test_client_errors.py` and the DT approve gate.

- **Header search refreshed: filled field that widens on focus, animated results with a sliding selection and a loading line. Home: the greeting spans the page and the Apps panel lines up with the KPI strip and the work cards (UEP-12).**
  - Search: rests at 480px, filled and borderless; widens to 640px on focus with a cobalt border and ring, and the `Ctrl K` hint cross-fades to `Esc`. The results panel enters and leaves (it stays mounted, inert while hidden); rows carry a tinted group icon, the matched text in bold cobalt and Persian parts in `<bdi>`; one highlight slides to the active row; rows rise in only when the panel opens or a new group lands; loading is a 2px line with a hidden "Searching…" for screen readers; a footer lists the keys. **Esc** now clears the text first, then leaves the field. Results, routes, debounce and role scoping are unchanged.
  - Home: the greeting is a full-width page header; under it the Apps panel (now 340px) spans the KPI and work rows, so its top is the KPI strip's and its bottom the work cards'. The panel never scrolls: when a role's apps reach lower than its work cards, the cards stretch down to the same bottom line. Its contents stay at the top. Below 1100px it drops under the cards.
  - New tokens: `--uep-header-search-*`, `--uep-search-*` (fill, radius, tiles, rows, footer, motion), `--uep-dur-search-*`, `--uep-ease-exit`, `--uep-shadow-search`, `--uep-surface-sunken`, `--uep-home-apps-width`. Removed: `--uep-search-max`, `--uep-home-apps-basis`, `--uep-home-main-basis`. New Carbon icons: `enterprise`, `return`.
  - Tests: `e2e/headerSearch.spec.js` (width, Esc, highlight, reduced motion, axe with the panel open); `e2e/home.spec.js` checks both edges per role at 1440×900 and 1366×768. The mock API answers `GET /search`, and `captureHome.spec.js` now serves each role's summary on `/me/home` (it was routing `/home/summary`, so every screenshot showed the PM).

- **Explorer list redesigned: one card with search, filters and sortable column headers, rows that open the site record, inline villages, continuous scroll, keyboard navigation. Stage chips and numbered pages removed. Site journey now starts with On air (UEP-11a).**
  - List: search (site ID, village ID, village name, province; Persian letter forms folded), a Filter popover (Province, Site type, Requested tech, DT contractor) with removable chips, sortable SITE · PROVINCE · TYPE · TECHNOLOGY · VILLAGES · DT CONTRACTOR headers, all kept in the URL (`?q=&province=&type=&tech=&dt_contractor=&sort=&dir=`). The whole row opens the record; the villages pill opens the site's hadaf villages under the row. Fifty rows a page, loaded as the end comes into view; coming back from a record restores the rows and the scroll offset. Selecting rows shows a bulk bar (Export, Copy IDs). ↑ ↓ move between rows, Enter opens, Esc clears the search.
  - Removed from the list: the stage chips, the Stage, On air and assignment-contractor columns, the stage date columns, numbered pages and bulk assignment (assign from the Drive test page). The Contractor column is now the DT contractor (`dt_sc_contractor`). History stays beside Export. The header search's province and contractor results link with the new `province` / `dt_contractor` filters; old `?province_id=` / `?contractor_id=` links are read as those.
  - The list's village count is the record page's hadaf count (live villages whose classification is هدف), and a test holds the two equal. The old list counted every named village, removed ones included.
  - API: `GET /explorer/sites` (search, filters, sort, keyset `cursor`, `limit` ≤ 100; a fixed number of queries per request), `GET /explorer/sites/{id}/villages`, `GET /explorer/sites/filters` and `GET /explorer/sites/export` (same parameters, plus `ids` for a selection), in `api/explorer.py` → `services/explorer_list.py`. `GET /work-items` is unchanged. `work_item_export.build_sheet` is the shared spreadsheet builder.
  - Journey: On air is the first step (the order was already right in code; this confirms it). **Total aging** now counts from the on-air date only ("since on air"); a site without one has no total rather than one from a later step. 569 of 4,201 live sites have a DT date earlier than their on-air date; their pill reads "—", never a negative number.
  - Layout (Part A): in every full-height work page, fixed rows (title, tool bar, header row, footer) are `flex: none` and only the scroll region may shrink (`styles/work.css`), so a row can no longer collapse to its scrollbar's height as the stage-chip row did.
  - Motion: rows rise in 6px (360ms, 24ms stagger, first 20 rows) on a new result; the record page's cards do the same, Journey 60ms after General information. Popovers, chips, the village strip and the bulk bar fade and slide 4px. Nothing animates under reduced motion.
  - New tokens: `--uep-explorer-*` list sizes and motion, `--uep-row-hover-accent`, `--uep-row-selected`, `--uep-search-mark`. New Carbon icons: `filter`, `copy`, `arrow--up`, `arrow--down`. Field icons and hues are shared with the record page (`FIELD_ICONS` in `explorerModel.js`).

- **Drive test rail: Dashboard removed (still under Insights › Dashboards). All sites is now Explorer: a site record page with general information, the journey with aging between steps, and ICT/CRA acceptance per village; header search opens it directly (UEP-11).**
  - Part A: the Drive test app opens on its first queue for the role (staff: HC check; contractor: HC check; category owners: Fix queue). `/reports/drive-test` and every link to it still work; the Acceptance app keeps its own Dashboard.
  - Routes: `/explorer` (the list), `/explorer/sites/:workItemId` and `?village=V10232` to highlight a village. `/work-items` redirects to `/explorer` keeping its query; `/work-items/:id` to `/explorer/sites/:id`. Header search opens a site's record, a village result opens its site with the village highlighted, and "Search all sites for …" opens `/explorer?q=…`. The DT dashboard's site list and My Work's village record link to the record page.
  - List: titled Explorer, search also matches village ID (and village name, as before), a Villages column, and a row opens the record when the stage is not one sites are selected on.
  - Record page: General information (seven rows with colour icon tiles), the step path in process order (On air → Health check → Assigned → DT done → Acceptance) with an aging pill between steps, four compact aging tiles, and Acceptance by village (two panels up to six villages, one table with a scrolling body above). Every date on Explorer is Gregorian, "6 Oct 2026" (`lib/dates.formatGregorian`).
  - The old detail page's forms (assign, submit DT, return to coordinator, DT review) are kept, unchanged, in a **Take action** drawer shown only when the user has one of them. Assignment is now offered only on sites awaiting it (Ready for assignment, Returned by contractor), as on the list; the server refused it everywhere else.
  - API: new read-only `GET /explorer/sites/{work_item_id}` (`api/explorer.py`, `services/explorer.py`, `services/explorer_journey.py`), a fixed number of queries per request. `GET /work-items?q=` also matches village codes and ignores removed villages. `GET /work-items/{id}` is unchanged.
  - Database: `work_items.site_contractor_id` (nullable FK to `contractors`, indexed), filled by the CPM import from column 31 on every import with the DT contractor's name matching. Raw rows of earlier imports are not kept, so it fills on the next import.
  - My Work reads `?q=` from its address (Explorer's "Open in My Work" and "File letter").
  - Removed: `pages/WorkItemDetail.jsx`, `pages/WorkItems.jsx` (now `pages/explorer/ExplorerList.jsx`), the unused `queueLink` and the `.detail-grid` / `.detail-rail` / `.rail-row` CSS. New tokens: `--uep-field-*` and the `--uep-explorer-*` sizes and motion values. New Carbon icons: `car`, `portfolio`, `connection-signal`, `building`, `task--complete`, `hourglass`, `meter`, `pending`.

- **Acceptance dashboard: moved into the Acceptance app, DT dashboard look, one Shamsi year per chart with planned months, PIP card replaces the rings (UEP-07).**
  - Fixes the blank screen on `/reports/acceptance`: the view model had moved to the new shapes while the page still read the old ones, so the first render threw.
  - API: `GET /acceptance/progress` gains `year` (that year's twelve months; future months carry plans, `approved: null` and `is_future: true`) and `years` for the dropdown. Without `year` the response is unchanged.
  - Page: tabs Fully accepted · ICT · CRA; province and contractor scope buttons (the Drive test `ScopeMenu`); the dense four-tile KPI strip with Remaining split into rejected and waiting, each a drill-through; the year chart with a year plan track, readout, keyboard model and Table view; the PIP card with per-plan pace lines and the totals to date.
  - Removed: the rings (`PlanRing`), the Monthly/Cumulative switch and `chartGeometry`, the month `<select>`, the `.acc-stream-*` colours and the old `.accd-*` CSS. `Section` and `MonthLabel` move to `components/`; the DT `KpiSkeleton` is shared.

- **Roles Performance · Map: fits the window without scrolling; the detail panel shows sites and villages for delivery, ICT and CRA; the owner list and its switch are removed; CRA borders are white (UEP-10).**
  - API: `GET /gaps/map` rows' `detail` is now `{delivery: {assigned, on_air, dt}, ict: {approved, pending}, cra: {approved, pending}}`, every leaf `{sites, villages}`; `ict`/`cra` gain `sites: {approved, reached}` for the tooltip. `detail.owners` and the `base`/`remained` counters are removed. New `_site_grid` (one site = one work item, approved when every village is).
  - Removed: the List by switch, `DETAIL_LENSES`, `detailRows`, `REMAINED_NOTES`, the Pending / Remained tiles, the caption under the map and their CSS. New token `--uep-ease-standard`.

- **Roles Performance: Month shows who each month's results belong to (contractors, regional managers, coordinators side by side); Area ranks provinces, CRA regions and owners against national; Performance and Compare tabs removed (UEP-09).**
  - Tabs: PM and Viewer get Month · Area · Map; everyone else My area · Map. Old `/reports/kpi/performance` and `/compare` links land on the role's first tab with `?lens=&key=` kept. Map is unchanged.
  - Month and Area share one layout: a measure list on the left (selection in `?measure=`) and a breakdown on the right. Month's title is a Shamsi month picker, it opens on the last closed month, and it shows no comparison with the previous month. Clicking an owner opens their Area.
  - Area lists the pipeline (Total villages, On air, DT done, Fully approved, ICT, CRA) with rates and, when scoped, the gap to national. It ranks every breakdown member by gap to national on a deviation bar, with the national row pinned and rows under 10 DT-done villages "Not compared".
  - API: `GET /kpi/month` gains `by=owners` (`owners_by` per row: three lists summing to the row total), `current_month` and `first_year`, and defaults to the last closed month (`default_month`). `GET /kpi/area` accepts `breakdown=coordinator|rm` (PM and Viewer only) and returns `totals`, `national` and per-row `measures`; `cards`, `open_work` and the per-row `dt_done`, `on_air_only`, `not_on_air`, `remaining`, `ict`, `cra` and `attributed` are gone, and the Area workbook follows the new shape. The default breakdown is now Provinces for every role.
  - Removed: `/kpi/performance`, `/kpi/compare` and their `.xlsx`, `PerformancePayload`, `ComparePayload`, `services/performance/person.py`, `compare.py` and `activity.py` (the per-person trend and the UEP activity and response-time measures go with them), `PerformanceTab`, `CompareTab`, block rows, delta chips, the headline cards, the old breakdown table and Open work, with their CSS, tests and docs.
  - The page now uses the UEP tokens, IBM Plex Sans and Carbon icons, and the shared `PageBar` (which gains an optional `subtitle`) and `Tabs`. New tokens: `--uep-rank-second`, `--uep-danger-stripe`, `--uep-danger-edge`, `--uep-weight-bold` (with the Plex 700 face) and a few Roles Performance sizes and motion values. Its old page-local dark mode is gone, like on the other UEP pages.

- **Monthly plan: Approvals first (all waiting plans on one page), Plans, new History table, refined Internal PIP (UEP-08).**
  - The staff page has four tabs: **Approvals** (default, `?tab=approvals`), **Plans** (`?tab=plans`), **History** (`?tab=history`) and **Internal PIP** (`?tab=internal`). Unknown keys, including the old `?tab=pip`, open Approvals. The rail pages match the tabs; Home's *Approve plans* links to Approvals.
  - Approvals shows one card per contractor with a plan waiting, plus one per pending revision request. **Approve** decides every waiting plan on the card (one `POST /pip/{id}/approve` each, in parallel; a partial failure names the stream and keeps the card). **Return** asks for a required comment in a dialog. There is no Undo, because the API cannot reverse an approval.
  - Plans lists who shared for the planning month (a segmented bar and a *Not shared yet* strip). Each stream column shows the plan's status and the running month's delivered against plan. It has one column per stream in `STREAM_LIST`.
  - History is a new table of plan against delivered, month by month, for any year. It can be filtered by contractor and stream. The running month is shown but excluded from the totals. *Below 80%* is the only coloured result.
  - Internal PIP sets each stream's target for the running or planning month with a stepper (Enter saves), against a coverage bar per contractor.
  - API (additive): `GET /pip/overview?period=year` gains a per-stream `months[]` (12 entries: `plan`, `delivered`, `internal`, `is_running`, `is_future`, per-contractor figures). The `month` and `since_start` views return `months: null` and are otherwise unchanged.
  - Removed: the PIP vs Achieved tab (`PipTab`), the old Plans board, `PlanQueue`, `Scorecard`, `AcceptanceTarget`/`AcceptanceTargetCard`, `SetTargetForm` and their CSS and tests. `Tabs` gains `panelId` (ids and `aria-controls`) and a `countLabel`.

- **Drive test app: Health check and Drive test share one pipeline strip with volume bars; full-width site lists with Village and Province; contractor workload cards with a suggested contractor; persistent confirmations with Undo and a History view; DT review side panel; All sites restyled. WCAG 2.2 AA (UEP-06).**
  - Both pages show the same strip: steps 1–6, DT done, and the Remediation, Re-routes and Sent back loops. The step is the URL's `?tab=`, so Back and Forward work. Legacy `basket`, `results`, `dt-assign` and `dt-review` links still work. The old tab rows, the HC Pool state filter, `AssignDock` and its CSS are removed. `ProcessStepper` stays for Monthly plan only, and `LifecycleStrip` for the contractor pages.
  - Step 4 is the drive-test assignment queue. The pool's "Health check passed" state is no longer a tile: its rows are in steps 3, 5 and 6.
  - Assigning is: select sites, then click a contractor card. The suggested contractor is the one whose last 90 days cover the most of the selected provinces. Undo is available for two minutes, from the panel or from History.
  - Waiting is measured against each queue's configured SLA. Ready is cobalt, not green. Late is always written.
  - Reassign on late rows is not shown, because there is no reassign endpoint (see ARCHITECTURE §5g).
  - API (additive): `GET /drive-test/pipeline/summary`, `GET /hc/contractors/load`, `GET /drive-test/contractors/load`, `GET /work-items/counts`, `POST /hc/results/confirm` and three undo endpoints. `POST /work-items/assign` returns `batch_id`. List rows gain `village`, `village_count`, `pending`, `completed_at` / `days_waiting` and `launch_date_shamsi`, and `GET /work-items` gains `q`. `GET /hc/queues/counts` is deprecated. New audit action: `UNDONE`.

- **Drive Test dashboard: equal KPI tiles, chart always cumulative over all months, readout in place of the hover card, simpler PIP card (UEP-04a).**
  - The four KPI tiles are equal in width and lower (the dense dashboard variant). On air's line reads "+N this month". Home's KPI strip is unchanged.
  - "On air vs DT done" always shows every month cumulatively. The period switch, its subtitle and the net-change row under the chart are removed.
  - A readout beside the chart key shows the latest month, or the hovered or focused one, in place of the floating hover card.
  - PIP this month drops the pace and approval note (and the Monthly plan link). The bar and its "Today" tick stay. The month is bold in the PIP this month and What moved headers.

- **Removed the Action Center; Home shows each user's pending work. Fix queue moved to the Drive test app and restyled (UEP-05).**
  - `/action-center` (with or without `?view=`) and `/notifications` redirect to `/home`. The header bell links to Home; the account menu's Action Center item is gone; Home's KPI tiles are static figures.
  - The *My work* app is removed. Fix queue (`/my-fix-queue`) is in the Drive test app, and a category owner's Drive test rail shows only Fix queue.
  - API: `GET /action-center`, `/action-center/summary`, `/action-center/board` and `/action-center/owners` are removed (404). `/admin/action-sla` and `/me/notifications` are unchanged and now live in `api/work_queues.py` (tag `work-queues`).
  - The queue services still feed Home, the rail counts, the daily digest (which now links to Home) and the Admin SLA settings.
  - `ACTION_CENTER_ROLES` / `hasActionCenter` are renamed `WORK_ROLES` / `hasWorkQueues`.

- **Drive Test dashboard refresh (UEP-04):** the dashboard now matches Home, with the same figures, drill-throughs and API calls.
  - Dashboard is the first page of the Drive test app.
  - Cards have white headers with a 28px app tile.
  - The KPI strip is shared with Home: three tiles with 12-month sparklines, the "% of on air" in the change line, and Pending by status as the fourth tile.
  - "Where this is going" is renamed **"On air vs DT done"**. It gains keyboard reading (← → Home End), a tooltip that defaults to the latest month, and a "View as table" toggle.
  - PIP this month reads Plan · Assigned · Achieved · Remaining. The pace tick is labelled "Today", and "N behind pace" replaces the green Ahead/Behind pill.
  - What moved is four rows. Breakdown bars have column captions.
  - The tables have sticky headers, and the province table says when no province matches the search.
  - New empty-province state, and KPI skeletons at their final size.
  - Nothing on the page is green, and no chart uses teal.

## UEP Home: Microsoft 365 redesign

Home restyled to Fluent 2 (light only), and its numbers made to reconcile.
Design and rules: `docs/design/uep-home.md` §0.

* **Totals are the cards.** Every headline figure and app badge is summed
  from the tickets Home returns; badges carry their parts for a tooltip
  ("HC assignment 224 + HC review 6").
* **Acceptance is two rows for everyone:** Pending ICT and Pending CRA
  villages (the acceptance universe, one per site, site type and village
  code), scoped by role and labelled "All project", "Your regions" or "Your
  sites". The detailed acceptance queues stay on the Action Center.
* **Regional Managers get Home** from the sidebar (they still land on Roles
  Performance), without "Done today".
* **14-day trends** under each KPI, from the daily snapshot; missing days are
  gaps. Change badges compare with last week (Done: with yesterday).
* **No Up next**, and no status dots or bars: status is a red "late" or
  orange "due soon" tag, and every card has the same neutral button.
* **Look:** neutral page, white cards, gradient area tiles, two-tone icons,
  sentence-case app labels, the Shamsi date in Persian digits. The Action
  Center left the Apps list; the KPI figures open it, and Overdue opens
  `/action-center?view=overdue`.
* **Migration** `d4b6f8a1c357`: `action_daily_snapshot.due_soon` (nullable,
  additive). The snapshot job now also covers Regional Managers and Home's
  own queues; the email digest is unchanged.
* `GET /home/summary` adds `shamsi_date`, `trends`,
  `totals.due_soon_week_delta`, per-ticket `unit` and `owners_total`, and
  per-group `scope_label`; `app_badges` becomes `{count, parts}`; `up_next`
  is removed.

## UEP Home

A new landing page for PM, Coordinator, Contractor and problem owners
(`/home`), replacing the Action Center as where `/` lands for them. Design
and rules: `docs/design/uep-home.md`.

* **One glance.** How much is waiting on you, how much is overdue or due
  within 3 days, what you finished today against yesterday, and the change
  since last week (from the daily snapshot; no chip when there is none).
* **Three cards.** Drive test (health check and drive test queues),
  Acceptance (ICT and CRA) and Plans. Each queue is a row with its count, a
  late or due-soon tag in words, one dot per item (a bar above 30 items),
  who holds the items, and how old the oldest is.
* **One thing next.** The queue with the most late items (then the oldest,
  then the most items) is marked Up next, and its card holds the page's only
  primary button, "Start with …". The server decides, so every reader of
  "next" agrees.
* **The month's plan.** The running Shamsi month's drive-test plan as one
  dot per planned site, filled as delivered.
* **Apps.** Every screen this role can open, grouped as Rollout, Insights
  and Programme office, with a count where something is waiting. The list
  and its visibility are the sidebar's own (`lib/nav.js`).
* **The Action Center stays** at `/action-center`, one link away. Regional
  Manager, Viewer and Admin land where they did.
* `GET /home/summary` serves the page in one request; `GET
  /action-center/board` is unchanged. No migration.

## Sign-in refinements

The sign-in screen, brought closer to Microsoft, Okta and Google.

* **Quieter look.** The brand panel is solid cobalt with the product's name
  only (no rings, no tagline). The form opens with the mark and "Sign in to
  UEP", with no helper sentence. Links stand on their own without underlines
  (underlined on hover and focus). The footer keeps only Privacy and
  Accessibility.
* **One route to help.** "Can't sign in?" beside the Password label opens the
  administrator request; it replaces "Forgot your password?", the footer
  mail address and the captcha's separate unlock link. It is also the
  security check's non-puzzle alternative (WCAG 3.3.8).
* **Errors as one line.** A refusal shows one red line under the password
  and focus moves to the field to fix (the first empty field, or the
  cleared password) instead of a boxed summary. The line is a live region,
  so screen readers still hear it.
* **Compact security check.** One row: "4 + 7 =", the answer, and a refresh
  icon. Still only after 2 failures or when the server asks.
* **Back to where you were.** Anyone sent to sign-in from a page (a
  signed-out link, or a session that expired mid-task) returns to that page
  afterwards. The page travels as `?next=` and is followed only when it is a
  path on this site (`lib/returnTo.js`).
* **Remember my username.** An opt-in checkbox, off by default because
  contractors share laptops. A remembered name is pre-filled and the cursor
  starts on the password. Only the username is stored; sign-out leaves it.
* **Left-to-right fields.** Username, password, security check and the help
  form's identifier are `dir="ltr"`, so a Farsi keyboard cannot flip them.
* The skip link is shown only on the sign-in view, where its target exists
  (it failed axe on the help views). `--signin-ring` is gone.

## Action Center → Task Board

The ticket board is replaced by an open task board (approved design "Action
Center Final").

* **One sentence, not figures.** The PageBar says "N items waiting on you, M
  overdue", with when it was last updated and a Refresh button. Tabs: All
  tasks and Overdue ("M late"), which keeps only queues with something late.
* **A step rail** pinned under the PageBar draws the lifecycle once: Health
  Check → Drive Test → ICT acceptance → CRA acceptance → Accepted, with
  Plans & Data alongside. Every role sees all five steps.
* **Minimal cards:** the count, "N overdue" in words when something is late,
  the action verb first, and the oldest item's age. Sorted most overdue,
  then oldest. The whole card is one link.
* **Verb-first queue names** in the registry ("Assign sites", "Review HC
  results", "File villages", …); the digest and the SLA screen use them too.
* **Keyboard:** arrow keys between cards, O for Overdue, and a "Skip to
  tasks" link.
* **Layout:** the board may scroll in the page body; no column scrolls by
  itself. Loading keeps the final layout; the error and all-caught-up states
  are Cobalt banners.
* Cobalt gains amendments D–G (open columns, one summary sentence, card
  hover, step rail). The ticket-only tokens (`--fs-board-total`,
  `--fs-ticket-count`, `--shadow-ticket`, the stage tints and lines) are
  gone.

## Sign-in redesign

The login screen is now a cobalt brand panel beside the form (the panel gives
way to a small brand row below 900px), built to WCAG 2.2 AA and NIST SP
800-63B.

* **Security check only after repeated failures.** The server asks for the
  captcha once a username or address has 2 recent failed sign-ins
  (`login_captcha_after_failures`), answering 400 with `X-Captcha-Required`
  until it is solved. It does this for usernames that don't exist too, so the
  400 doesn't reveal which accounts are real. Lockout is unchanged. The check
  accepts Persian and Arabic digits and links to an administrator for anyone
  who can't complete it.
* **Errors:** a focused error summary whose entries jump to the field, inline
  messages above each input, and one generic "The username or password is
  incorrect". Lockout and suspension messages come from the server.
* **Forms:** visible labels, no placeholders, paste allowed, a text
  Show/Hide button in the tab order, Caps Lock in a live status region, and
  focus moved to each view's heading on every view change.
* **Motion:** four rings expand once and stop by 4.9s. With reduced motion
  they are hidden.
* The privacy notice and accessibility statement links are placeholders
  (`PRIVACY_NOTICE_URL`, `ACCESSIBILITY_STATEMENT_URL` in `Login.jsx`) until
  those documents exist.

## Performance → Roles Performance, rebuilt

The KPI & Performance page is replaced by five tabs at `/reports/kpi/…`. The
sidebar keeps its one item, and `/reports/kpi` (and any old bookmark) opens
the role's own first tab.

| Role | Tabs | Lands on |
|---|---|---|
| PM, Viewer | Month · Area · Performance · Compare · Map | Month |
| Regional manager, coordinator, contractor | My area · My performance · Map | My area |

* **Month:** this month so far against last month up to the same day, in four
  cards (project delivery, acceptance, full config, problematic). Each row is
  shown as blocks, or as a ranked line of owners per coordinator, contractor
  or regional manager.
* **Area:** today's standing, with six cards, a breakdown by province, CRA
  region or contractor, and the open work, each linking to Lifecycle Gaps.
* **Performance:** result tiles against the national rate and the role
  average, delivered per month, activity in UEP and three median response
  times.
* **Compare:** owners of one kind, ranked. Low-sample owners are "Not
  compared" and listed last. Speed ranks contractors and coordinators by
  median days.
* **Map:** the Lifecycle Gaps coverage map, unchanged.

Rule changes:

* **Viewer (general manager) is a read-only PM.** Viewer reads Roles
  Performance and Lifecycle Gaps for any scope and may download Excel. Every
  write route still refuses Viewer.
* **The "never rank people" rule is retired.** PM and Viewer may rank owners;
  everyone else still sees only their own scope.
* **Credit follows ownership at the time**: a province handed over mid-month
  credits each owner with their own days.
* **Before Mehr 1405, approvals, full config and problematic flows read "Not
  recorded"**, never 0.

New endpoints: `GET /kpi/month`, `/kpi/area`, `/kpi/performance`,
`/kpi/compare` and their `.xlsx` exports. `GET /kpi/lenses` gains provinces,
past owners and province labels (docs/design/roles-performance-api.md). User
guide: docs/user-guide/roles-performance/.

**Deprecated, removed next release:** `GET /kpi/summary`, `/kpi/contractors`,
`/kpi/export.xlsx`, `/kpi/export.pdf`.

**Deploy note:** migration `c2e8f4a6b913` adds `lifecycle_status_history`
(additive). The first CPM import after deploy fills it and marks those rows
`backfilled`. It is the fallback on-air date where CPM carries no launch date.
The brief's `performance_event` table is **not** created: activity is read
from `acceptance_submissions`, which already is that log (ARCHITECTURE.md
5b). The CPM data wipe now also empties `lifecycle_status_history`.

## Action Center → Ticket Board

The Action Center is one screen answering "what is pending for me, across the
lifecycle, and how late is it?": one column per stage (Health Check, Drive
Test, ICT, CRA, Plans & Data), one equal-size ticket per queue with its count,
the oldest item's Shamsi date and how many are overdue. A ticket opens the
queue screen holding exactly the items it counted.

* **Who gets it:** PM, Coordinator, Contractor and problem owners, each
  landing on it. Regional Manager lands on KPI & Performance and Viewer on the
  Drive Test dashboard; the board answers them (and Admin) 403.
* **One queue registry** (`services/action_queues`): every queue defined once,
  each reading the list function behind its own screen. The board, the
  per-owner breakdown, the daily snapshot and the digest all read it.
* **SLA:** 14 days per queue by default, changed in Admin → Action SLA with no
  deploy. Fixes follow their category's SLA; the monthly plan its deadline.
  Undated items, and anything from before tracking began, start at 1 Mehr 1405.
* **Daily email digest:** `python -m app.jobs.daily_digest`, run by cron.
  Snapshots every board daily, emails Saturday to Wednesday, at most once per
  user per day, failures logged and retried. Each user can turn it off from
  their account menu. The platform's first outgoing mail.
* **"Mark as sent to ICT / CRA"** in My Work records the request letter, and
  a new staff tab, **With authority**, lists what is waiting on an answer —
  the PM's "Follow up with ICT / CRA" ticket.
* The HC Pool opens on a state from the URL (`?state=ready`) and My Drive
  Tests on a row status (`?status=sent_back`), so the tickets can link to
  exactly what they counted.

New endpoints: `GET /action-center/board`, `GET /action-center/owners`,
`GET`/`PUT /admin/action-sla`, `GET`/`PUT /me/notifications`,
`POST /acceptance/authority-requests`. `GET /action-center/summary` is
deprecated. Migration `a1c3e5f7b902` adds `action_queue_sla`,
`action_daily_snapshot`, `digest_log`, `acceptance_authority_requests` and
`users.email_digest_enabled`.

## Acceptance → My Work, rebuilt

My Work is a one-screen workspace (1440×900 and 1280×800, the page never
scrolls): the village list on the left, what CPM requested for the focused
village, then its ICT and CRA side by side, each filed, sent and checked on
its own. Ticking two or more villages files one letter for all of them.

* **Who is listed:** villages, never sites, that are DT done, on air, هدف and
  not yet approved by both authorities. A dashboard figure opens the
  dashboard's own universe instead (`scope=universe`).
* **Tabs:** Your move · New letter needed · Returned · Not filed · With
  coordinator for a contractor; To check · Not filed · New letter needed ·
  Returned · All for a coordinator or PM. The counts, the totals in the page
  header and the sidebar badge come from the same query as the list.
* **Re-filing after a partial rejection** claims only the refused
  technologies; the approved ones carry over with their original date.
* **A coordinator's or PM's saved letter is recorded decided at once**,
  reviewed by them, and audited as such. Confirming a contractor's filing is
  unchanged, and nobody confirms their own.
* **Confirm all on this letter** decides every filed village on the same
  letter in one go. Return needs a reason.
* **Undo** for six seconds after every send or decision: nothing is sent
  until then.
* Letter numbers and dates are shown in Persian digits and stored in Latin.

New endpoints: `GET /acceptance/my-work`, `GET /acceptance/villages/{id}/suggestions`,
`POST /acceptance/villages/resolve`, `POST /acceptance/scans`,
`POST /acceptance/letters`, `POST /acceptance/letters/review`
(docs/design/my-work-api.md). `GET /acceptance/villages/{id}` gains the new
fields beside its old ones.

**Deprecated, removed next release:** `GET /acceptance/villages`,
`/villages/bucket-counts`, `POST /villages/{id}/submissions`,
`/submissions/bulk`, and the per-submission update, withdraw, review and
evidence routes. They answer with `Deprecation: true`.

**Deploy note:** migration `b7d3e5a1c826` replaces the index on
`acceptance_submissions (village_id, authority)` with one on
`(village_id, authority, round_no)`. No data changes.

## Mojri import matches on site and village codes; "2G" in the 2G column reads registered

After a Mojri import, **Lifecycle Gaps** showed every approved village as "Not
in Mojri". Two causes, either enough on its own:

* the importer matched each row on the internal village id, which nobody
  filling the file can know. The team's file holds CPM village codes, so rows
  matched nothing — or matched an unrelated village whose id equalled the code.
  Rows are now matched on **site_code, site_type and village_code**; the
  template carries those three plus `village_name`, and no internal id. The old
  `site_id` / `village_id` headers are still read, as codes, for one transition;
* a technology marked by writing its own name ("2G" in the 2G column), the CPM
  convention, read as "needs a look". The rule now lives in the shared token
  vocabulary, so the CPM and Mojri importers read a cell the same way.

The preview now says **"Matched X of Y rows"**, turns red below 90%, and
Confirm is refused when nothing matched. Each Mojri tile on Lifecycle Gaps
shows its split: in Mojri · needs a look · missing.

**Deploy note:** migration `e9a4c7b2d153` deletes every Mojri tracker status
(each was matched on the wrong key; the import-run history is kept). **The PM
re-uploads the current Mojri file once after deploy.**

## Erase CPM data after a Mojri import; the Mojri card compares every approved village

**Admin → Erase all CPM data** failed ("Erase failed") on any database that had
ever had a Mojri tracker import: `mojri_tracker_status` references `villages`
and was never deleted, so the village delete failed its foreign-key check and
the whole wipe rolled back. The wipe now also erases Mojri tracker statuses and
import runs (and drive-test evidence, explicitly). Every wiped table is listed
once in `data_wipe.WIPE_ORDER`, and a test walks the schema so a new table
that references CPM data can no longer be forgotten.

**Lifecycle Gaps → ICT vs CRA vs Mojri tracker** now compares **every** village
ICT or CRA approved (CPM and in-app, on air or not, drive test done or not)
with Mojri's tracker. It used to count on-air, drive-tested villages only,
while the Mojri template lists every approved village, so approved villages
off air were in the uploaded file but never counted on the page. The template
and the card now share one definition, and a test holds them equal. The
template now lists هدف villages only, like every other report. Cards 1 and 2
are unchanged. The Mojri import still never writes acceptance data.

## Acceptance Dashboard redesign; ICT and CRA plan streams

**Acceptance → Dashboard** is rebuilt around one question per card: *am I on
plan month by month, and what happened in a given month?* It now has one tab
per stream (Village = fully accepted, ICT, CRA), each with a KPI band, a
progress chart against the **Internal PIP** and the **Contractor PIP** (Monthly
bars or Cumulative lines), and a month panel with the two plans as rings.
It is one screen at 1440×900, and a new read, `GET /acceptance/progress`,
feeds the chart and the panel for all three streams at once.

**Monthly Plan** gains two plan streams, **ICT** and **CRA**, beside DT and
Acceptance: the PM sets an Internal PIP for each, and contractors file, and
revise, an ICT and a CRA PIP through the same flow. "MTN internal target" is
now called **Internal PIP** everywhere on screen.

### Removed, and why

One question per card; per-owner and per-contractor detail lives in Roles
Performance, not here. So the dashboard no longer has:

- the approval-flow Sankey;
- the monthly velocity chart;
- the ICT and CRA mini approval charts;
- the ICT vs CRA comparison;
- the remaining-split strip, and any breakdown of Village *Remaining*;
- the per-chart contractor filter (the page-wide scope picker replaces it);
- the on-air permanent / temporary split;
- "Not tested yet", and "ICT and CRA both approved, +N this month".

`GET /acceptance/trends`, which only the old charts read, is kept but marked
deprecated.
