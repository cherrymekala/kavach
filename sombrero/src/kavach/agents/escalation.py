"""Escalation tracker: the dispute ladder from the country pack, driven by dates.

Pure state changes on a Case (no I/O) so they are unit-testable; the router and the daily
Cloud Scheduler tick do the loading and saving. Steps come from `dispute_process` in the pack.
"""

from datetime import UTC, date, datetime, time, timedelta

from ..models import Case, CaseEvent, CaseStatus, FiledRequest, ReplyRequest
from ..tools import packs

LIMITATION_WARN_DAYS = 60
REMIND_DAYS = (2, 7)  # "X days left" nudges before a reply deadline, smallest first
KEEP_AFTER_RESOLVED_DAYS = 30  # time to download letters/forms before documents are erased


def _steps(case: Case) -> list[dict]:
    return packs.load(case.country)["dispute_process"]


def _end_of_day(d: date) -> datetime:
    return datetime.combine(d, time(23, 59), tzinfo=UTC)


def _log(case: Case, now: datetime, kind: str, text: str) -> None:
    case.events.append(CaseEvent(at=now, kind=kind, text=text, step=case.escalation_step))


def mark_filed(case: Case, req: FiledRequest, now: datetime) -> Case:
    steps = _steps(case)
    case.escalation_step = min(
        req.step if req.step is not None else case.escalation_step, len(steps) - 1
    )
    step = steps[case.escalation_step]
    case.status = CaseStatus.FILED
    case.next_deadline = _end_of_day(req.filed_on + timedelta(days=step["deadline_days"]))
    _log(
        case,
        now,
        "filed",
        f"Filed with {step['step']} on {req.filed_on:%d %b %Y}. Reply due by {case.next_deadline:%d %b %Y}.",
    )
    return case


def _escalate(case: Case, now: datetime, why: str) -> None:
    steps = _steps(case)
    if case.escalation_step + 1 >= len(steps):
        case.status = CaseStatus.ESCALATED
        case.next_deadline = None
        _log(
            case,
            now,
            "reminder",
            f"{why} This was the last step: follow up with {steps[-1]['step']} directly.",
        )
        return
    case.escalation_step += 1
    case.status = CaseStatus.ESCALATED
    case.next_deadline = None
    _log(
        case,
        now,
        "escalated",
        f"{why} Your {_form_for(steps[case.escalation_step])} is ready to review and file.",
    )


def _form_for(step: dict) -> str:
    """'Annexure VI-A for Insurance Ombudsman', but not 'Bima Bharosa online complaint for Bima Bharosa complaint'."""
    form, body = step["form"], step["step"]
    return form if body.split()[0].lower() in form.lower() else f"{form} for {body}"


def record_reply(case: Case, req: ReplyRequest, now: datetime) -> Case:
    step = _steps(case)[case.escalation_step]["step"]
    if req.outcome == "paid":
        case.status = CaseStatus.RESOLVED
        case.next_deadline = None
        case.amount_recovered = req.amount_paid or (case.facts.claim_amount if case.facts else None)
        _log(case, now, "resolved", f"{step} agreed to pay on {req.replied_on:%d %b %Y}.")
        return case
    paid = f" and paid {req.amount_paid:,.0f}" if req.amount_paid else ""
    if req.amount_paid:
        case.amount_recovered = (case.amount_recovered or 0) + req.amount_paid
    _log(
        case,
        now,
        "reply",
        f"{step} replied on {req.replied_on:%d %b %Y}: {req.outcome.replace('_', ' ')}{paid}.",
    )
    _escalate(case, now, "The reply did not resolve the claim.")
    return case


def _remind(case: Case, now: datetime) -> bool:
    """One "X days left" nudge per threshold while a filed step waits for its reply."""
    if case.status != CaseStatus.FILED or not case.next_deadline:
        return False
    days_left = (case.next_deadline.date() - now.date()).days
    due = next((d for d in REMIND_DAYS if 0 < days_left <= d), None)
    if due is None:
        return False
    key = f"{case.next_deadline:%Y-%m-%d}:{due}"
    if key in case.reminders_sent:
        return False
    # Mark this and every larger threshold, so a late first tick never sends "7 days" after "2".
    case.reminders_sent += [f"{case.next_deadline:%Y-%m-%d}:{d}" for d in REMIND_DAYS if d >= due]
    step = _steps(case)[case.escalation_step]["step"]
    left = "1 day" if days_left == 1 else f"{days_left} days"
    _log(
        case,
        now,
        "reminder",
        f"{step} should reply by {case.next_deadline:%d %b %Y} ({left} left). "
        "If they reply, add it to your tracker.",
    )
    return True


def tick(case: Case, now: datetime) -> bool:
    """Daily check for one case. Returns True if the case changed."""
    changed = _remind(case, now)
    if case.status == CaseStatus.FILED and case.next_deadline and case.next_deadline <= now:
        step = _steps(case)[case.escalation_step]
        _escalate(case, now, f"No reply from {step['step']} within {step['deadline_days']} days.")
        changed = True
    limit = packs.load(case.country).get("limitation")
    rejected = case.facts.rejection_date if case.facts else None
    if limit and rejected and case.status != CaseStatus.RESOLVED:
        days_left = (rejected + timedelta(days=limit["days"]) - now.date()).days
        already = any(e.kind == "warning" for e in case.events)
        if 0 <= days_left <= LIMITATION_WARN_DAYS and not already:
            _log(
                case,
                now,
                "warning",
                f"Only {days_left} days left to approach the {limit['body']} "
                f"(time limit counted from {limit['from']}).",
            )
            changed = True
    return changed


def documents_due_for_deletion(case: Case, now: datetime) -> bool:
    if case.status != CaseStatus.RESOLVED or case.documents_deleted_at or not case.documents:
        return False
    resolved = [e.at for e in case.events if e.kind == "resolved"]
    return bool(resolved) and now - max(resolved) >= timedelta(days=KEEP_AFTER_RESOLVED_DAYS)


def mark_documents_deleted(case: Case, now: datetime) -> None:
    case.documents_deleted_at = now
    _log(
        case,
        now,
        "documents_deleted",
        f"Your uploaded documents were deleted {KEEP_AFTER_RESOLVED_DAYS} days after the case was resolved.",
    )
