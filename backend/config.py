"""
VaultFlow.ai Backend Configuration
Loads environment variables and provides app-wide settings.
"""
import os
from dotenv import load_dotenv

load_dotenv()

# PostgreSQL
DATABASE_URL = os.getenv("DATABASE_URL", "")

# Addresses the site runs on; the API refuses browser requests from any other
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://localhost:3001").split(",")
]

# Google sign-in and Drive
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GOOGLE_DRIVE_SCOPE = os.getenv("GOOGLE_DRIVE_SCOPE", "https://www.googleapis.com/auth/drive.readonly")

# NVIDIA NIM
NVIDIA_NIM_API_KEY = os.getenv("NVIDIA_NIM_API_KEY", "")
NVIDIA_NIM_BASE_URL = os.getenv("NVIDIA_NIM_BASE_URL", "https://integrate.api.nvidia.com/v1")
NVIDIA_LLM_MODEL = os.getenv("NVIDIA_LLM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b")
# Reasoning spends the token budget before the JSON answer starts
LLM_EXTRA_BODY = {"chat_template_kwargs": {"enable_thinking": False}}
# A roadmap takes three calls, and the site gives up after 5 minutes
LLM_TIMEOUT_SECONDS = float(os.getenv("LLM_TIMEOUT_SECONDS", "90"))

# Local embeddings. Vectors from different models can't be compared, so
# changing this means re-embedding everything already stored.
EMBED_MODEL = os.getenv("EMBED_MODEL", "BAAI/bge-small-en-v1.5")

# How many chunks a chat answer is based on
CHAT_CHUNKS = 8

# Limits
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "200"))
MAX_ITEMS_PER_SESSION = int(os.getenv("MAX_ITEMS_PER_SESSION", "20"))
SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "1"))
LOGIN_TTL_DAYS = int(os.getenv("LOGIN_TTL_DAYS", "30"))

# Allowed file types
ALLOWED_EXTENSIONS = {"pdf", "docx", "pptx", "vtt", "srt", "md"}
