"""Reading the monthly CPM workbook from its file: the one place that does it."""
import pandas as pd

from app.services import cpm_columns as C

#: calamine reads the sheet in a third of the time openpyxl takes (0.6 s against
#: 1.9 s on a 10,059-row file) with the same values, and it reads .xls too.
ENGINE = "calamine"


def read_sheet(source) -> pd.DataFrame:
    """The CPM sheet of one workbook; ``source`` is a path or a file-like object."""
    return pd.read_excel(source, sheet_name=C.SHEET_NAME, header=C.HEADER_ROW, engine=ENGINE)
