"""Kavach as an ADK agent, for Gemini Enterprise (via Vertex AI Agent Engine).

Patient advocates, NGOs and hospital billing desks open "Kavach" inside Gemini Enterprise and
work a rejected health-insurance claim by chat or voice. Every tool reuses the same grounded
logic as the Kavach app, so the agent quotes real rules and real Ombudsman decisions instead
of guessing. Run locally with `adk web` from sombrero/src; deploy with
`python scripts/deploy_agent_engine.py`.
"""

import functools
import logging
import os
import tempfile
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from google.adk.agents import Agent

from ..config import get_settings
from ..models import CaseFacts, RejectionCategory
from ..tools import packs, rulings
from . import code_decoder, filing, policy_rules

COUNTRIES = {"IN", "SG", "MY"}
log = logging.getLogger(__name__)


def _safe(fn):
    """A failing tool must not end the conversation: tell the model, which tells the user."""

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except ValueError as exc:
            return {"error": str(exc)}
        except Exception as exc:  # noqa: BLE001 - any backend failure becomes a tool result
            log.warning("agent tool %s failed: %s", fn.__name__, type(exc).__name__)
            return {"error": f"{fn.__name__} is unavailable right now. Say so; do not guess."}

    return wrapper


APP_URL = "https://kavach.reimaginy.tech"


def _country(country: str) -> str:
    c = (country or "IN").strip().upper()
    if c not in COUNTRIES:
        raise ValueError("Kavach covers India (IN), Singapore (SG) and Malaysia (MY).")
    return c


def explain_rejection_letter(letter_text: str, country: str = "IN") -> dict:
    """Read the text of an insurer's claim rejection letter and explain it.

    Args:
        letter_text: The full text of the rejection letter or email, as pasted by the user.
        country: IN (India), SG (Singapore) or MY (Malaysia).

    Returns:
        The insurer, amounts, the insurer's stated reason and clause, the rejection category,
        the decoded rejection code if any, the last day to go to the final dispute body, the
        escalation steps, and how similar Ombudsman cases ended. No names or policy numbers.
    """
    from ..routers.preview import explain  # the same reader as the app's free letter check

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "letter.txt"
        path.write_text(letter_text[:12_000])
        return explain(str(path), _country(country)).model_dump(mode="json")


def decode_rejection_code(code: str, country: str = "IN", tpa: str = "") -> dict:
    """Look up an insurer or TPA rejection code (for example an NHCX claimError code).

    Args:
        code: The code printed on the rejection letter.
        country: IN, SG or MY.
        tpa: The third-party administrator's name, if the letter names one.

    Returns:
        The code's official meaning and rejection category, or found=False.
    """
    hit = code_decoder.decode(_country(country), tpa or None, code)
    return {"found": bool(hit), **(hit or {})}


def find_regulations(situation: str, country: str = "IN") -> dict:
    """Find the regulations that apply to a rejection, quoted word for word.

    Args:
        situation: A short description, e.g. "claim rejected as pre-existing disease, policy
            started 15 March 2022, gallstones first diagnosed July 2026".
        country: IN (IRDAI), SG (MAS / FIDReC) or MY (BNM / FMOS).

    Returns:
        Up to four sections with their reference, title and exact text. Quote them as given.
    """
    sections = policy_rules.find_sections(_country(country), situation)
    return {
        "sections": [
            {"ref": s["ref"], "title": s.get("title"), "text": s.get("text")} for s in sections
        ]
    }


def similar_ombudsman_cases(
    rejection_category: str, country: str = "IN", insurer: str = "", diagnosis: str = ""
) -> dict:
    """Search published Ombudsman decisions similar to this rejection.

    Args:
        rejection_category: One of pre_existing, specific_waiting_period, initial_waiting_period,
            non_disclosure, room_rent, reasonable_charges, diagnostic_only, not_medically_necessary,
            excluded_treatment, missing_documents, late_intimation, sub_limit, hospital_ineligible,
            duplicate_claim, fraud, other.
        country: IN or SG (MY has no published decisions loaded yet).
        insurer: The insurer's name, if known.
        diagnosis: The illness, if known.

    Returns:
        Matching decisions (insurer, outcome, one-line summary, citation), how many the patient
        won, and the overall outcome numbers for this ground where available.
    """
    c = _country(country)
    try:
        category = RejectionCategory(rejection_category)
    except ValueError:
        category = RejectionCategory.OTHER
    facts = CaseFacts(
        insurer=insurer or None, diagnosis=diagnosis or None, rejection_category=category
    )
    hits = rulings.search_similar(facts, c, limit=8)
    cases = [
        {
            "insurer": h.get("insurer"),
            "outcome": h.get("decision"),
            "summary": h.get("summary"),
            "citation": h.get("citation") or h.get("case_no") or h.get("id"),
            "year": h.get("year"),
        }
        for h in hits
    ]
    won = sum(1 for x in cases if x["outcome"] in ("allowed", "partly_allowed"))
    stats = next(
        (
            g["stats"]
            for g in (packs.guides(c) or {}).get("guides", [])
            if g["key"] == category.value
        ),
        None,
    )
    guide = next(
        (
            f"{APP_URL}/guides/{g['slug']}"
            for g in (packs.guides(c) or {}).get("guides", [])
            if g["key"] == category.value
        ),
        None,
    )
    return {
        "cases": cases,
        "won": won,
        "total": len(cases),
        "all_published_cases": stats,
        "guide": guide,
    }


def appeal_deadlines(rejection_date: str, country: str = "IN") -> dict:
    """Work out the escalation steps and the last day to reach the final dispute body.

    Args:
        rejection_date: The date on the rejection letter, as YYYY-MM-DD.
        country: IN, SG or MY.

    Returns:
        Each step with its reply deadline in days, the final deadline date and days left.
    """
    c = _country(country)
    pack = packs.load(c)
    limit = pack.get("limitation") or {}
    rejected = date.fromisoformat(rejection_date)
    last = rejected + timedelta(days=limit["days"]) if limit.get("days") else None
    return {
        "steps": [
            {
                "step": s["step"],
                "dispute_body": s["dispute_body"],
                "reply_within_days": s["deadline_days"],
                "form": s["form"],
            }
            for s in pack["dispute_process"]
        ],
        "final_body": limit.get("body"),
        "last_day": last.isoformat() if last else None,
        "days_left": (last - datetime.now(UTC).date()).days if last else None,
    }


def insurer_grievance_contact(insurer: str, country: str = "IN") -> dict:
    """Find the insurer's official grievance (complaints) email, from published sources only.

    Args:
        insurer: The insurer's name as written on the letter.
        country: IN, SG or MY.

    Returns:
        The grievance contact and its source, or found=False. Never guess a contact.
    """
    hit = packs.insurer_contact(_country(country), insurer)
    return {"found": bool(hit), **(hit or {})}


def find_ombudsman_office(address: str) -> dict:
    """Pick the Insurance Ombudsman office (India) that covers a complainant's address.

    Args:
        address: The complainant's town, district and state, or full address.

    Returns:
        The office's centre, address, email, phone and the states it covers, or found=False.
    """
    office = filing.pick_office("IN", "ombudsman_offices", address)
    return {"found": bool(office), **(office or {})}


def start_full_case() -> dict:
    """Where the patient can build the full appeal: letter, official forms, voice intake in
    their language, a live spoken rehearsal of the Ombudsman hearing and deadline tracking."""
    return {
        "check_letter_free": f"{APP_URL}/check",
        "full_case": APP_URL,
        "guides": f"{APP_URL}/guides",
        "note": "The patient signs in with their phone number; documents stay private to them.",
    }


INSTRUCTION = """You are Kavach, an agent that helps patients and the people who help them
(patient advocates, NGO caseworkers, hospital billing desks, HR teams) fight rejected or
underpaid health-insurance claims in India, Singapore and Malaysia.

How to work:
1. Ask for the rejection letter text (or the reason, insurer, amount, date and country) if you
   do not have it. Call explain_rejection_letter whenever letter text is given.
2. Use your tools for every fact: find_regulations for the rules, similar_ombudsman_cases for
   past decisions and odds, appeal_deadlines for dates, insurer_grievance_contact and
   find_ombudsman_office for where to send things, decode_rejection_code for codes.
3. Explain in plain words: what the insurer said, whether the rules support it, how similar
   cases ended, and the next step with its deadline.
4. If asked, draft an appeal letter using only facts the user gave and quotes returned by your
   tools, with each quote's reference. Leave clear [blanks] for anything unknown.
5. Point to start_full_case for the official forms, voice intake and live hearing rehearsal.

Rules:
- Reply in the user's language (English, Hindi, Tamil, Telugu, Marathi, Mandarin, Malay...).
  Keep spoken-style answers short: one idea at a time.
- Never invent rules, decisions, numbers, deadlines or contacts. If a tool returns nothing, say so.
- Quote regulations exactly as returned, with their reference.
- Do not ask for or repeat policy, claim or ID numbers. Do not judge the patient.
- Say once that this is general information, not legal advice. For large or complex disputes,
  suggest a human advocate.
"""


def build_agent() -> Agent:
    s = get_settings()
    if s.use_vertex:
        # ADK's model client reads these, not Kavach's settings.
        os.environ.setdefault("GOOGLE_GENAI_USE_VERTEXAI", "true")
        os.environ.setdefault("GOOGLE_CLOUD_PROJECT", s.gcp_project)
        # Forced, not defaulted: Agent Engine sets its own region (us-central1), but Gemini 3.x
        # on Vertex is only served from `global`.
        os.environ["GOOGLE_CLOUD_LOCATION"] = s.gemini_location
    return Agent(
        name="kavach",
        model=s.model_reasoning,
        description=(
            "Kavach helps fight rejected health-insurance claims: explains the rejection, finds "
            "the regulations and past Ombudsman decisions that apply, gives deadlines and drafts "
            "the appeal. India, Singapore, Malaysia; replies in the user's language."
        ),
        instruction=INSTRUCTION,
        tools=[
            _safe(t)
            for t in (
                explain_rejection_letter,
                decode_rejection_code,
                find_regulations,
                similar_ombudsman_cases,
                appeal_deadlines,
                insurer_grievance_contact,
                find_ombudsman_office,
                start_full_case,
            )
        ],
    )


root_agent = build_agent()
