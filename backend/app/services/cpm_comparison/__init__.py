"""A CPM file against the CPM file before it (UEP-113).

* ``sheet``: one workbook as sites and villages, with the values that are compared.
* ``compare``: two sheets, and what differs. No database.
* ``states``: what became of each difference in UEP.
* ``sites``: the changed sites by stage, with what waits for an answer.
* ``meaning``: what taking a change means for the site, in words.
* ``store``: writing it down, at the import and for the files kept before.
* ``report``: reading it back, for the page and its Excel file.

File against file, never file against UEP: a value that was corrected in UEP is
not a change of the CPM.
"""
