from __future__ import annotations
from typing import Literal, Optional
from pydantic import BaseModel, Field, model_validator


class LoginIn(BaseModel):
    username: str
    password: str


class UserOut(BaseModel):
    id: int
    username: str
    full_name: str
    role: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class FraudIn(BaseModel):
    type: Literal["TRANSFER", "CASH_OUT"]
    amount: float = Field(ge=0)
    oldbalanceOrg: float = Field(ge=0)
    newbalanceOrig: float = Field(ge=0)
    oldbalanceDest: float = Field(ge=0)
    newbalanceDest: float = Field(ge=0)
    hour_of_day: Optional[int] = Field(default=None, ge=0, le=23)
    step: Optional[int] = Field(default=None, ge=1, le=744, description="PaySim hour step; hour_of_day = step % 24")
    threshold: Optional[float] = Field(default=None, gt=0, lt=1, description="Override block threshold")
    save: bool = True

    @model_validator(mode="after")
    def _hour(self):
        if self.hour_of_day is None:
            self.hour_of_day = (self.step % 24) if self.step else 12
        return self


class CreditIn(BaseModel):
    utilization: float = Field(ge=0, description="Revolving utilisation of unsecured lines (clipped at 2.0)")
    age: int = Field(gt=18, le=110)
    late_30_59: int = Field(ge=0, le=98, default=0)
    debt_ratio: float = Field(ge=0)
    income: Optional[float] = Field(default=None, ge=0, description="Monthly income; blank = imputed")
    open_lines: int = Field(ge=0, le=80)
    late_90: int = Field(ge=0, le=98, default=0)
    real_estate_loans: int = Field(ge=0, le=60, default=0)
    late_60_89: int = Field(ge=0, le=98, default=0)
    dependents: Optional[int] = Field(default=None, ge=0, le=20)
    save: bool = True
    with_counterfactuals: bool = True


class Contribution(BaseModel):
    feature: str
    label: str
    value: float
    shap: float
    lime: Optional[float] = None


class PredictionOut(BaseModel):
    id: Optional[int] = None
    kind: str
    probability: float
    raw_probability: float
    decision: str
    risk_level: str
    score: Optional[int] = None
    threshold: float
    thresholds: dict
    base_value: float
    contributions: list[Contribution]
    narrative: str
    reason_codes: Optional[list[dict]] = None
    counterfactuals: Optional[list[dict]] = None
    model_version: str
    created_at: Optional[str] = None


class ExplanationIn(BaseModel):
    prediction_id: Optional[int] = None
    kind: Optional[Literal["fraud", "credit"]] = None
    inputs: Optional[dict] = None

    @model_validator(mode="after")
    def _one(self):
        if self.prediction_id is None and not (self.kind and self.inputs):
            raise ValueError("Provide prediction_id, or kind + inputs")
        return self
