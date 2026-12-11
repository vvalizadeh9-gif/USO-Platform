"""Month book (UEP-48): every Shamsi month, frozen at its end, never
recalculated. See docs/design/insights.md, "Month book freeze rules".

* :mod:`compute` builds a month's report from the same services Month uses;
* :mod:`store` freezes, reads, notes and reopens months;
* :mod:`pdf` draws one month on one page.
"""
