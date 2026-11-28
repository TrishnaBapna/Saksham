"""
Safe deterministic AI fallback & prompt validation helper for the FastAPI gateway.
Never makes clinical diagnoses or falsely reassures on emergencies.
"""

import re
from typing import Dict

EMERGENCY_PATTERNS = re.compile(
    r"\b(chest pain|can'?t breathe|cannot breathe|bleeding|fell down|unconscious|stroke|seizure|suicid|emergency|help me now)\b",
    re.IGNORECASE,
)


def evaluate_safe_fallback(message: str, language: str = "en") -> Dict[str, object]:
    cleaned = (message or "").strip()[:500]
    if not cleaned:
        return {
            "reply": "I am Asha, here with you. Tap Start Routine, Play a Game, or ask me a simple question anytime.",
            "is_emergency": False,
            "source": "deterministic_fallback",
        }

    if EMERGENCY_PATTERNS.search(cleaned):
        return {
            "reply": (
                "This sounds urgent. Please contact your caregiver right away or call local emergency services (112 / 911). "
                "I cannot provide medical diagnosis or emergency treatment."
            ),
            "is_emergency": True,
            "source": "deterministic_emergency_escalation",
        }

    return {
        "reply": (
            "I am right here with you. If AI cloud responses are temporarily unavailable, "
            "your daily routines, mind games, reminders, and loved ones memories still work normally."
        ),
        "is_emergency": False,
        "source": "deterministic_fallback",
        "language": language,
    }
