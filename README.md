# VaultFlow.ai 🛰️
> **AI-Powered Learning Roadmap Generator** 

VaultFlow.ai transforms your scattered study materials—PDFs, YouTube videos, web articles, and Google Drive files—into a structured, interactive learning path. Powered by LLMs and vector embeddings, it identifies core concepts, builds prerequisite graphs, and provides a context-grounded AI tutor.

![VaultFlow.ai Banner](file:///C:/Users/Anil/.gemini/antigravity/brain/7d93ffab-ec9e-47d7-9f53-b192968d3d55/vaultflow_navbar_signin_1773899420350.png)

## 🚀 Key Features
*   **Multi-Source Ingestion:** Support for PDFs, DOCX, PPTX, YouTube Transcripts, and Web URLs.
*   **Google Drive Integration:** Securely pick files from your drive via the Google Picker API.
*   **Interactive Prerequisite Graph:** Visualize your learning journey with a dynamic React Flow graph.
*   **AI Roadmap Generation:** Sequenced learning steps synthesized by Llama-3.1-8B.
*   **Grounded Q&A Assistant:** A chatbot that only answers based on *your* uploaded content (RAG).
*   **User Accounts:** Secure Google OAuth login via Supabase.

## 🛠️ Tech Stack
*   **Frontend:** Next.js 14, React, Tailwind CSS, React Flow, Zustand, React Query.
*   **Backend:** FastAPI (Python), NVIDIA NIM API (Llama-3.1-8B, Embeddings), PyMuPDF.
*   **Database:** Supabase (PostgREST, Auth, Postgres + pgvector).

## 📦 Getting Started

### 1. Prerequisites
*   Node.js (v18+)
*   Python (3.10+)
*   Supabase Account
*   NVIDIA NIM API Key (or OpenAI/Anthropic with minor config changes)

### 2. Backend Setup
```bash
cd backend
python -m venv venv
source venv/bin/activate  # venv\Scripts\activate on Windows
pip install -r requirements.txt
cp .env.example .env  # Add your keys
python -m uvicorn main:app --port 8001 --reload
```

### 3. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env.local  # Add your keys
npm run dev
```

## 🔐 Auth & API Configuration
VaultFlow.ai requires the following environment variables:
*   `NVIDIA_API_KEY`: For LLM and Embedding services.
*   `SUPABASE_URL` & `SUPABASE_SERVICE_KEY`: For database and auth.
*   `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: For Google OAuth and Picker.

## 📄 License
MIT License. Created by [Ghosty032](https://github.com/Ghosty032).

---
*Developed with ❤️ for the VibeCoding community.*
