export const FRAUD_PRESETS = [
  { id: "legit", label: "Everyday cash-out", hint: "Balances reconcile",
    values: { type: "CASH_OUT", amount: 2400, oldbalanceOrg: 18500, newbalanceOrig: 16100, oldbalanceDest: 41000, newbalanceDest: 43400, hour_of_day: 14 } },
  { id: "suspicious", label: "Suspicious transfer", hint: "Sender never debited",
    values: { type: "TRANSFER", amount: 95064, oldbalanceOrg: 95064, newbalanceOrig: 95064, oldbalanceDest: 0, newbalanceDest: 0, hour_of_day: 2 } },
  { id: "drain", label: "Balance-draining fraud", hint: "Account emptied at 03:00",
    values: { type: "TRANSFER", amount: 181000, oldbalanceOrg: 181000, newbalanceOrig: 0, oldbalanceDest: 0, newbalanceDest: 0, hour_of_day: 3 } },
];
export const CREDIT_PRESETS = [
  { id: "low", label: "Established saver", hint: "Low utilisation, no late payments",
    values: { utilization: 0.08, age: 54, late_30_59: 0, debt_ratio: 0.18, income: 8200, open_lines: 9, late_90: 0, real_estate_loans: 1, late_60_89: 0, dependents: 1 } },
  { id: "mod", label: "Stretched but paying", hint: "Borderline: one late payment",
    values: { utilization: 0.62, age: 38, late_30_59: 1, debt_ratio: 0.5, income: 4200, open_lines: 7, late_90: 0, real_estate_loans: 1, late_60_89: 0, dependents: 2 } },
  { id: "high", label: "Maxed out, delinquent", hint: "Repeated late payments",
    values: { utilization: 1.05, age: 27, late_30_59: 2, debt_ratio: 0.9, income: 2600, open_lines: 11, late_90: 1, real_estate_loans: 0, late_60_89: 1, dependents: 3 } },
];
export const CREDIT_FIELDS = [
  { k: "utilization", label: "Credit utilisation", hint: "Balance ÷ limit on revolving lines (0.5 = 50%)", step: 0.01, min: 0 },
  { k: "debt_ratio", label: "Debt ratio", hint: "Monthly debt payments ÷ monthly income", step: 0.01, min: 0 },
  { k: "income", label: "Monthly income", hint: "Gross; leave blank if unknown (imputed)", step: 100, min: 0, optional: true },
  { k: "age", label: "Age", hint: "Years (19+)", step: 1, min: 19 },
  { k: "open_lines", label: "Open credit lines", hint: "Loans and cards currently open", step: 1, min: 0 },
  { k: "real_estate_loans", label: "Real-estate loans", hint: "Mortgages and home-equity lines", step: 1, min: 0 },
  { k: "late_30_59", label: "Times 30–59 days late", hint: "Past two years", step: 1, min: 0 },
  { k: "late_60_89", label: "Times 60–89 days late", hint: "Past two years", step: 1, min: 0 },
  { k: "late_90", label: "Times 90+ days late", hint: "Past two years", step: 1, min: 0 },
  { k: "dependents", label: "Dependents", hint: "Leave blank if unknown (imputed)", step: 1, min: 0, optional: true },
];
