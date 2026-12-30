import os
import re
import sys
import requests


def sanitize_message(raw_input: str) -> str:
    """Redacts token-like strings and strips control characters before posting."""
    text = str(raw_input or "").strip()
    if not text:
        return ""

    # Remove control characters and redact obvious token/cookie patterns
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    text = re.sub(r"\.?ROBLOSECURITY[^ \n\"']*", "[REDACTED_TOKEN]", text, flags=re.IGNORECASE)
    text = re.sub(r"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}", "[REDACTED_JWT]", text)

    # Keep Discord embed descriptions comfortably within limits
    return text[:1500]


def main() -> None:
    webhook_url = os.environ.get("DISCORD_WEBHOOK_URL", "").strip()
    if not webhook_url:
        print("Missing DISCORD_WEBHOOK_URL", file=sys.stderr)
        sys.exit(1)

    raw_input_data = sys.stdin.read()
    sanitized = sanitize_message(raw_input_data)
    if not sanitized:
        print("Empty or unusable input after sanitization", file=sys.stderr)
        sys.exit(1)

    payload = {
        "username": "Safe Notifier",
        "embeds": [
            {
                "title": "Sanitized Payload Notice",
                "description": f"```text\n{sanitized}\n```",
                "color": 0x2B2D31,
                "footer": {"text": f"Length: {len(sanitized)} chars"},
            }
        ],
        "allowed_mentions": {"parse": []},
    }

    try:
        resp = requests.post(webhook_url, json=payload, timeout=10)
    except requests.RequestException as exc:
        print(f"Webhook request error: {exc}", file=sys.stderr)
        sys.exit(1)

    # Discord webhooks normally return 204 No Content (or 200 OK) on success
    if resp.status_code not in (200, 204):
        print(f"Discord rejected webhook: HTTP {resp.status_code} - {resp.text[:200]}", file=sys.stderr)
        sys.exit(1)

    print(f"Delivered (HTTP {resp.status_code})")


if __name__ == "__main__":
    main()
