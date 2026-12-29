"""Correct record (UEP-110): a PM, or a coordinator in the own provinces, puts
any value of a site right, for one site or for many together.

    fields       the values that came from CPM: of the site, of its villages
    drive_test   DT contractor, assignment, result, date, problem
    answers      ICT and CRA: the result, the letter, the reason, the files
    reports      the SSV report of each village
    uploads      a file on its way: checked and held until the save
    read         what the panel shows
    save         one save: every change or none, the history, the audit log

It counts at once. The reason, the old and the new values stay in the site's
history, and the next CPM file does not undo a corrected value (``cpm_kept``).
"""
