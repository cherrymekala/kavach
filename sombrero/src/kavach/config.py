from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# repo/sombrero/src/kavach/config.py -> repo. Bundled deployments (Agent Engine) are shallower.
_HERE = Path(__file__).resolve()
REPO_ROOT = _HERE.parents[3] if len(_HERE.parents) > 3 else _HERE.parent


class Settings(BaseSettings):
    # Absent in the container; Cloud Run passes real env vars instead.
    model_config = SettingsConfigDict(env_file=REPO_ROOT / ".env", extra="ignore")

    google_api_key: str = ""
    use_vertex: bool = False
    gcp_project: str = "kavach-510312"
    gcp_region: str = "asia-south1"
    gemini_location: str = "global"  # Gemini 3.x on Vertex is served only from global
    # Live API: no Gemini 3.x Live model yet; native audio is only served from us-central1.
    live_model: str = "gemini-live-2.5-flash-native-audio"
    live_location: str = "us-central1"
    live_voice: str = "Charon"
    model_fast: str = "gemini-3.5-flash-lite"
    model_reasoning: str = "gemini-3.8-flash"
    docs_bucket: str = "kavach-510312-docs"
    rulings_engine: str = ""  # Vertex AI Search engine + data store id, e.g. kavach-rulings
    auth_disabled: bool = False
    analyses_per_day: int = 10  # per user; protects Gemini/Vertex credits on the public demo
    questions_per_day: int = 50  # per user; caps /ask spend
    previews_per_ip_per_day: int = 5  # signed-out letter checks (/preview) per visitor
    previews_per_day: int = 300  # all signed-out letter checks together; hard cap on spend
    # Comma-separated browser origins allowed to call the API.
    cors_origins: str = (
        "http://localhost:5173,http://localhost:3000,"
        "https://kavach-510312.web.app,https://kavach-510312.firebaseapp.com,"
        "https://kavach.reimaginy.tech"
    )
    packs_dir: str = "packs"
    # Phone line (Twilio). The auth token signs webhooks and our media-stream parameters.
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    public_url: str = ""  # e.g. https://sombrero-....run.app; Twilio signs this exact URL
    # WhatsApp channel (Meta Cloud API, not the On-Premises API).
    whatsapp_phone_number_id: str = ""  # sender id from WhatsApp → API Setup
    whatsapp_access_token: str = ""  # permanent token from a Business system user
    whatsapp_app_secret: str = ""  # verifies X-Hub-Signature-256 on every webhook
    whatsapp_verify_token: str = "kavach-verify"  # echoes Meta's GET challenge
    whatsapp_api_version: str = "v21.0"
    # Out-of-window reminders need a pre-approved template; the name comes from Meta.
    whatsapp_template: str = ""
    whatsapp_template_language: str = "en"
    # Log outbound messages instead of calling Meta (local dev with no credentials).
    whatsapp_dry_run: bool = False
    # Payments: the "appeal pack" (letter/form PDFs + hearing rehearsal). Off = everything free.
    payments_enabled: bool = False
    razorpay_key_id: str = ""  # India (INR)
    razorpay_key_secret: str = ""
    stripe_secret_key: str = ""  # Singapore, Malaysia
    stripe_webhook_secret: str = ""
    app_url: str = "https://kavach.reimaginy.tech"  # where Stripe sends the patient back
    # Email (Cloudflare Email Service): the appeal letter out; replies come back through a
    # Cloudflare Email Routing Worker (pinwheel/). No token = dry run.
    cloudflare_account_id: str = ""
    cloudflare_email_token: str = ""  # API token with "Email Sending: Edit"
    mail_from: str = ""  # e.g. "Kavach Appeals <appeals@reimaginy.tech>" (onboarded domain)
    mail_reply_to: str = ""  # routed to the Worker, e.g. appeals@reimaginy.tech
    # Advocate handoff: where new expert requests are emailed (empty = queue in Firestore only).
    expert_team_email: str = ""
    mail_inbound_token: str = ""  # shared secret: the Worker sends it on every inbound post


@lru_cache
def get_settings() -> Settings:
    return Settings()
