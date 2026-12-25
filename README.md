# FinGuard

Review a past transaction or estimate a credit score using the two trained XGBoost models included in this project.

| To do this | Start here |
|---|---|
| Run a quick check offline | Download the project ZIP, extract it and open **FinGuard.html**. |
| Try the institution review queue | On Windows run **Start-Review.cmd**. The first run downloads packages for a local Python environment. See the [pilot guide](institution/README.md) for all platforms. |
| Explore SHAP, LIME, charts and full inputs | Follow the [analyst workspace instructions](#analyst-workspace). |
| Connect an internal test system | Read the [review API contract](institution/README.md#api-contract). |

## Start here

**Open FinGuard.html in Chrome, Edge, Firefox or Safari.** If you received a ZIP file, extract it first. Use a browser with JavaScript enabled. All calculations in this edition run on your computer. No login, dataset, package installation, internet access or training run is required.

1. Pick **Fraud detection** or **Credit scoring**. A labelled example appears first.
2. Select **Clear** before entering a new case. Editing an example retains its other fields, including its optional details.
3. Enter the main fields, check the displayed assumptions and open the optional section to change them. Use consistent units throughout. The models do no currency conversion.
4. Submit the form to see a risk band and three influential factors. Expand **See inputs and thresholds** to check how FinGuard arrived at the result.
5. **Save to history** keeps a check in the current tab until you reload or leave the page. Click **History** to revisit a saved case. Unsaved changes clear the previous estimate.

Select **Explore all factors** to inspect the direction, magnitude and assumptions behind every contribution. **Compare changes** pins one result. Edit a field and run a second check to see the score and probability differences. **Print report** opens the print dialog with the explanation expanded. **Export case** downloads the input record for manual import into the pilot queue. That file contains the entered amounts and should be treated as sensitive.

Use fictional or de-identified examples. FinGuard is a research project. A score cannot verify a payment, approve a loan or replace a credit bureau report.

## Inputs and results

| Check | Main inputs | Optional information | Result |
|---|---|---|---|
| Fraud detection | Transaction type, amount, sender balance before, observed balance changes | Recipient balance before, transaction hour, actual closing balances | Estimated fraud risk from 0% to 100%. Higher means more warning signs. |
| Credit scoring | Monthly income, monthly debt payments, percentage of credit limit used | Age, credit accounts, property loans, dependents, payment history | Internal scale of 300–850. A higher score indicates lower estimated risk of falling at least 90 days behind within two years. |

### Fraud detection

Choose a transfer or a cash withdrawal. Only use a recorded transaction. The model relies heavily on the balances **after** the event. It cannot assess a proposed payment in advance. PaySim is simulated data, and its ledger patterns can make fraud unusually easy to identify. The displayed estimates are unverified for real accounts.

| What happened | Sender balance after | Recipient balance after |
|---|---|---|
| Sender paid and recipient received | Starting balance minus amount | Starting balance plus amount |
| Neither balance changed | Unchanged | Unchanged |
| Only the sender was debited | Starting balance minus amount | Unchanged |
| Enter actual closing balances | Enter the recorded value | Enter the recorded value |

The default recipient starting balance is zero and the default time is noon. Enter the actual values whenever possible. Use actual balances for partial payments, fees and other adjustments. The model was trained on PaySim monetary units. A change in currency or scale can affect the result.

### Credit scoring

Enter income above zero, monthly payments of zero or more, and credit use as a percentage up to 200. If you used 2,000 of a 10,000 limit, enter **20**. FinGuard calculates the debt ratio. For example, payments of 2,100 and income of 4,200 yield 50%.

Blank profile fields use training medians. The supplied model uses age 52, eight open accounts, **one property loan**, zero dependents and zero late payments in each of the three ranges. Enter zero explicitly when appropriate. Enter the number of late payments in each range over the last two years. The result can change materially when the assumptions change. The training dataset reflects a particular population and income scale. No local bureau calibration is included.

### Reading the result

The gauge uses the saved thresholds for each task. The business labels in the API are research categories. FinGuard does not initiate transactions or determine eligibility. The three factors describe the strongest changes in the raw model output relative to its baseline. The displayed probability is calibrated separately. These contributions do not prove cause. The original age-group evaluation found differences in credit outcomes. Use this project for study and controlled demonstrations only.

## Run the Python backend locally

Windows users can double-click **Start-FinGuard.cmd** with Python 3.10 or newer installed. Keep the console open. On any platform, run the following command in the extracted project folder.

```sh
python start.py
```

The launcher selects a free loopback port and opens the browser. Use Ctrl+C to stop. The Python standard library is sufficient. To choose a port and keep the browser closed, run `python start.py --no-browser --port 8781`.

The local backend accepts JSON at `POST /quick/fraud` and `POST /quick/credit`. It does not store requests or run training. Check readiness at `GET /health`. The example requests below use the same fields as the interface.

```json
{"type":"TRANSFER","amount":95064,"oldbalanceOrg":95064,"posting":"unchanged","hour_of_day":2}
```

```json
{"income":4200,"payments":2100,"used_percent":62}
```

The separate authenticated FastAPI service accepts the same requests with an optional `save` flag. The default is false. Only the authenticated service supports saving to a database. The local server accepts neither a `save` flag nor a login.

## Analyst workspace

The React and FastAPI workspace adds persistent history, CSV export, the detailed forms, dashboard, SHAP and LIME comparisons, and credit scenarios. The original trained bundles and the training code remain in `ml/`. Only load trusted joblib files. Full-stack dependencies are listed in `backend/requirements.txt` and `frontend/package-lock.json`.

Use Python 3.12 for the full analyst stack. The project pins the XGBoost and scikit-learn versions recorded inside the saved models. In a virtual Python environment, run the API from the project root.

```sh
python -m pip install -r backend/requirements.txt
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second terminal from the project root, start the interface.

```sh
cd frontend
npm ci
npm run dev
```

Open [the web app](http://localhost:5173). For a fresh local development database, sign in with `analyst` and `analyst123`. A second development account uses `admin` and `admin123`. Analysts see their own saved checks. Administrators can view all checks. The detailed forms automatically save their submissions. The simple forms save only on request. Save a simple result to enable the detailed explanation. The API reference is at [FastAPI docs](http://127.0.0.1:8000/docs).

When the API is unavailable at startup, the simple interface runs the exported trees locally. Its temporary history ends on navigation or reload. The separate **Demo dashboard** uses simulated historical data and legacy demonstration scores. It is explicitly labelled. A failed request to a connected model service displays an error.

The development API defaults to SQLite. PostgreSQL can be used by starting `docker compose up -d db` at the root and setting `DATABASE_URL` to the appropriate async PostgreSQL connection string. Keep demo services local. For an isolated deployment set `FINGUARD_ENV=production`, `FINGUARD_SECRET`, `FINGUARD_ANALYST_PASSWORD`, `FINGUARD_ADMIN_PASSWORD`, `FINGUARD_CORS`, `DATABASE_URL` and the frontend build variable `VITE_API_URL`. Use a fresh database. Use a random secret of at least 32 characters and separate passwords of at least 12 characters each. In production, startup rotates the seeded demo passwords if still in use. Other existing passwords require explicit rotation. Any deployment needs its own access, privacy and model validation review.

## Tests and model maintenance

From the project root, run the local checks with Python. The optional second test uses Node 18 or later.

```sh
python -m unittest discover -s tests -v
node tests/test_offline.mjs
```

For a reproducible comparison across the original XGBoost models, portable Python scoring and the browser model code, install the full analyst dependencies and run `python tests/check_parity.py`. It compares 60 generated credit cases and 60 transactions. This is an implementation consistency test.

The optional authenticated integration test uses the full Python dependencies and a temporary SQLite database. Run `python backend/test_api.py` with development settings.

The two portable models contain the numerical trees and calibration parameters from the original XGBoost bundles. The launcher checks that their original bundle digests match. Both local implementations calculate path-dependent Shapley contributions from the trees. The exported evaluator supports the supplied binary classifiers with numeric splits and maximum tree depth five.

To rebuild the offline HTML and React fallback after interface edits, run `python build_offline.py`. The Python interface serves the source files in `frontend/src/quick/` directly. If you deliberately retrain, provide `ml/data/raw/cs-training.csv` and `ml/data/raw/paysim.csv` separately, refresh any cached fraud features if the raw data changes, and run these commands with the ML dependencies installed.

```sh
python -m ml.train_all
python -m ml.export_portable
python build_offline.py
```

Review any changed default values in `frontend/src/quick/quick.js` against the new credit metrics before building. Refresh the reference cases, model version, tests and any legacy demo snapshots after retraining.

## Recorded performance

The saved XGBoost reports in `ml/artifacts/` contain the following original held-out metrics. These values describe the original dataset evaluation with full features. Performance with optional fields left blank has not been measured separately.

| Task | ROC-AUC | PR-AUC | Precision | Recall | F1 |
|---|---:|---:|---:|---:|---:|
| PaySim fraud | 0.9985 | 0.9980 | 0.9915 | 0.9963 | 0.9939 |
| Give Me Some Credit | 0.8620 | 0.3846 | 0.3920 | 0.4833 | 0.4329 |

The artifact folders retain the baseline model comparisons, thresholds, explanation evaluation, and credit fairness report. Model replay tests check numerical consistency. They do not establish real-world accuracy.
