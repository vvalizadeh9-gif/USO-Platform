"""What taking a change of a site means for its drive test, letters and counts,
in the words of the page (UEP-117). No database here."""
from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field


@dataclass(slots=True)
class Facts:
    """One changed site: what the CPM says of it, and how far it has come."""

    is_live: bool
    is_added: bool = False
    is_removed: bool = False
    #: It has a second type now, or another one in place of the old.
    is_second_type: bool = False
    is_new_type: bool = False
    got_id: bool = False
    #: Technologies that came, and that went.
    plus: Sequence[str] = ()
    minus: Sequence[str] = ()
    came: int = 0
    gone: int = 0
    #: The drive test is done; something went to ICT or CRA.
    is_tested: bool = False
    is_filed: bool = False
    #: Villages that came and no drive test covered.
    untested: int = 0


@dataclass(slots=True)
class Meaning:
    short: str = "Updated"
    effects: list[dict] = field(default_factory=list)
    can_retest: bool = False
    retest_why: str | None = None

    def add(self, icon: str, tone: str, text: str) -> None:
        self.effects.append({"icon": icon, "tone": tone, "text": text})


def listed(words: Sequence[str]) -> str:
    return "".join(words) if len(words) < 2 else f"{', '.join(words[:-1])} and {words[-1]}"


def counted(n: int, one: str) -> str:
    return f"{n} {one}{'' if n == 1 else 's'}"


def _before_on_air(f: Facts) -> Meaning:
    out = Meaning()
    if f.is_removed:
        out.short = "Removed, can be brought back"
        out.add("minus", "", "Removed from UEP. Its history is kept.")
    elif f.is_added:
        out.short = "Added"
        out.add("plus", "good", "Added to UEP with its villages")
    else:
        out.short = "Got its site ID" if f.got_id else "Updated"
        out.add("tick", "good", "UEP has the new values. Nothing was tested yet, so nothing is lost.")
    return out


def _leaves(f: Facts) -> Meaning:
    out = Meaning(short="Leaves UEP")
    out.add("minus", "bad", f"The site leaves UEP{' and the counts' if f.is_tested else ''}")
    out.add("history", "", "Its drive test, letters and results stay in the history")
    return out


def _arrives(f: Facts) -> Meaning:
    out = Meaning(short="Added")
    out.add("plus", "good", "Added to UEP with its villages")
    if f.is_second_type:
        out.add("car", "", "It needs its own drive test, ICT and CRA")
    return out


def _technologies(f: Facts, out: Meaning) -> None:
    if f.plus:
        if not f.is_tested:
            out.add("car", "", f"The drive test must cover {listed(f.plus)} too")
        if f.is_filed:
            out.add("letter", "wait", f"ICT and CRA must approve {listed(f.plus)}")
            out.add("tick", "good", f"The {listed(f.minus)} results stay in the history" if f.minus
                    else "Approvals of the other technologies stay")
    elif f.minus:
        rest = ". Its results stay in the history" if f.is_filed else ""
        out.add("minus", "", f"{listed(f.minus)} is not asked any more{rest}")


def _villages(f: Facts, out: Meaning) -> None:
    if f.came:
        if not f.is_tested:
            out.add("car", "", f"The drive test must cover {counted(f.came, 'more village')}")
        if f.is_filed:
            out.add("letter", "wait", f"ICT and CRA must approve {counted(f.came, 'new village')}")
            out.add("tick", "good", "Approvals of the other villages stay")
    if f.gone:
        out.add("minus", "bad" if f.is_filed else "",
                f"{counted(f.gone, 'village')} {'leaves' if f.gone == 1 else 'leave'} the counts")
        if f.is_filed:
            out.add("history", "", "Letters and results stay in the history")


def _short(f: Facts, can_retest: bool) -> str:
    if can_retest:
        return "Back to drive test"
    if not f.is_tested and (f.plus or f.came):
        return "More to drive test"
    if f.minus and not f.plus:
        return "Nothing to redo" if f.is_tested else "Less to drive test"
    if f.gone and not f.came:
        return "Approvals move to history" if f.is_filed else f"{counted(f.gone, 'village')} less to follow"
    return "Counts under the new type" if f.is_new_type else "Updated"


def meaning_of(f: Facts) -> Meaning:
    if f.is_removed:
        return _leaves(f) if f.is_live else _before_on_air(f)
    if not f.is_live:
        return _before_on_air(f)
    if f.is_added or f.is_second_type:
        return _arrives(f)
    out = Meaning()
    _technologies(f, out)
    _villages(f, out)
    if f.is_new_type:
        out.add("tick", "good", "Drive test, ICT and CRA stay with the site")
    if f.got_id:
        out.add("tick", "good", "The site has its own ID now")
    new = [*f.plus, *([counted(f.untested, "new village")] if f.untested else [])]
    out.can_retest = f.is_tested and bool(new)
    if out.can_retest:
        is_one = len(f.plus) + f.untested == 1
        out.retest_why = f"{listed(new)} {'was' if is_one else 'were'} not tested yet."
        if f.untested and not f.plus:
            out.retest_why += " The site stays drive tested, and only what is new is tested."
    out.short = "Got its site ID" if f.got_id and not new else _short(f, out.can_retest)
    return out
