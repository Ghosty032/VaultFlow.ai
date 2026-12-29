"""
VaultFlow.ai — Q&A Agent
Conversational agent grounded in uploaded content.
Uses vector search to retrieve relevant NIR chunks, then streams
the LLM response via SSE.
"""
import json
from openai import OpenAI

from config import LLM_EXTRA_BODY, LLM_TIMEOUT_SECONDS, NVIDIA_NIM_API_KEY, NVIDIA_NIM_BASE_URL, NVIDIA_LLM_MODEL

_client: OpenAI | None = None


def _get_client() -> OpenAI:
    global _client
    if _client is None:
        _client = OpenAI(
            api_key=NVIDIA_NIM_API_KEY,
            base_url=NVIDIA_NIM_BASE_URL,
            timeout=LLM_TIMEOUT_SECONDS,
            max_retries=1,
        )
    return _client


QA_SYSTEM_PROMPT = """\
You are a helpful academic study assistant for VaultFlow.ai. You answer questions STRICTLY based on the provided study material chunks. 

Rules:
1. ONLY answer using information from the provided chunks below.
2. Always cite the source using the pointer in brackets, e.g. [Week3_Notes.pdf — Page 5].
3. If the chunks don't contain enough information to answer, say "I don't have enough information in your uploaded materials to answer this question."
4. Keep answers clear, concise, and student-friendly.
5. Use markdown formatting for readability.
"""


def build_context(chunks: list[dict]) -> str:
    """Format retrieved chunks as context for the LLM."""
    context = ""
    for c in chunks:
        pointer = c.get("pointer", c.get("source_ref", "unknown"))
        text = c.get("text_content", "")
        context += f"\n---\n[{pointer}]\n{text}\n"
    return context


def answer_question_stream(question: str, context_chunks: list[dict]):
    """
    Generator that yields SSE-formatted tokens.
    Used by the FastAPI SSE endpoint.
    """
    client = _get_client()
    context = build_context(context_chunks)

    messages = [
        {"role": "system", "content": QA_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": f"STUDY MATERIAL CONTEXT:\n{context}\n\nSTUDENT QUESTION: {question}",
        },
    ]

    stream = client.chat.completions.create(
        model=NVIDIA_LLM_MODEL,
        extra_body=LLM_EXTRA_BODY,
        messages=messages,
        temperature=0.3,
        max_tokens=2000,
        stream=True,
    )

    for chunk in stream:
        if chunk.choices and chunk.choices[0].delta.content:
            token = chunk.choices[0].delta.content
            yield f"data: {json.dumps({'token': token})}\n\n"

    yield "data: [DONE]\n\n"
