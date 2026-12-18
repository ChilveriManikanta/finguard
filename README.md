# FinGuard: Explainable AI for Fraud Detection and Credit Scoring

Monorepo: `ml/` (training, evaluation, fairness, XAI tests) · `backend/` (FastAPI + SQLAlchemy) · `frontend/` (React + Vite).
Trained artifacts are already in `ml/artifacts/`, so you can run the app without retraining.

## 1. Run it (3 terminals)

```bash
# one-time: Python deps (3.10+)
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r backend/requirements.txt

# Terminal 1 - API  (SQLite by default; creates backend/finguard.db and demo users)
cd backend
python seed_demo.py                 # optional: 60 sample predictions for the dashboard
uvicorn app.main:app --reload --port 8000        # docs at http://localhost:8000/docs

# Terminal 2 - frontend
cd frontend && npm install && npm run dev        # http://localhost:5173
```
For local development, sign in with **analyst / analyst123** (or admin / admin123). These are development-only credentials; do not use them in a deployed environment. If the API is not running the UI switches to a clearly labelled **demo mode**.

### PostgreSQL instead of SQLite
```bash
# Local development database; its port is bound to localhost.
docker compose up -d db
export DATABASE_URL=postgresql+asyncpg://finguard:finguard@localhost:5432/finguard   # Windows: set DATABASE_URL=...
uvicorn app.main:app --port 8000      # tables are created automatically; backend/db/schema.sql is the same DDL
```
For production, set `FINGUARD_ENV=production`, a random `FINGUARD_SECRET` of at least 32 characters, and unique `FINGUARD_ANALYST_PASSWORD` and `FINGUARD_ADMIN_PASSWORD` values of at least 12 characters each. The API refuses to start if any are missing or too short. On startup, it replaces the seeded demo passwords if they are still in use. Set `FINGUARD_CORS` to the deployed frontend origin. `FINGUARD_TOKEN_MINUTES` is optional.

## 2. Retrain the models
```bash
# credit: ml/data/raw/cs-training.csv is already present if you copied it
# fraud : put PaySim's paysim.csv in ml/data/raw/   (Kaggle: "Synthetic Financial Datasets For Fraud Detection";
#         if you downloaded archive.zip, unzip it there)
python -m ml.train_all          # credit -> fraud -> SHAP/LIME evaluation (~2 min on 1 CPU, ~3 GB RAM)
# or individually: python -m ml.train_credit | ml.train_fraud | ml.evaluate_xai
python backend/test_api.py      # end-to-end API smoke test
```
Run from the repo root so pickles resolve as `ml.*`. After retraining, refresh the offline snapshot used by demo mode
(`frontend/src/lib/snapshot.json`) by re-running the small export snippet in `ml/README_snapshot.txt`, or just leave it.

## 3. Method (what was built, and how leakage is avoided)
| Step | Fraud (PaySim) | Credit (Give Me Some Credit) |
|---|---|---|
| Rows | `TRANSFER` + `CASH_OUT` only (2,770,409; 0.30% fraud) | age > 18 (149,999) |
| Dropped | `nameOrig`, `nameDest`, `isFlaggedFraud` (never read) | `Unnamed: 0` |
| Features | `hour_of_day = step % 24`, type flag, balance deltas, amount÷balance, ledger-mismatch errors | codes ≥ 20 → NaN (3 delinquency cols), utilisation clipped at 2.0, debt ratio capped at **train** p99, median imputation fit on **train** only |
| Split | stratified 60/20/20. Legit rows undersampled to 200k **only inside train**; val/test keep the real 0.30% rate | stratified 60/20/20, `scale_pos_weight` for imbalance |
| Models | Logistic Regression (scaled), Random Forest, XGBoost | same |
| Tuning | Platt calibration + F1-optimal threshold chosen on validation (never 0.5); review/block bands for fraud, approve/decline for credit | same |

## 4. Results (held-out test set, tuned thresholds)
**Fraud** (554,082 test rows at the realistic base rate)
| Model | ROC-AUC | PR-AUC | Precision | Recall | F1 | KS | Gini |
|---|---|---|---|---|---|---|---|
| Logistic Regression | 0.9989 | 0.9922 | 0.979 | 0.970 | 0.974 | 0.993 | 0.998 |
| Random Forest | 0.9991 | 0.9982 | 1.000 | 0.996 | 0.998 | 0.998 | 0.998 |
| **XGBoost** (deployed) | 0.9985 | 0.9980 | 0.992 | 0.996 | 0.994 | 0.998 | 0.997 |

**Credit**
| Model | ROC-AUC | PR-AUC | Precision | Recall | F1 | KS | Gini |
|---|---|---|---|---|---|---|---|
| Logistic Regression | 0.8573 | 0.3763 | 0.384 | 0.490 | 0.430 | 0.559 | 0.715 |
| Random Forest | 0.8613 | 0.3659 | 0.380 | 0.496 | 0.430 | 0.566 | 0.723 |
| **XGBoost** (deployed) | 0.8620 | 0.3846 | 0.392 | 0.483 | 0.433 | 0.572 | 0.724 |

**Explanation quality** (120 held-out cases each; removing the top-3 features by each ranking)
| | SHAP–LIME Spearman | Top-3 overlap | Sign agreement | Prob. drop: SHAP / LIME / random |
|---|---|---|---|---|
| Fraud | 0.08 | 33% | 69% | 0.50 / 0.13 / 0.10 |
| Credit | 0.51 | 51% | 93% | 0.25 / 0.23 / 0.08 |

**Age fairness (credit, decline threshold 21.4%)**: the 18–29 group is flagged far more often than older groups
(demographic-parity gap 13.4 pts, equal-opportunity gap 18.8 pts, disparate-impact ratio 0.17, below the 0.8 rule of thumb).
Part of this is a real base-rate difference, but it is a finding to discuss, and the main reason age should be reviewed as a feature.

## 5. Honest limitations (say these first in a review)
- **PaySim is synthetic.** Fraud is a balance-emptying pattern and the engineered ledger-mismatch features expose it directly, so ~0.998 AUC is optimistic. Real fraud scores much lower.
- **LIME is unstable on fraud**: heavy-tailed money values make its perturbations poor (Spearman 0.08). SHAP is clearly more faithful than random on both tasks; LIME is only a second opinion.
- SHAP values are in log-odds of the *raw* model. The displayed probability is Platt-calibrated, so the two differ by a monotonic mapping.
- Counterfactuals use a transparent grid search over actionable features (utilisation, debt ratio, income, open lines), not DiCE. They show model sensitivity, not guaranteed real-world outcomes.
- SHAP/LIME explain the model, not causal reality. Decision support only; the JWT fallback secret and demo passwords are for local development only. Production requires explicit secrets and passwords.
- Demo mode (API offline) uses simplified stand-in scorers. Its metrics tables are real, its predictions are not.

## 6. API
`POST /auth/login` · `GET /auth/me` · `POST /predict/fraud` · `POST /predict/credit` · `POST /explanation` (`{prediction_id}` or `{kind, inputs}`) ·
`GET /explanation/global/{kind}` · `GET /history` (`kind, decision, q, date_from, date_to, limit, offset`) · `GET /history/export.csv` · `GET /history/stats` ·
`GET /history/{id}` · `GET /audit` · `GET /models/{kind}` · `GET /health`.

## License

The project code is licensed under the MIT License; see `LICENSE`. Bundled model artifacts may be subject to terms of the datasets used to train them. Check those dataset terms before redistributing the artifacts.
