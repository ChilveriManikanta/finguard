"""Shared input schemas for the analyst and institution APIs."""
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

class Basic(BaseModel):
    model_config = ConfigDict(extra="forbid",strict=True,allow_inf_nan=False)


class Transaction(Basic):
    type: Literal["TRANSFER","CASH_OUT"]
    amount: float = Field(gt=0)
    oldbalanceOrg: float = Field(ge=0)
    posting: Literal["posted","unchanged","sender_only","custom"]
    hour_of_day: int|None=None
    oldbalanceDest: float|None=None
    newbalanceOrig: float|None=None
    newbalanceDest: float|None=None

class Applicant(Basic):
    income: float = Field(gt=0)
    payments: float = Field(ge=0)
    used_percent: float = Field(ge=0,le=200)
    age: int|None=None
    late_30_59: int|None=None
    late_60_89: int|None=None
    late_90: int|None=None
    open_lines: int|None=None
    real_estate_loans: int|None=None
    dependents: int|None=None
