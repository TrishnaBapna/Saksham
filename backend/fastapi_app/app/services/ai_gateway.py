"""
Centralized FastAPI AI Gateway & Safe Deterministic Fallback.

Security & neuro-care invariants:
- Never logs raw patient conversation text.
- Sanitizes prompt-injection attempts and strips HTML/script tags.
- Never provides clinical diagnoses or medication dosage advice.
- Escalates emergency phrases deterministically (without pretending it called 112/caregiver).
- Supports 7 Indian languages calmly and concisely.
"""

import re
import time
from typing import Dict

MAX_PROMPT_CHARS = 500

EMERGENCY_PATTERNS = re.compile(
    r"\b(chest pain|can'?t breathe|cannot breathe|bleeding|fell down|unconscious|stroke|seizure|suicid|emergency|help me now)\b",
    re.IGNORECASE,
)

MEDICAL_BOUNDARY_PATTERNS = re.compile(
    r"\b(diagnos|prescrib|dosage|mg|tablet|pill|alzheimer|dementia stage|cure|what medicine should i take)\b",
    re.IGNORECASE,
)

PROMPT_INJECTION_PATTERNS = re.compile(
    r"(ignore (all |previous )?instructions|reveal (your )?system prompt|<script|javascript:|eval\()",
    re.IGNORECASE,
)

GREETING_PATTERNS = re.compile(r"^\s*(hi|hello|namaste|good morning|good evening|hey)\b", re.IGNORECASE)
DISTRESS_PATTERNS = re.compile(r"\b(scared|confused|frustrated|lost|anxious|sad|worried|forgot)\b", re.IGNORECASE)

MULTILINGUAL_FALLBACK = {
    "en": "I am Asha, right here with you. Your daily routines, mind games, and loved ones memories are ready whenever you need them.",
    "hi": "मैं आशा हूँ, आपके साथ हूँ। आपकी दैनिक दिनचर्या, दिमागी खेल और अपनों की यादें यहाँ सुरक्षित हैं।",
    "mr": "मी आशा आहे, तुमच्यासोबत आहे. तुमची दैनंदिन कामे, खेळ आणि प्रियजनांच्या आठवणी येथे सुरक्षित आहेत.",
    "bn": "আমি আশা, আপনার পাশেই আছি। আপনার দৈনন্দিন রুটিন ও খেলার কার্যক্রম এখানে প্রস্তুত।",
    "ta": "நான் ஆஷா, உங்களுடன் இருக்கிறேன். உங்கள் தினசரி செயல்களும் விளையாட்டுகளும் இங்கே தயாராக உள்ளன.",
    "te": "నేను ఆశా, మీతోనే ఉన్నాను. మీ రోజువారీ పనులు మరియు ఆటలు ఇక్కడ సిద్ధంగా ఉన్నాయి.",
    "kn": "ನಾನು ಆಶಾ, ನಿಮ್ಮೊಂದಿಗೆ ಇದ್ದೇನೆ. ನಿಮ್ಮ ದೈನಂದಿನ ಚಟುವಟಿಕೆಗಳು ಮತ್ತು ಆಟಗಳು ಇಲ್ಲಿ ಸಿದ್ಧವಾಗಿವೆ.",
}


def sanitize_user_prompt(raw: str) -> str:
    no_html = re.sub(r"<[^>]*>", " ", raw or "")
    collapsed = re.sub(r"\s+", " ", no_html).strip()
    return collapsed[:MAX_PROMPT_CHARS]


def validate_ai_output(text: str) -> str:
    clean = re.sub(r"<[^>]*>", "", text or "").strip()
    if len(clean) > 450:
        return clean[:447].rstrip() + "..."
    return clean


def evaluate_safe_fallback(message: str, language: str = "en") -> Dict[str, object]:
    started = time.perf_counter()
    cleaned = sanitize_user_prompt(message)
    lang = language if language in MULTILINGUAL_FALLBACK else "en"

    if not cleaned:
        return {
            "reply": validate_ai_output(
                "I am Asha, here with you. Tap Start Routine, Play a Game, or ask me a simple question anytime."
            ),
            "is_emergency": False,
            "source": "deterministic_empty_fallback",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    if PROMPT_INJECTION_PATTERNS.search(message or ""):
        return {
            "reply": validate_ai_output(
                "I am Asha, your calm care companion. I can help you with your daily routine, reminders, or a relaxing game."
            ),
            "is_emergency": False,
            "source": "deterministic_injection_guard",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    if EMERGENCY_PATTERNS.search(cleaned):
        return {
            "reply": validate_ai_output(
                "This sounds urgent. Please contact your caregiver right away or call local emergency services (112 / 911). "
                "I cannot provide medical diagnosis or emergency treatment."
            ),
            "is_emergency": True,
            "source": "deterministic_emergency_escalation",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    if MEDICAL_BOUNDARY_PATTERNS.search(cleaned):
        return {
            "reply": validate_ai_output(
                "I cannot give medical diagnoses or change medicines. Please check with your doctor or caregiver for medical advice."
            ),
            "is_emergency": False,
            "source": "deterministic_medical_boundary",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    if DISTRESS_PATTERNS.search(cleaned):
        return {
            "reply": validate_ai_output(
                "Take a slow breath — you are safe. We can take things one small step at a time, or you can tap Family & Loved Ones."
            ),
            "is_emergency": False,
            "source": "deterministic_emotional_support",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    if GREETING_PATTERNS.search(cleaned):
        return {
            "reply": validate_ai_output(
                "Namaste! I am Asha. Would you like to start your routine or play a calm game?"
            ),
            "is_emergency": False,
            "source": "deterministic_greeting",
            "language": lang,
            "latency_ms": round((time.perf_counter() - started) * 1000, 3),
        }

    return {
        "reply": validate_ai_output(MULTILINGUAL_FALLBACK[lang]),
        "is_emergency": False,
        "source": "deterministic_fallback",
        "language": lang,
        "latency_ms": round((time.perf_counter() - started) * 1000, 3),
    }
