from urllib.parse import quote

from app.core.config import Settings
from app.core.http import request_http
from app.core.runtime import worker_env


def request_completion(
    provider: str, model: str, api_key: str, system: str, prompt: str, settings: Settings
) -> tuple[str, str | None]:
    messages = [{"role": "system", "content": system}, {"role": "user", "content": prompt}]
    if worker_env() is None:
        from litellm import completion

        tokens = (
            {"max_completion_tokens": settings.ai_max_output_tokens, "reasoning_effort": "none"}
            if provider == "openai"
            else {"max_tokens": settings.ai_max_output_tokens}
        )
        response = completion(
            model=model,
            api_key=api_key,
            messages=messages,
            temperature=0.3,
            timeout=settings.ai_timeout_seconds,
            num_retries=0,
            drop_params=True,
            response_format={"type": "json_object"},
            **tokens,
        )
        choice = response.choices[0]
        refusal = getattr(choice.message, "refusal", None)
        if not refusal and getattr(choice, "finish_reason", None) == "content_filter":
            refusal = "この内容には回答できません。"
        return str(getattr(choice.message, "content", None) or ""), refusal

    timeout = settings.ai_timeout_seconds
    model = model.removeprefix(f"{provider}/").removeprefix("models/")
    if provider == "gemini":
        response = request_http(
            "POST", f"https://generativelanguage.googleapis.com/v1beta/models/{quote(model, safe='')}:generateContent",
            headers={"x-goog-api-key": api_key},
            json={
                "systemInstruction": {"parts": [{"text": system}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "maxOutputTokens": settings.ai_max_output_tokens,
                    "temperature": 0.3,
                },
            },
            timeout=timeout,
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

    response = request_http(
        "POST", "https://api.openai.com/v1/chat/completions",
        headers={"Authorization": f"Bearer {api_key}"},
        json={
            "model": model,
            "messages": messages,
            "max_completion_tokens": settings.ai_max_output_tokens,
            "response_format": {"type": "json_object"},
        },
        timeout=timeout,
    )
    response.raise_for_status()
    choice = response.json()["choices"][0]
    message = choice["message"]
    refusal = message.get("refusal")
    if not refusal and choice.get("finish_reason") == "content_filter":
        refusal = "この内容には回答できません。"
    return str(message.get("content") or ""), refusal
