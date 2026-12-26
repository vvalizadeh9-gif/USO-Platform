"""Column index map for the CPM Excel file.

Header row is the 3rd row (index 2). Indices are 0-based positions.
Keeping this in one constant means a future CPM layout change is a
single-file edit (maintainability).
"""

import re
import functools

# ----- Master block (A..AT) : refreshed monthly by import -----
COL = {
    "village_code": 2,          # کد آبادی
    "province": 3,              # استان
    "county": 4,                # شهرستان
    "district": 5,              # بخش
    "rural_district": 6,        # دهستان
    "village_name": 7,          # آبادی
    "households": 8,            # خانوار
    "population": 9,            # جمعیت
    "village_lat": 10,
    "village_lng": 11,
    "site_code": 12,            # کد سایت ایرانسل
    "temp_site_code": 13,       # کدسایت موقت
    "site_lat": 14,
    "site_lng": 15,
    "referral_letter": 16,      # شماره نامه ارجاع
    "referral_date_shamsi": 17,
    "referral_date_greg": 18,
    "site_type": 19,            # نوع سایت
    "requested_tech": 20,       # تکنولوژی درخواستی
    "deployed_tech": 21,        # تکنولوژی راه اندازی شده
    "launch_date_shamsi": 22,
    "last_stage": 23,           # آخرین مرحله انجام شده (on-air status: طراحی / راه_اندازی_موقت / راه_اندازی_دائم)
    "project_name": 25,         # نام پروژه اجرایی سایت
    "pm_name": 26,              # مدیر پروژه
    "launch_date_greg": 27,
    "region": 28,               # منطقه
    "target_flag": 29,          # هدف/ اقماری
    "overall_project": 30,      # پروژه کلی
    "site_contractor": 31,      # پیمانکار اجرایی سایت
    "monthly_plan": 33,         # پلن ماهیانه
    "equipment_type": 34,       # نوع تجهیزات
    "operator": 37,             # اپراتور
    "power_status": 38,         # Power Status
    "dt_contractor": 41,        # پیمانکار درایوتست
}

# ----- Execution block (AV..BQ) -----
# Boundary: A..AU = monthly master (AU 'Distance' is the last master col).
# AV onward = Drive Test Project + Acceptance.
#   * DT block (AV..AZ) is seeded ONCE and then app-owned.
#   * ICT/CRA acceptance columns (below) are re-applied on EVERY import so
#     approvals can be maintained by editing the CPM file — blank cells are
#     ignored, so an empty cell never downgrades an existing approval.
COL_HISTORY = {
    "dt_sc": 47,               # AV: DT SC — authoritative Drive Test contractor
    "dt_status": 48,            # AW: DT Status (Done|Problematic|blank)
    "dt_problem_category": 49,  # AX
    "dt_assignment": 50,        # AY
    "dt_date": 51,              # AZ: DT Date (Gregorian)
    "ict_status": 52,
    "ict_2g": 54,               # BC: ICT 2G status
    "ict_3g": 55,               # BD: ICT 3G status
    "ict_4g": 56,               # BE: ICT 4G status
    "ict_comment": 57,
    "ict_letter_date": 58,
    "ict_letter_number": 59,
    "cra_status": 60,
    "cra_2g": 62,
    "cra_3g": 63,
    "cra_4g": 64,
    "cra_comment": 65,
    "cra_letter_date": 66,
    "cra_letter_number": 67,
}

#: The header of every column UEP reads, for the empty CPM template.
HEADERS = {
    "village_code": "کد آبادی",
    "province": "استان",
    "county": "شهرستان",
    "district": "بخش",
    "rural_district": "دهستان",
    "village_name": "آبادی",
    "households": "خانوار",
    "population": "جمعیت",
    "village_lat": "عرض جغرافیایی آبادی",
    "village_lng": "طول جغرافیایی آبادی",
    "site_code": "کد سایت ایرانسل",
    "temp_site_code": "کدسایت موقت",
    "site_lat": "عرض جغرافیایی سایت",
    "site_lng": "طول جغرافیایی سایت",
    "referral_letter": "شماره نامه ارجاع",
    "referral_date_shamsi": "تاریخ نامه ارجاع",
    "referral_date_greg": "تاریخ میلادی ارجاع",
    "site_type": "نوع سایت",
    "requested_tech": "تکنولوژی درخواستی",
    "deployed_tech": "تکنولوژی راه اندازی شده",
    "launch_date_shamsi": "تاریخ راه اندازی",
    "last_stage": "آخرین مرحله انجام شده",
    "project_name": "نام پروژه اجرایی سایت",
    "pm_name": "مدیر پروژه",
    "launch_date_greg": "تاریخ میلادی راه اندازی",
    "region": "منطقه",
    "target_flag": "هدف/ اقماری",
    "overall_project": "پروژه کلی",
    "site_contractor": "پیمانکار اجرایی سایت",
    "monthly_plan": "پلن ماهیانه",
    "equipment_type": "نوع تجهیزات",
    "operator": "اپراتور",
    "power_status": "Power Status",
    "dt_contractor": "پیمانکار درایوتست",
    "dt_sc": "DT SC",
    "dt_status": "DT Status",
    "dt_problem_category": "DT Problem Category",
    "dt_assignment": "DT Assignment",
    "dt_date": "DT Date",
    "ict_status": "ICT Status",
    "ict_2g": "ICT 2G",
    "ict_3g": "ICT 3G",
    "ict_4g": "ICT 4G",
    "ict_comment": "ICT Comment",
    "ict_letter_date": "ICT Letter Date",
    "ict_letter_number": "ICT Letter Number",
    "cra_status": "CRA Status",
    "cra_2g": "CRA 2G",
    "cra_3g": "CRA 3G",
    "cra_4g": "CRA 4G",
    "cra_comment": "CRA Comment",
    "cra_letter_date": "CRA Letter Date",
    "cra_letter_number": "CRA Letter Number",
}

# Master fields that are diff-checked on monthly re-import.
DIFF_FIELDS = [
    "province",
    "site_type",
    "requested_tech",
    "deployed_tech",
    "project_name",
    "pm_name",
    "region",
    "power_status",
    "operator",
    "monthly_plan",
]

HEADER_ROW = 2  # 0-based (3rd row)
SHEET_NAME = "CPM"

# Junk placeholders treated as empty.
EMPTY_TOKENS = {"---", "#REF!", "", "nan", "None", "NaN"}


def clean(value: object) -> str | None:
    """Normalise a raw cell value; treat junk tokens as None."""
    if value is None:
        return None
    text = str(value).strip()
    if text in EMPTY_TOKENS:
        return None
    return text


# ----- Planned villages with no site yet (column M: "No Site ID") -----
#: What CPM writes until a site has its ID. It is not an ID: each of these
#: villages is its own site, coded as CPM's own column B does.
NO_SITE_ID = "No Site ID"


def is_unnumbered(site_code: str | None) -> bool:
    """A site CPM has not given an ID yet, shared or per village."""
    return " ".join((site_code or "").split()).lower().startswith(NO_SITE_ID.lower())


def is_shared_unnumbered(site_code: str | None) -> bool:
    """The one "No Site ID" site older imports made for all of them."""
    return " ".join((site_code or "").split()).lower() == NO_SITE_ID.lower()


def own_site_code(site_code: str, village_code: object) -> str:
    """The code a row's site is stored under: its ID, or for a village with
    no site yet "No Site ID-<village code>"."""
    village = clean(village_code)
    if village is None or not is_shared_unnumbered(site_code):
        return site_code
    return f"{NO_SITE_ID}-{village}"


# The only classification that is imported, and the only one the Acceptance
# dashboard counts — one gate, used in both places. Every other value in the
# column is ignored on import; the row is counted and dropped:
#
#     اقماری
#     اقماری جهت بررسی پوشش
#     اقماری (Removed Verbally)
#     هدف (Verbally)
#     هدف (Removed Verbally)
#
# The two "(…Verbally)" هدف variants used to be stored but were already
# excluded from every KPI, so they only inflated village counts and skewed
# village-quantity change requests. They are now dropped at the door.
TARGET_PURE = "هدف"


def is_pure_target(value: object) -> bool:
    """Return True only for the exact هدف classification — the import gate.

    Tolerant of Persian letter-form / zero-width / whitespace differences via
    ``normalize_persian`` so a plain هدف still matches regardless of how it was
    typed, while any parenthetical suffix ("(Verbally)" etc.) fails the match.
    """
    try:
        return _is_pure_target_cached(value)
    except TypeError:  # an unhashable cell value; never seen, but not an error
        return _is_pure_target(value)


def _is_pure_target(value: object) -> bool:
    norm = normalize_persian(clean(value))
    return norm is not None and norm == normalize_persian(TARGET_PURE)


# The column holds a handful of distinct values, and the Acceptance dashboard
# asks about every village on every load -- tens of thousands of times for the
# same few strings. Remembering the answer per value skips the normalising.
_is_pure_target_cached = functools.lru_cache(maxsize=1024)(_is_pure_target)


# ----- On-air status (column X: آخرین مرحله انجام شده) -----
# A work item is "on-air" when its last completed stage is temporary or
# permanent launch. Any other value (e.g. طراحی / design) is not on-air.
STAGE_TEMP_ONAIR = "راه_اندازی_موقت"
STAGE_PERM_ONAIR = "راه_اندازی_دائم"
ONAIR_STAGES = {STAGE_TEMP_ONAIR, STAGE_PERM_ONAIR}


def normalize_stage(value: object) -> str | None:
    """Normalise the last-stage cell, tolerating space/underscore variants."""
    text = clean(value)
    if text is None:
        return None
    # CPM sometimes uses spaces instead of underscores; unify them.
    return text.replace(" ", "_")


def is_onair_stage(value: object) -> bool:
    """Return True if the last-stage value counts as on-air."""
    return normalize_stage(value) in ONAIR_STAGES


# ----- Drive Test status (column AW: DT Status) -----
# The AW column carries Done / Problematic / Ongoing (or blank). These are
# seeded once on the first import and then owned by the app.
DT_STATUS_DONE = "Done"
DT_STATUS_ONGOING = "Ongoing"
DT_STATUS_PROBLEMATIC = "Problematic"
# Statuses that mean the site should NOT appear in the health-check pool.
#
# Done only. A finished drive test is the one outcome that takes a site out
# of the pool for good; everything else on-air still needs a health check at
# some point and so is still counted there. ``Ongoing`` used to be excluded
# as well, on the reading that a site already with a drive-test contractor
# was somebody else's problem -- which made the pool quantity smaller than
# the thing it claims to count, "on-air sites whose drive test is not done",
# by however many sites the last import marked Ongoing.
DT_STATUS_EXCLUDED_FROM_HC = {DT_STATUS_DONE}


def normalize_dt_status(value: object) -> str | None:
    """Canonicalise a DT status cell to Done | Ongoing | Problematic | None.

    Tolerant of case/whitespace so 'done', ' Ongoing ', etc. all resolve.
    """
    text = clean(value)
    if text is None:
        return None
    low = text.strip().lower()
    if low == "done":
        return DT_STATUS_DONE
    if low == "ongoing":
        return DT_STATUS_ONGOING
    if low == "problematic":
        return DT_STATUS_PROBLEMATIC
    # "Problematical" is a misspelling that appears in real CPM issues (e.g.
    # the June sheet, column AW) instead of "Problematic". Owner's decision:
    # treat it the same, rather than let a typo sweep those sites into
    # Not started.
    if low == "problematical":
        return DT_STATUS_PROBLEMATIC
    return text  # unknown — keep as-is rather than dropping data


#: CPM's DT SC (AV) says this when the site contractor did the drive test. It
#: is shown as typed, as the drive test contractor (UEP-70).
SITE_SC = "Site SC"


def cpm_label(text: str) -> str:
    """A CPM ICT / CRA Status cell as a category label: first letter capital,
    "Reject - X" read as "Reject · X" (UEP-70)."""
    label = text[:1].upper() + text[1:] if text.islower() else text
    return re.sub(r"\s+[-\u2013\u2014]\s+", " \u00b7 ", label)


def is_site_sc(value: object) -> bool:
    text = clean(value)
    return text is not None and " ".join(text.split()).lower() == SITE_SC.lower()


def is_status_word(value: object) -> bool:
    """True for a contractor cell that names no company: blank, a DT status
    (Done, Ongoing, Problematic and its misspelling) or "Site SC". The import
    never creates a contractor from one (UEP-14 §5.1)."""
    text = clean(value)
    if text is None:
        return True
    low = " ".join(text.split()).lower()
    if low == "site sc":
        return True
    return normalize_dt_status(text) in (DT_STATUS_DONE, DT_STATUS_ONGOING, DT_STATUS_PROBLEMATIC)


def is_site_key(value: object, site_code: str | None) -> bool:
    """True for a contractor cell that holds the row's own site ("YZ01",
    "YZ01-New Site"), not a company."""
    text, code = (clean(value) or "").lower(), (site_code or "").lower()
    return bool(code) and text.startswith(code) and not text[len(code):len(code) + 1].isalnum()


# ----- Provinces (column D: استان) -----
# Iran has exactly 31 provinces. We seed this canonical set and resolve every
# CPM استان cell to one of them (see province normalisation below), so the
# provinces table can never accumulate stray non-province values (a site code
# or work-item string that slipped into the column). "Grant province access"
# then always shows exactly these 31, never junk.
IRAN_PROVINCES = (
    "آذربایجان شرقی",
    "آذربایجان غربی",
    "اردبیل",
    "اصفهان",
    "البرز",
    "ایلام",
    "بوشهر",
    "تهران",
    "چهارمحال و بختیاری",
    "خراسان جنوبی",
    "خراسان رضوی",
    "خراسان شمالی",
    "خوزستان",
    "زنجان",
    "سمنان",
    "سیستان و بلوچستان",
    "فارس",
    "قزوین",
    "قم",
    "کردستان",
    "کرمان",
    "کرمانشاه",
    "کهگیلویه و بویراحمد",
    "گلستان",
    "گیلان",
    "لرستان",
    "مازندران",
    "مرکزی",
    "هرمزگان",
    "همدان",
    "یزد",
)


def normalize_persian(text: str | None) -> str | None:
    """Normalise Persian text for tolerant matching.

    Unifies Arabic vs Persian letter forms (ي→ی, ك→ک), strips zero-width
    non-joiner and other zero-width marks, collapses internal whitespace, and
    trims. This lets province spellings vary slightly across monthly files
    while still resolving to the same canonical province.
    """
    if text is None:
        return None
    t = str(text)
    # Arabic → Persian letter forms.
    t = t.replace("\u064a", "\u06cc").replace("\u0643", "\u06a9")
    # Remove zero-width characters (ZWNJ, ZWJ, ZWSP, BOM).
    for zw in ("\u200c", "\u200d", "\u200b", "\ufeff"):
        t = t.replace(zw, " ")
    t = " ".join(t.split())  # collapse whitespace + strip
    return t or None


# Canonical lookup: normalised name -> canonical display name.
CANONICAL_PROVINCE_BY_NORM = {
    normalize_persian(name): name for name in IRAN_PROVINCES
}


def canonical_province(value: object) -> str | None:
    """Resolve a raw استان cell to a canonical province name, or None.

    Returns None when the cell doesn't match any of the 31 provinces, so junk
    values never create a province row.
    """
    norm = normalize_persian(clean(value))
    if norm is None:
        return None
    return CANONICAL_PROVINCE_BY_NORM.get(norm)


# ----- Header sanity check -----
# COL/COL_HISTORY are positional: a CPM file that has drifted from this
# layout -- a column inserted or removed upstream of one of these -- is
# imported anyway, silently reading the wrong cell into every field from
# that point on. That is exactly the shape of bug that made the on-air chart
# read zero for weeks with no error anywhere: the import "succeeded" every
# month. This is not exhaustive -- just anchors spread across the columns
# this bug touched, tolerant-matched so a harmless header reword doesn't
# start crying wolf.
HEADER_KEYWORDS = {
    "site_code": "کد سایت",
    "site_type": "نوع سایت",
    "last_stage": "آخرین مرحله",
    "launch_date_shamsi": "راه اندازی",
    "launch_date_greg": "میلادی",
    "project_name": "نام پروژه",
    "pm_name": "مدیر پروژه",
}


def find_header_mismatches(header_row: list) -> list[str]:
    """Compare the header cells pandas actually read against the keyword
    each mapped column is expected to carry.

    Returns one human-readable description per mismatch, or an empty list
    when everything lines up. Never raises and never blocks an import on its
    own -- a false positive here must not brick a file that would otherwise
    import correctly; the caller logs whatever comes back so a real drift is
    visible instead of silent.
    """
    mismatches = []
    for field, keyword in HEADER_KEYWORDS.items():
        idx = COL[field]
        actual = header_row[idx] if idx < len(header_row) else None
        norm = normalize_persian(clean(actual))
        if norm is None or keyword not in norm:
            mismatches.append(
                f"{field} (expected at column index {idx}): header should contain "
                f"{keyword!r}, actually reads {actual!r}"
            )
    return mismatches


def locate_history(header_row: list) -> tuple[dict[str, int], list[str]]:
    """Where the AV..BQ block is in this workbook, and what to warn about.

    "DT Status" places the block and "DT SC" is found by its own header, so a
    column added before them no longer puts other values in the contractors.
    """
    # pandas names a repeated header "DT SC.1".
    names = [re.sub(r"\.\d+$", "", " ".join(str(h).split())).lower() for h in header_row]

    def find(field: str) -> int | None:
        name, idx = HEADERS[field].lower(), COL_HISTORY[field]
        if names[idx:idx + 1] == [name]:
            return idx
        return names.index(name) if name in names else None

    status, dt_sc = find("dt_status"), find("dt_sc")
    shift = 0 if status is None else status - COL_HISTORY["dt_status"]
    where = {field: idx + shift for field, idx in COL_HISTORY.items()}
    if dt_sc is None:
        return where, ['No column is named "DT SC": check the drive test contractors before you import.']
    where["dt_sc"] = dt_sc
    return where, []
