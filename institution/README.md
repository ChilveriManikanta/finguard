# Institution review pilot

FinGuard gives a team a shared queue for **fictional or de-identified test cases**. A score never triggers a payment, a block, a loan decision or a notification to a customer. The pilot runs on loopback and is separate from the original React analyst workspace.

## Try a case in five minutes

Use Python 3.12. Windows users can double-click **Start-Review.cmd** from the extracted project. The launcher creates a separate virtual environment on first use and installs the pilot dependencies. Alternatively, run the following in an activated environment from the project root.

```sh
python -m pip install -r institution/requirements.txt
python -m institution demo
```

1. Open [the review console](http://127.0.0.1:8090). Leave the terminal open. It displays three temporary keys. Keep the terminal and keys private.
2. Sign in with the **analyst** key. Click **Add cases**, load the fictional examples and submit. To try your own fictional inputs, open **FinGuard.html**, run a check and choose **Export case**. Select the exported JSON file in **Add cases**.
3. Check the risk band, flagged details and input assumptions. Expand the full TreeSHAP explanation. The model uses post-event balances for fraud and a two-year outcome for credit.
4. Sign out. Use the **reviewer** key to request more evidence, escalate or mark the review complete. The reviewer must be different from the submitting actor. Every saved transition records the actor, time and reason.
5. Use the **auditor** key to inspect case history. Attempts to submit or change a review with that key are rejected.
6. Stop the server with Ctrl+C. Normal demo shutdown removes the temporary database. The JSON files you exported separately remain on your machine.

## Persistent local test

Use separate actor IDs for each person. The following example creates two identities for an isolated test institution. Each issue command prints a new secret once. Keep it in a private credential store. Avoid shell history, source control, screenshots and logs.

```sh
python -m institution issue sandbox-a intake-01 analyst
python -m institution issue sandbox-a control-02 reviewer
python -m institution serve
```

By default the persistent database lives under the current user's home directory at `.finguard-pilot/cases.sqlite3`. Use `python -m institution --db /path/to/pilot.sqlite3 serve` to choose another path. Supply the same option to the key commands. To invalidate a credential run `python -m institution revoke sandbox-a intake-01`. Reissue only to the original actor or use a new opaque ID.

The server stores hashes of high-entropy random bearer keys, institution and actor IDs, a case reference, a request fingerprint for retries, reduced model explanations and review events. The case table excludes the raw form and direct feature values. Reports, flags and fingerprints can still reveal information. Restrict database and backup access. This local SQLite file does not provide encryption at rest, automatic expiry, immutable logging or an identity provider. Administrative access to the host implies database access. The demo and persistent modes use separate stores.

## API contract

Use the local base address `http://127.0.0.1:8090`. Read the [OpenAPI schema](http://127.0.0.1:8090/v1/openapi.json) while the server is running. Supply `Authorization: Bearer <key>` on protected routes. Send JSON with a Content-Length header. The credential determines the institution. The client cannot select it in the payload.

| Method and path | Access | Purpose |
|---|---|---|
| GET /health | Public | Local service readiness |
| GET /v1/me | Any role | Institution, actor, role and valid review reasons |
| GET /v1/models | Any role | Model version, bundle digest, thresholds and calibration |
| POST /v1/cases | Analyst | Score and queue one case |
| POST /v1/batch | Analyst | Queue 1–10 cases in one transaction |
| GET /v1/cases | Any role | Filter by kind and state, page with limit and offset |
| GET /v1/cases/{id} | Any role | Reduced explanation and review events |
| POST /v1/cases/{id}/review | Reviewer | Record a versioned transition |
| GET /v1/summary | Any role | Institution counts by type and state, assumptions and higher bands |

Use a newly generated random UUID for each case reference. Never use a customer ID, card number, phone number, account number or name. Repeating the same reference with identical validated inputs returns the original result with `replayed=true`. Different input under the same reference returns 409. Assign a new reference to corrected inputs. A batch with a conflicting reference or invalid item commits no new cases.

### Fictional batch

Send this body to `POST /v1/batch`. For a single submission send one member of the array to `POST /v1/cases`.

```json
{
  "cases": [
    {
      "reference": "0be186cf-1cdc-4833-8ff0-0c24b6a0e37d",
      "kind": "fraud",
      "inputs": {
        "type": "TRANSFER",
        "amount": 95064,
        "oldbalanceOrg": 95064,
        "posting": "custom",
        "oldbalanceDest": 0,
        "newbalanceOrig": 95064,
        "newbalanceDest": 0,
        "hour_of_day": 2
      }
    },
    {
      "reference": "ac23f993-9425-4747-915f-67a608a51bc2",
      "kind": "credit",
      "inputs": {
        "income": 4200,
        "payments": 2100,
        "used_percent": 62,
        "age": 38,
        "open_lines": 7,
        "real_estate_loans": 1,
        "dependents": 2,
        "late_30_59": 1,
        "late_60_89": 0,
        "late_90": 0
      }
    }
  ]
}
```

The first example gives approximately 61.1% model risk and a discrepancy on both sides of the ledger. The second gives a FinGuard score of 542 with about 12.8% estimated risk. Omitting the optional credit profile changes this particular score to 575. Review every default before interpreting a result.

### Review and errors

Use the server's returned case `id` and current `version` in a review request. A reviewer may send this example to `POST /v1/cases/{id}/review`.

```json
{"version":1,"state":"needs_evidence","reason":"verify_records"}
```

A reviewed case is terminal. A stale update returns 409. Reload the case before retrying. An unknown or other-institution ID returns 404. Credentials and permissions use 401 and 403, invalid inputs use 422, and unsupported request bodies use 411, 413 or 415. The pilot caps a request at 64 KiB and budgets 120 units per credential per minute in one process. A protected call costs one unit and each submitted case costs four extra. A 429 response includes a retry interval.

## How to interpret the checks

- The independent reconciliation rules compare sender debits and recipient credits to the stated amount in integer cents. If balances were derived from an outcome selection, request the actual ledger before treating reconciliation as evidence. A discrepancy can reflect fees, reversals or timing.
- Credit checks flag issues such as payments exceeding income, usage above the reported limit and inconsistent open-account counts. Default values affect scores. Age-related performance differences are documented in the [saved evaluation](../ml/artifacts/credit/fairness.json).
- Rules flag evidence for review without changing the learned score. TreeSHAP values add to the raw margin with the baseline. The displayed probability is calibrated separately. LIME comparisons are available in the separate analyst workspace.
- The institutional report uses review bands and always returns `human_review_required=true`. The case state describes review progress only.

## Validation and operating limits

Run `python -m unittest institution.test_service -v` to exercise tenant boundaries, revocation, replay, rollback, request limits, explanation content and the review lifecycle. See the [root guide](../README.md) for comparison against the original trained models.

Before considering real records, independently validate the models with representative, out-of-time institution data and investigate leakage, currency scale, missing fields, calibration and subgroup performance. Replace synthetic fraud signals with features available at the intended decision time if real-time authorization is required. Establish approved data handling and retention, managed identities and secrets, secured transport, monitored access, durable audit storage, backup and recovery, abuse controls, model monitoring and human escalation. Obtain appropriate institutional, legal and security review. No production approval, live integration or regulatory certification is implied.
