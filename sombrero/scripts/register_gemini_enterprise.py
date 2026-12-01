"""Register the deployed Kavach agent in a Gemini Enterprise app (Discovery Engine v1alpha).

Prerequisites (once, in the Google Cloud console > Gemini Enterprise):
  1. Start the Gemini Enterprise trial and create an app (location: global or us).
  2. Your account needs the Gemini Enterprise Admin role.
Then, from sombrero/ (after scripts/deploy_agent_engine.py):

    python scripts/register_gemini_enterprise.py APP_ID [--location global]
    python scripts/register_gemini_enterprise.py APP_ID --list

APP_ID is the app's ID shown on the Gemini Enterprise > Apps page.
"""

import argparse
import base64
import json
import subprocess
from pathlib import Path

import httpx

HERE = Path(__file__).resolve().parent
PROJECT = "kavach-510312"
ICON = HERE.parents[1] / "andromeda" / "web" / "public" / "icons" / "icon-192.png"
DESCRIPTION = (
    "Kavach helps fight rejected or underpaid health-insurance claims in India, Singapore and "
    "Malaysia. Paste the insurer's rejection letter or describe the rejection: Kavach explains it, "
    "quotes the regulations that apply, shows how similar Insurance Ombudsman cases ended, gives "
    "the appeal deadlines and where to send the appeal, and drafts the appeal letter. It replies "
    "in the user's language."
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("app_id")
    ap.add_argument("--location", default="global", choices=["global", "us", "eu"])
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()

    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    host = (
        "discoveryengine.googleapis.com"
        if args.location == "global"
        else f"{args.location}-discoveryengine.googleapis.com"
    )
    base = (
        f"https://{host}/v1alpha/projects/{PROJECT}/locations/{args.location}/collections/"
        f"default_collection/engines/{args.app_id}/assistants/default_assistant/agents"
    )
    headers = {"Authorization": f"Bearer {token}", "X-Goog-User-Project": PROJECT}

    if args.list:
        r = httpx.get(base, headers=headers, timeout=60)
        print(r.status_code, json.dumps(r.json(), indent=1)[:3000])
        return

    engine = json.loads((HERE / "agent_engine.json").read_text())["resource_name"]
    body = {
        "displayName": "Kavach",
        "description": DESCRIPTION,
        "icon": {"content": base64.b64encode(ICON.read_bytes()).decode()},
        "adkAgentDefinition": {"provisionedReasoningEngine": {"reasoningEngine": engine}},
    }
    r = httpx.post(base, headers=headers, json=body, timeout=120)
    print(r.status_code, json.dumps(r.json(), indent=1)[:2000])


if __name__ == "__main__":
    main()
