# Kavach

An AI assistant that helps patients fight health-insurance claim rejections. It decodes the insurer's reason, builds a case from the patient's own papers and the published rules, drafts the appeal, prepares the official complaint form and tracks the deadlines until the claim is settled.

Works in **India, Singapore and Malaysia**, in English plus several local languages.

**Live:** [kavach.reimaginy.tech](https://kavach.reimaginy.tech) · [API docs](https://sombrero-urb5ttky3q-el.a.run.app/docs) · [Rejection patterns](https://kavach.reimaginy.tech/insights)

[![CI](https://github.com/cherrymekala/kavach/actions/workflows/ci.yml/badge.svg)](https://github.com/cherrymekala/kavach/actions/workflows/ci.yml)
[![Agent evals](https://github.com/cherrymekala/kavach/actions/workflows/agent-evals.yml/badge.svg)](https://github.com/cherrymekala/kavach/actions/workflows/agent-evals.yml)

## Highlights

- **Multi-agent pipeline on Gemini**: seven agents (intake → code decoder → policy rules → strategist → checker → filing → escalation), plus a Google ADK agent deployed on Vertex AI Agent Engine for Gemini Enterprise.
- **Grounded, not generated**: 3,120 Insurance Ombudsman awards indexed in Vertex AI Search, 103 verbatim regulation sections found by tree search, and a checker that drops any argument whose quote isn't in its source.
- **Measured**: intake passes 21/21 runs (7 cases × 3 repeats, no flaky cases) in a CI regression gate built with [agentgauge](https://github.com/cherrymekala/agentgauge) that also tracks pipeline order, tokens and latency; 171 backend tests.
- **Real-time voice**: Ombudsman hearing rehearsal and voice intake over the Gemini Live API, with coaching scored on each answer.
- **Production on Google Cloud**: Cloud Run, Firestore, Cloud Storage, Secret Manager, Cloud Scheduler, all in Terraform; deploys from `main` via Cloud Build.

## What it does

- **Decodes the rejection.** Reads the rejection letter, maps the insurer's code to the official list, and explains it in plain words.
- **Builds a sourced case.** Every argument quotes the policy clause, the regulation or a past Ombudsman ruling. A checker removes any claim whose quote doesn't appear in its source.
- **Drafts the appeal.** A letter in English or the patient's language, with tone changes ("firmer", "shorter").
- **Prepares the filing.** Official forms for the Insurance Ombudsman (India), FIDReC (Singapore) and FMOS (Malaysia), with the right office chosen from the patient's address.
- **Tracks the case.** Deadlines, reminders, and the next step. A daily job checks every open case.
- **Checks before discharge.** Before the patient leaves hospital, flags what the insurer is likely to cut, with a fix for each item.
- **Rehearses the hearing.** A voice practice session with a live Ombudsman and insurer representative, with coaching after each answer.
- **Shows the patterns.** Public report of how disputes ended, by ground, insurer and year.

## Channels

Same agents, same cases, three ways in:

| Channel | Status | Where |
|---|---|---|
| Web app (PWA) | live | `andromeda/web` |
| WhatsApp (Meta Cloud API) | live | `sombrero/src/kavach/routers/whatsapp.py` |
| Phone line (Twilio) | built, switched off until a paid Twilio account exists | `sombrero/src/kavach/routers/voice.py` |

Sign-in is Firebase phone OTP, so the number someone writes from already identifies their account.

Payments (the appeal pack, ₹399 / S$39 / RM99) are built and switchable with `PAYMENTS_ENABLED`. Off by default.

## Repo map

Each part of the system is named after a galaxy.

| Folder | Galaxy | What it holds | Owner |
|---|---|---|---|
| `andromeda/` | Andromeda | Web app (React, Vite, Tailwind), installable PWA | Frontend |
| `sombrero/` | Sombrero | API and agents (FastAPI, Gemini, runs on Cloud Run) | Backend |
| `triangulum/` | Triangulum | Terraform for Google Cloud, Firebase and secrets | Infra |
| `magellan/` | Magellanic Clouds | Country packs (IN, SG, MY), rulings, regulation text, ingest scripts | Data |
| `whirlpool/` | Whirlpool | Evaluation cases and scoring for the agents | Backend + Data |
| `pinwheel/` | Pinwheel | Cloudflare Email Worker that passes insurer replies to the API | Backend |

## Architecture

```mermaid
flowchart LR
    web["Web app (PWA)<br/>Firebase Hosting"] --> api
    wa["WhatsApp<br/>Meta Cloud API"] --> api
    mail["Insurer replies<br/>Cloudflare Email Worker"] --> api
    subgraph api["sombrero · FastAPI on Cloud Run"]
        direction LR
        intake --> decoder["code decoder"] --> rules["policy rules"] --> strategist --> checker --> filing --> escalation
    end
    api --> fs[(Firestore)]
    api --> gcs[(Cloud Storage)]
    api --> vs[(Vertex AI Search<br/>3,120 rulings)]
    api --> gem["Gemini · Gemini Live"]
    sched["Cloud Scheduler<br/>daily tick"] --> api
    packs["magellan<br/>country packs IN · SG · MY"] --> api
```

Country rules live in data, not code: adding a country means adding a pack (dispute ladder, deadlines, regulation text, forms, insurer contacts).

Models (set in `cloudbuild.yaml` and `.env`, never hard-coded):
- `gemini-3.5-flash-lite` for intake, extraction and classification
- `gemini-3.8-flash` for strategy, drafting, coaching
- `gemini-live-2.5-flash-native-audio` for the hearing and phone voice

## Quick start

Full setup, with a check at each stage, is in **[SETUP.md](SETUP.md)**. The short version:

```bash
cp sombrero/.env.example .env          # the .env lives in the repo ROOT
# set GOOGLE_API_KEY (a free AI Studio key is enough); leave AUTH_DISABLED=true locally

cd sombrero
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
uvicorn kavach.main:app --reload       # http://localhost:8000/docs
```

Frontend:

```bash
cd andromeda/web
pnpm install
pnpm dev                               # http://localhost:5173
```

## Tests

```bash
cd sombrero && pytest                  # backend (171 tests)
cd andromeda/web && pnpm test          # frontend
python whirlpool/run_evals.py          # intake accuracy on the sample cases
python whirlpool/run_evals.py --full   # full pipeline: strength verdicts
python whirlpool/run_evals.py --discharge
```

The evals call the live models, so they need credentials and take a few minutes.

## Deploy

Pushing to `main` runs `cloudbuild.yaml`, which builds `sombrero/` and deploys it to Cloud Run in `asia-south1`. The frontend deploys to Firebase Hosting.

Before a deploy, every secret that `cloudbuild.yaml` mounts needs an enabled version in Secret Manager. A missing one fails the deploy. The list and the steps are in `SETUP.md`.

Feature switches live in `cloudbuild.yaml` (`_PAYMENTS_ENABLED`) and the trigger's substitutions (`_WHATSAPP_PHONE_NUMBER_ID`).

## Documentation

- [`SETUP.md`](SETUP.md): local setup, deploy, WhatsApp, payments, each with a check
- [`sombrero/README.md`](sombrero/README.md): backend details and scripts
- [`whirlpool/README.md`](whirlpool/README.md), [`whirlpool/gauge/README.md`](whirlpool/gauge/README.md): evals and regression gates

## Important

Kavach gives information, not legal advice. Every output says so, and the patient must check each document before they sign or send it. Use demo data only when testing: the app records whatever it is given.

## License

[MIT](LICENSE). Bundled Noto fonts in `sombrero/src/kavach/fonts` are under the [SIL Open Font License](sombrero/src/kavach/fonts/OFL.txt). Regulation text and Ombudsman rulings in `magellan/` are public documents from their issuing bodies and keep their original terms.
