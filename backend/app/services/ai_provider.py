from urllib.parse import quote

from app.core.config import Settings
from app.core.http import request_http


def request_completion(
    provider: str, model: str, api_key: str, system: str, prompt: str, settings: Settings
) -> tuple[str, str | None]:
    """Use the same HTTP requests locally and on Cloudflare Workers."""
    if provider == "gemini":
        model = model.removeprefix("gemini/").removeprefix("models/")
        generation_config = {
            "responseMimeType": "application/json",
            "maxOutputTokens": settings.ai_max_output_tokens, "temperature": 0.3,
        }
        if model.startswith("gemini-3"):
            generation_config["thinkingConfig"] = {"thinkingLevel": "minimal"}
        response = request_http(
            "POST", f"https://generativelanguage.googleapis.com/v1beta/models/{quote(model, safe='')}:generateContent",
            headers={"x-goog-api-key": api_key},
            json={
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": generation_config,
            },
            timeout=settings.ai_timeout_seconds,
        )
        response.raise_for_status()
        data = response.json()
        if data.get("promptFeedback", {}).get("blockReason"):
            return "", "この内容には回答できません。"
        candidate = (data.get("candidates") or [{}])[0]
        if candidate.get("finishReason") in {"SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"}:
            return "", "この内容には回答できません。"
        return "".join(
            part.get("text", "") for part in candidate.get("content", {}).get("parts", [])
            if not part.get("thought")
        ), None

    if provider != "groq":
        raise ValueError("Unsupported AI provider")
    response = request_http(
        "POST", "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}],
            "max_completion_tokens": settings.ai_max_output_tokens,
            "reasoning_effort": "low", "include_reasoning": False,
            "response_format": {"type": "json_object"},
        },
        timeout=settings.ai_timeout_seconds,
    )
    response.raise_for_status()
    choice = response.json()["choices"][0]
    message = choice["message"]
    refusal = message.get("refusal")
    if not refusal and choice.get("finish_reason") == "content_filter":
        refusal = "この内容には回答できません。"
    return str(message.get("content") or ""), refusal
