"""
VaultFlow.ai Backend Configuration
Loads environment variables and provides app-wide settings.
"""
import os
from dotenv import load_dotenv

load_dotenv()

# Supabase
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY", "")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")

# Google Drive
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GOOGLE_DRIVE_SCOPE = os.getenv("GOOGLE_DRIVE_SCOPE", "https://www.googleapis.com/auth/drive.readonly")

# NVIDIA NIM
NVIDIA_NIM_API_KEY = os.getenv("NVIDIA_NIM_API_KEY", "")
NVIDIA_NIM_BASE_URL = os.getenv("NVIDIA_NIM_BASE_URL", "https://integrate.api.nvidia.com/v1")
NVIDIA_EMBED_MODEL = os.getenv("NVIDIA_EMBED_MODEL", "nvidia/nv-embedqa-e5-v5")
NVIDIA_LLM_MODEL = os.getenv("NVIDIA_LLM_MODEL", "meta/llama-3.1-70b-instruct")

# Limits
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "200"))
MAX_ITEMS_PER_SESSION = int(os.getenv("MAX_ITEMS_PER_SESSION", "20"))
SESSION_TTL_HOURS = int(os.getenv("SESSION_TTL_HOURS", "1"))

# Allowed file types
ALLOWED_EXTENSIONS = {"pdf", "docx", "pptx", "vtt", "srt", "md"}
