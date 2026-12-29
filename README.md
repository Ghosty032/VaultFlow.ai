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
*   **User Accounts:** Sign in with Google.

## 🛠️ Tech Stack
*   **Frontend:** Next.js 14, React, Tailwind CSS, React Flow, Zustand, React Query.
*   **Backend:** FastAPI (Python), NVIDIA NIM API (Llama-3.1-8B, Embeddings), PyMuPDF.
*   **Database:** PostgreSQL (no extensions needed).

## 📦 Getting Started

### 1. Prerequisites
*   Node.js (v18+)
*   Python (3.11+)
*   PostgreSQL (14+)
*   Google OAuth client ID (for sign-in and Drive import)
*   NVIDIA NIM API Key (or OpenAI/Anthropic with minor config changes)

### 2. Backend Setup
The API creates its tables on first start; you only need to create an empty database.
```bash
createdb -U postgres vaultflow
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
Backend (`backend/.env`):
*   `DATABASE_URL`: PostgreSQL connection string.
*   `NVIDIA_NIM_API_KEY`: For the LLM. Embeddings run locally; the model (about 65 MB) downloads on first use.
*   `GOOGLE_CLIENT_ID`: For verifying Google sign-in.
*   `ALLOWED_ORIGINS`: Addresses the site runs on, separated by commas. `http://localhost:3000,http://localhost:3001` by default.

Frontend (`frontend/.env.local`):
*   `NEXT_PUBLIC_API_URL`: Backend address, `http://localhost:8001` by default.
*   `NEXT_PUBLIC_GOOGLE_CLIENT_ID`: Same value as `GOOGLE_CLIENT_ID`.
*   `NEXT_PUBLIC_GOOGLE_API_KEY`: For the Google Drive picker.

In the Google Cloud console, add the address the site runs on (such as `http://localhost:3000`) as an authorized JavaScript origin for the client ID.

Roadmaps made while signed in can only be opened by that account. Ones made without signing in can be opened by anyone with the link, until the browser that made them adds them to an account.

Progress and quick check scores are saved to the account when signed in, and in the browser otherwise. Progress made before signing in moves to the account when the roadmap is next opened.

## 📄 License
MIT License. Created by [Ghosty032](https://github.com/Ghosty032).

---
*Developed with ❤️ for the VibeCoding community.*
