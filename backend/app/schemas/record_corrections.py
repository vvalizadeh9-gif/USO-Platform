"""Correct record (UEP-110): what the panel sends, and what it gets back.

The panel reads ``services/record_corrections/read.py``'s payload as it is; its
shape is long and flat, and documented there.
"""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Text = Annotated[str, StringConstraints(max_length=500)]
Token = Annotated[str, StringConstraints(max_length=60_000)]


class FileEditsIn(BaseModel):
    #: Ids of files the panel showed, and tokens of uploaded ones.
    remove: list[int] = Field(default=[], max_length=200)
    add: list[Token] = Field(default=[], max_length=10)


class AnswerIn(BaseModel):
    """What ICT or CRA said of one village. Dates are Shamsi text."""

    techs: dict[str, Literal["Approved", "Rejected", "Waiting"]]
    no: Text = ""
    date: Text = ""
    category: Text = ""
    owner: Text = ""
    comment: Annotated[str, StringConstraints(max_length=4000)] = ""
    files: FileEditsIn = FileEditsIn()


class ReportIn(BaseModel):
    add: Token | None = None
    remove: bool = False


class _Change(BaseModel):
    site: int


class PlainChangeIn(_Change):
    part: Literal["dt", "site"]
    key: Text
    value: Text | list[Text]


class ReportChangeIn(_Change):
    part: Literal["report"]
    village: int
    value: ReportIn


class VillageChangeIn(_Change):
    part: Literal["village"]
    key: Text
    village: int
    value: Text


class AnswerChangeIn(_Change):
    part: Literal["ict", "cra"]
    village: int
    value: AnswerIn


ChangeIn = Annotated[
    PlainChangeIn | ReportChangeIn | VillageChangeIn | AnswerChangeIn, Field(discriminator="part")
]


class CorrectionIn(BaseModel):
    changes: list[ChangeIn] = Field(max_length=5000)
    reason: Annotated[str, StringConstraints(max_length=1000)]


class CorrectionSavedOut(BaseModel):
    sites: int


class HeldFileOut(BaseModel):
    token: str
    name: str
    size: int
