# KGSA-NS Phase 8 — Investigational Audit Workstation

**KGSA-NS (Knowledge-Guided Synergistic Assessment with Neuro-Symbolic reasoning)** is an investigational research prototype for auditing neural IDH status predictions in glioma against domain-grounded symbolic rules.

> **Research Prototype Disclaimer:** This software is an investigational research prototype. It is **not clinically validated** and **not cleared for clinical readiness**.

---

## Architecture

- **Neural Component:** Produces IDH class prediction (`IDH_mutant` or `IDH_wildtype`) and class probabilities `P(mutant)`, `P(wildtype)`, alongside `EnhancingFraction` from 3D U-Net segmentation.
- **Symbolic Component (NS1–NS3):**
  - **NS1 (`SUPPORTS_IDH_MUTANT`):** Young age + low enhancing fraction.
  - **NS2 (`SUPPORTS_IDH_WILDTYPE`):** Old age + high enhancing fraction.
  - **NS3 (`AMBIGUOUS_MIXED_EVIDENCE`):** Young age + high enhancing fraction (mixed evidence signal).
- **Audit Pipeline & Conflict Assessment:** Evaluates fuzzy predicate activations, rule conjunctions, supporting vs. opposing evidence relative to the neural prediction, knowledge coverage, and conflict score $C \in [0, 1]$ (`EVIDENCE_SUPPORT`, `AMBIGUOUS`, `CONFLICT_DETECTED`, `INSUFFICIENT_EVIDENCE`, `NS4_CONFLICT_REDUCED`).
- **Reasoning Trace:** Returns the canonical `ReasoningTrace.to_dict()` structure containing predicate activations, rule evaluations, derived facts, evidence scores, knowledge coverage, and operator configuration.

---

## Setup

### Requirements
- **Node.js** (v18+ / v22 tested) and **npm**
- **Python** (3.12 tested) with FastAPI, Uvicorn, Pydantic, PyTorch/NumPy/Pandas (for the backend in `H:\My Drive\S02-MiniProject\api`)

### Frontend Installation (`C:\KGSA-Test\frontend`)
```powershell
npm install
```

### Environment Configuration
Optional `.env` variable for the frontend (defaults to `http://127.0.0.1:8000`):
```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

---

## Running the Project

### 1. Start the Backend (FastAPI)
From `H:\My Drive\S02-MiniProject`:
```powershell
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

### 2. Start the Frontend (Vite)
From `C:\KGSA-Test\frontend`:
```powershell
npm start
```
Open `http://localhost:5173`.

### 3. Demo Mode vs. Real Backend Mode
- **Demo Mode:** Default startup mode. Runs local simulated predicates with explicit `DEMO` labels and never calls the backend.
- **Real Backend Mode:** Click **Switch to Real Backend Mode** in the header or sidebar. Connects to `GET /health` and submits cases to `POST /api/audit`, displaying the canonical `ReasoningTrace` without `DEMO` labels.

---

## API Documentation

### `GET /health`
Returns backend service status:
```json
{
  "status": "ok",
  "service": "kgsa-ns-api"
}
```

### `POST /api/audit`
Request body (`AuditRequest`):
```json
{
  "age": 62,
  "enhancingFraction": 0.48,
  "predIdh": "IDH_wildtype",
  "pMutant": 0.0821,
  "pWildtype": 0.9179,
  "subjectId": "CASE_001"
}
```
Validation bounds: `age` in `[0, 120]`, `enhancingFraction`, `pMutant`, `pWildtype` in `[0, 1]`, `predIdh` in `{"IDH_mutant", "IDH_wildtype"}`.

Returns the canonical `ReasoningTrace.to_dict()` JSON object (`patient_id`, `neural_prediction`, `neural_confidence`, `predicate_activations`, `rule_evaluations`, `derived_facts`, `evidence_for_mutant`, `evidence_for_wildtype`, `ambiguity_signal`, `raw_conflict_score`, `conflict_score`, `audit_status`, `knowledge_coverage`, `fired_rule_ids`, `operator_config`, etc.).

---

## Testing

### Backend Unit & Integration Tests
From `H:\My Drive\S02-MiniProject`:
```powershell
python -m pytest tests/kgsa_ns -q
```
Verified result: `201 passed in 2.21s`.

### Frontend Type Check & Production Build
From `C:\KGSA-Test\frontend`:
```powershell
npx tsc --noEmit
npm run build
```

---

## Limitations
- **Research Prototype:** Not clinically validated; not intended for diagnostic or clinical decision-making.
- **Dataset & Model Scope:** Trained and evaluated on the UCSF-PDGM glioma cohort (421-case development split) with a limited set of clinical/imaging features (`Age`, `EnhancingFraction`).
- **Symbolic Traceability vs. Neural Interpretability:** The `ReasoningTrace` explains symbolic rule activations and conflict against domain rules; it does **not** explain the internal feature representations of the 3D U-Net or neural classifier.
