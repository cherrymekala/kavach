"""Deploy the Kavach ADK agent to Vertex AI Agent Engine (for Gemini Enterprise).

Run from sombrero/ with a Python 3.12 environment (Agent Engine runs 3.9-3.13 and the agent is
pickled, so the local Python must match a supported version):

    uv venv -p 3.12 .venv-deploy && uv pip install -p .venv-deploy -r scripts/agent_requirements.txt
    .venv-deploy/bin/python scripts/deploy_agent_engine.py            # create
    .venv-deploy/bin/python scripts/deploy_agent_engine.py --update   # redeploy in place

The resource name is saved to scripts/agent_engine.json; register that agent in the Gemini
Enterprise app with scripts/register_gemini_enterprise.py.
"""

import argparse
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOMBRERO = HERE.parent
REPO = SOMBRERO.parent
STATE = HERE / "agent_engine.json"
REGION = "us-central1"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--update", action="store_true")
    args = ap.parse_args()

    os.environ.setdefault("USE_VERTEX", "true")
    sys.path.insert(0, str(SOMBRERO / "src"))
    from kavach.config import get_settings

    s = get_settings()
    import vertexai
    from vertexai import agent_engines
    from vertexai.preview.reasoning_engines import AdkApp

    bucket = f"gs://{s.gcp_project}-agent-staging"
    vertexai.init(project=s.gcp_project, location=REGION, staging_bucket=bucket)

    # Bundle: the kavach package with the country packs inside it (tools/packs.py finds them).
    build = Path(tempfile.mkdtemp(prefix="kavach-agent-"))
    shutil.copytree(
        SOMBRERO / "src" / "kavach",
        build / "kavach",
        ignore=shutil.ignore_patterns("__pycache__", "fonts", "*.pyc"),
    )
    shutil.copytree(REPO / "magellan" / "packs", build / "kavach" / "packs")
    os.chdir(build)

    from kavach.agents.adk_agent import build_agent

    app = AdkApp(agent=build_agent(), enable_tracing=False)
    requirements = (HERE / "agent_requirements.txt").read_text().split()
    env = {
        "USE_VERTEX": "true",
        "GCP_PROJECT": s.gcp_project,
        "GEMINI_LOCATION": s.gemini_location,
        "MODEL_FAST": s.model_fast,
        "MODEL_REASONING": s.model_reasoning,
        "RULINGS_ENGINE": s.rulings_engine or "",
        "PACKS_DIR": "packs",
    }
    common = {
        "agent_engine": app,
        "requirements": requirements,
        "extra_packages": ["kavach"],
        "display_name": "Kavach",
        "description": "Fights rejected health-insurance claims with cited rules and Ombudsman decisions.",
        "env_vars": env,
    }
    if args.update and STATE.exists():
        name = json.loads(STATE.read_text())["resource_name"]
        remote = agent_engines.update(resource_name=name, **common)
    else:
        remote = agent_engines.create(**common)
    STATE.write_text(
        json.dumps({"resource_name": remote.resource_name, "region": REGION}, indent=1) + "\n"
    )
    print("deployed:", remote.resource_name)


if __name__ == "__main__":
    main()
