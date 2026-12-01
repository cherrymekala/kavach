from kavach.agents import adk_agent as a
from kavach.tools import rulings


def test_agent_has_eight_grounded_tools_with_docstrings():
    agent = a.build_agent()
    names = [t.__name__ for t in agent.tools]
    assert names == [
        "explain_rejection_letter",
        "decode_rejection_code",
        "find_regulations",
        "similar_ombudsman_cases",
        "appeal_deadlines",
        "insurer_grievance_contact",
        "find_ombudsman_office",
        "start_full_case",
    ]
    assert all(t.__doc__ for t in agent.tools)


def test_deadlines_and_contacts_come_from_the_country_pack():
    d = a.appeal_deadlines("2026-07-28", "IN")
    assert d["last_day"] == "2027-07-28" and d["final_body"] == "Insurance Ombudsman"
    assert d["steps"][0]["reply_within_days"] == 15
    assert a.insurer_grievance_contact("STAR HEALTH AND ALLIED INSURANCE CO. LTD.")["found"]
    assert not a.insurer_grievance_contact("No Such Insurer Ltd")["found"]


def test_a_failing_tool_returns_an_error_instead_of_ending_the_chat(monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("search down")

    monkeypatch.setattr(rulings, "search_similar", boom)
    safe = a._safe(a.similar_ombudsman_cases)
    assert "unavailable" in safe("pre_existing", "IN")["error"]
    assert a._safe(a.appeal_deadlines)("2026-07-28", "US") == {
        "error": "Kavach covers India (IN), Singapore (SG) and Malaysia (MY)."
    }
