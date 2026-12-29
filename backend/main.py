"""
VaultFlow.ai — FastAPI Main Application
API gateway for file uploads, link submissions, and session management.
"""
import asyncio
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import datetime
from functools import partial
from pathlib import Path
import io
import secrets
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload

from fastapi import FastAPI, UploadFile, File, Form, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import AwareDatetime, BaseModel, Field, model_validator

from config import ALLOWED_EXTENSIONS, ALLOWED_ORIGINS, MAX_FILE_SIZE_MB, MAX_ITEMS_PER_SESSION
import auth
from auth import get_current_user, hash_token, require_user
import database as db
import parsers
import embeddings
import concept_extractor
import graph_builder
import quiz_generator
import roadmap_generator
from fastapi import Depends

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(_: FastAPI):
    await db.connect()
    yield
    await db.disconnect()


app = FastAPI(
    title="VaultFlow.ai API",
    version="0.1.0",
    description="Academic learning roadmap generator — backend API",
    lifespan=lifespan,
)
app.include_router(auth.router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Request / Response Schemas
# ---------------------------------------------------------------------------

class LinksRequest(BaseModel):
    session_id: str | None = None
    urls: list[str]


class DriveRequest(BaseModel):
    session_id: str | None = None
    file_id: str
    access_token: str
    file_name: str


class QuizRequest(BaseModel):
    concept: str


class Score(BaseModel):
    right: int = Field(ge=0)
    total: int = Field(ge=1, le=100)

    @model_validator(mode="after")
    def _check_right(self):
        if self.right > self.total:
            raise ValueError("right can't be more than total")
        return self


class StepProgress(BaseModel):
    concept: str = Field(min_length=1, max_length=500)
    learned_at: AwareDatetime | None  # None marks it as not learned
    score: Score | None = None


class ProgressRequest(BaseModel):
    steps: list[StepProgress] = Field(max_length=200)


class ClaimRequest(BaseModel):
    claim_token: str = Field(max_length=100)


class SessionResponse(BaseModel):
    session_id: str
    # Only when a session is created without signing in: the key for adding it to an account later
    claim_token: str | None = None


# ---------------------------------------------------------------------------
# Background tasks
# ---------------------------------------------------------------------------

def _parse_drive_file(file_id: str, access_token: str, filename: str, item_id: str) -> list[dict]:
    """Download a file from Drive with the user's token and parse it."""
    from google.oauth2.credentials import Credentials

    service = build("drive", "v3", credentials=Credentials(token=access_token))
    file_stream = io.BytesIO()
    downloader = MediaIoBaseDownload(file_stream, service.files().get_media(fileId=file_id))
    done = False
    while not done:
        _, done = downloader.next_chunk()

    return parsers.parse_file(file_stream.getvalue(), filename, _get_extension(filename), item_id)


async def _process_item(item_id: str, parse: Callable[[], Awaitable[list[dict]]]) -> None:
    """
    Background task: parse an item, embed its text and store both.
    An item is only "done" once it can be searched; a failed one leaves nothing behind.
    """
    try:
        await db.update_item_status(item_id, "processing")
        chunks = await parse()
        if not chunks:
            raise ValueError("No readable text found.")
        try:
            vectors = await asyncio.to_thread(
                embeddings.generate_embeddings_batch, [c["text_content"] for c in chunks]
            )
        except Exception as e:
            raise RuntimeError(f"Could not prepare this for search: {e}") from e
        await db.insert_nir_chunks(chunks, vectors)
        await db.update_item_status(item_id, "done")
    except Exception as e:
        await db.update_item_status(item_id, "error", str(e) or type(e).__name__)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_extension(filename: str) -> str:
    """Return the lowercase file extension without the dot."""
    return Path(filename).suffix.lstrip(".").lower()


def _classify_url(url: str) -> str:
    """Return 'youtube' or 'webpage' based on the URL."""
    if "youtube.com" in url or "youtu.be" in url:
        return "youtube"
    return "webpage"


async def _can_open_session(session_id: str, user: dict | None) -> bool:
    """A signed-in user's session is theirs alone. One made without signing in is open to anyone with the link."""
    session = await db.get_session(session_id)
    if not session:
        return False
    owner_id = session["user_id"]
    return owner_id is None or (user is not None and user["id"] == owner_id)


async def _require_session_access(session_id: str, user: dict | None = Depends(get_current_user)) -> None:
    """Every endpoint that takes a session ID must go through this check."""
    if not await _can_open_session(session_id, user):
        # The same answer either way, so it doesn't reveal which sessions exist
        raise HTTPException(status_code=403, detail="This roadmap doesn't exist, or it belongs to another account.")


async def _get_or_create_session(session_id: str | None, user: dict | None) -> SessionResponse:
    """Return the given session if the user can open it, or create one when none was given."""
    if session_id:
        await _require_session_access(session_id, user)
        return SessionResponse(session_id=session_id)
    if user:
        session = await db.create_session(user_id=user["id"])
        return SessionResponse(session_id=session["id"])
    claim_token = secrets.token_urlsafe(32)
    session = await db.create_session(claim_hash=hash_token(claim_token))
    return SessionResponse(session_id=session["id"], claim_token=claim_token)


async def _check_session_capacity(session_id: str, new_count: int):
    """Raise if adding new_count items would exceed the session limit."""
    existing = await db.get_session_items(session_id)
    total = len(existing) + new_count
    if total > MAX_ITEMS_PER_SESSION:
        remaining = MAX_ITEMS_PER_SESSION - len(existing)
        raise HTTPException(
            status_code=400,
            detail=f"Session limit is {MAX_ITEMS_PER_SESSION} items. "
                   f"You have {len(existing)} items, can add {remaining} more.",
        )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@app.post("/upload/files", response_model=SessionResponse)
async def upload_files(
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    session_id: str | None = Form(None),
    user: dict | None = Depends(get_current_user),
):
    """Accept files and queue them for parsing. Rejects the whole batch if any file isn't allowed."""
    for f in files:
        ext = _get_extension(f.filename or "")
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type: .{ext}. Allowed: {', '.join(ALLOWED_EXTENSIONS)}",
            )
        size_mb = (f.size or 0) / (1024 * 1024)
        if size_mb > MAX_FILE_SIZE_MB:
            raise HTTPException(
                status_code=400,
                detail=f"File {f.filename} is {size_mb:.1f} MB, max is {MAX_FILE_SIZE_MB} MB.",
            )

    session = await _get_or_create_session(session_id, user)
    sid = session.session_id
    await _check_session_capacity(sid, len(files))

    for f in files:
        ext = _get_extension(f.filename or "")
        file_bytes = await f.read()
        item = await db.create_item(
            session_id=sid,
            item_type="file",
            original_name=f.filename,
            file_type=ext,
        )
        parse = partial(asyncio.to_thread, parsers.parse_file, file_bytes, f.filename, ext, item["id"])
        background_tasks.add_task(_process_item, item["id"], parse)

    return session


@app.post("/upload/links", response_model=SessionResponse)
async def upload_links(
    background_tasks: BackgroundTasks,
    request: LinksRequest,
    user: dict | None = Depends(get_current_user),
):
    """Accept a list of URLs (YouTube + web pages) and queue for parsing."""
    if not request.urls:
        raise HTTPException(status_code=400, detail="No URLs provided.")

    session = await _get_or_create_session(request.session_id, user)
    sid = session.session_id
    await _check_session_capacity(sid, len(request.urls))

    for url in request.urls:
        link_type = _classify_url(url)
        item = await db.create_item(
            session_id=sid,
            item_type=link_type,
            original_name=url,
            file_type=None,
        )
        if link_type == "youtube":
            parse = partial(asyncio.to_thread, parsers.parse_youtube, url, item["id"])
        else:
            parse = partial(parsers.parse_webpage, url, item["id"])
        background_tasks.add_task(_process_item, item["id"], parse)

    return session


@app.post("/upload/drive", response_model=SessionResponse)
async def upload_drive(
    background_tasks: BackgroundTasks,
    request: DriveRequest,
    user: dict | None = Depends(get_current_user),
):
    """Accept a Google Drive file ID + token and queue for download/parsing."""
    session = await _get_or_create_session(request.session_id, user)
    sid = session.session_id
    await _check_session_capacity(sid, 1)

    item = await db.create_item(
        session_id=sid,
        item_type="google_drive",
        original_name=request.file_name,
        drive_file_id=request.file_id,
    )
    parse = partial(
        asyncio.to_thread,
        _parse_drive_file, request.file_id, request.access_token, request.file_name, item["id"],
    )
    background_tasks.add_task(_process_item, item["id"], parse)

    return session


@app.get("/status/{item_id}")
async def get_item_status(item_id: str, user: dict | None = Depends(get_current_user)):
    """Poll parse status for a single item."""
    item = await db.get_item(item_id)
    if not item or not await _can_open_session(item["session_id"], user):
        raise HTTPException(status_code=404, detail="Item not found.")
    return {
        "id": item["id"],
        "status": item["status"],
        "original_name": item.get("original_name"),
        "error_message": item.get("error_message"),
    }


@app.get("/session/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_session(session_id: str):
    """Get all items and statuses for a session."""
    items = await db.get_session_items(session_id)
    if not items:
        raise HTTPException(status_code=404, detail="Session not found or has no items.")

    total = len(items)
    done = sum(1 for i in items if i["status"] == "done")
    errors = sum(1 for i in items if i["status"] == "error")
    processing = sum(1 for i in items if i["status"] == "processing")

    # Overall status
    if errors > 0 and done + errors == total:
        overall = "done_with_errors"
    elif done == total:
        overall = "done"
    elif processing > 0 or done > 0:
        overall = "processing"
    else:
        overall = "pending"

    return {
        "session_id": session_id,
        "status": overall,
        "total_items": total,
        "done": done,
        "processing": processing,
        "errors": errors,
        "items": [
            {
                "id": i["id"],
                "original_name": i.get("original_name"),
                "item_type": i.get("item_type"),
                "file_type": i.get("file_type"),
                "status": i["status"],
                "error_message": i.get("error_message"),
            }
            for i in items
        ],
    }


@app.post("/claim/{session_id}", status_code=204, dependencies=[Depends(_require_session_access)])
async def claim_session(session_id: str, request: ClaimRequest, user: dict = Depends(require_user)):
    """Add a session made without signing in to the current user's account, which makes it private."""
    # The link alone isn't enough: anyone it was shared with could take the roadmap from its maker
    if not await db.claim_session(session_id, user["id"], hash_token(request.claim_token)):
        raise HTTPException(status_code=403, detail="Only the browser that made this roadmap can add it to an account.")


@app.get("/nir/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_nir_chunks(session_id: str):
    """Retrieve all NIR chunks for a completed session."""
    chunks = await db.get_session_nir_chunks(session_id)
    return {"session_id": session_id, "total_chunks": len(chunks), "chunks": chunks}


@app.get("/search/{session_id}", dependencies=[Depends(_require_session_access)])
async def search_chunks(session_id: str, q: str, top_n: int = 10):
    """Semantic search across a session's NIR chunks."""
    if not q.strip():
        raise HTTPException(status_code=400, detail="Query parameter 'q' is required.")

    query_vec = await asyncio.to_thread(embeddings.generate_query_embedding, q)
    results = await db.semantic_search(session_id, query_vec, top_n)
    return {
        "session_id": session_id,
        "query": q,
        "results": results,
    }


# ---------------------------------------------------------------------------
# Phase 3: Concept extraction + prerequisite graph
# ---------------------------------------------------------------------------

async def _build_concept_graph(session_id: str, chunks: list[dict], materials_at: datetime | None) -> dict:
    """Extract concepts with the LLM, work out prerequisites, and store the graph."""
    print(f"[{session_id}] Extracting concepts...")
    concepts = await asyncio.to_thread(concept_extractor.extract_concepts, chunks)
    if not concepts:
        raise HTTPException(status_code=500, detail="LLM failed to extract concepts.")

    try:
        hints = await asyncio.to_thread(embeddings.similarity_hints, [c["concept"] for c in concepts])
    except Exception as e:
        print(f"[{session_id}] Continuing without similarity hints: {e}")
        hints = []

    refined = await asyncio.to_thread(concept_extractor.refine_prerequisites, concepts, hints)
    G = graph_builder.build_graph(refined)
    graph_data = graph_builder.get_graph_data(G)
    print(f"[{session_id}] Graph built: {len(graph_data['nodes'])} nodes, {len(graph_data['edges'])} edges.")

    edges = graph_builder.get_graph_edges(G)
    if edges:
        await db.insert_concept_edges(session_id, edges, refined, materials_at)
    return graph_data


@app.post("/concepts/{session_id}", dependencies=[Depends(_require_session_access)])
async def extract_session_concepts(session_id: str):
    """
    Extract concepts from a session's NIR chunks using the LLM,
    build a prerequisite graph, and return the result.
    """
    materials_at = await db.get_materials_version(session_id)
    chunks = await db.get_session_nir_chunks(session_id)
    if not chunks:
        raise HTTPException(status_code=404, detail="No NIR chunks found for this session.")

    return {
        "session_id": session_id,
        "graph": await _build_concept_graph(session_id, chunks, materials_at),
    }


@app.get("/graph/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_session_graph(session_id: str):
    """Retrieve the stored concept graph for a session."""
    graph = await db.get_concept_graph(session_id)
    if not graph:
        raise HTTPException(
            status_code=404,
            detail="No concept graph found. Call POST /concepts/{session_id} first.",
        )
    return {"session_id": session_id, "graph": graph}


# ---------------------------------------------------------------------------
# Phase 4: Roadmap generation
# ---------------------------------------------------------------------------

# Roadmaps being built right now, so a page refresh joins the one in progress
# instead of paying for a second. Keyed by materials too: added files need their own.
_generating: dict[tuple[str, datetime | None], asyncio.Task] = {}


async def _generate_roadmap(session_id: str, user_id: str | None, materials_at: datetime | None) -> dict:
    chunks = await db.get_session_nir_chunks(session_id)
    if not chunks:
        raise HTTPException(status_code=404, detail="No NIR chunks found for this session.")

    existing_graph = await db.get_concept_graph(session_id)
    if existing_graph:
        G = graph_builder.build_graph(existing_graph["concepts"])
        graph_data = graph_builder.get_graph_data(G)
    else:
        graph_data = await _build_concept_graph(session_id, chunks, materials_at)

    print(f"[{session_id}] Generating roadmap...")
    roadmap = await asyncio.to_thread(roadmap_generator.generate_roadmap, graph_data, chunks)
    if not roadmap:
        raise HTTPException(status_code=500, detail="LLM failed to generate a roadmap.")
    print(f"[{session_id}] Roadmap generated with {len(roadmap)} steps.")
    await db.store_roadmap(session_id, roadmap, user_id, materials_at)

    return {
        "session_id": session_id,
        "graph": graph_data,
        "roadmap": roadmap,
    }


@app.post("/roadmap/{session_id}", dependencies=[Depends(_require_session_access)])
async def generate_session_roadmap(
    session_id: str,
    user: dict | None = Depends(get_current_user),
):
    """Build a roadmap, or wait for the one already being built for the same materials."""
    key = (session_id, await db.get_materials_version(session_id))
    task = _generating.get(key)
    if task is None:
        task = asyncio.create_task(_generate_roadmap(session_id, user["id"] if user else None, key[1]))
        _generating[key] = task
        task.add_done_callback(lambda _: _generating.pop(key, None))
    try:
        # shield: one caller leaving must not cancel it for the others
        return await asyncio.shield(task)
    except HTTPException:
        raise
    except Exception as e:
        print(f"[{session_id}] Roadmap generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.get("/roadmap/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_session_roadmap(session_id: str):
    roadmap = await db.get_roadmap(session_id)
    if not roadmap:
        raise HTTPException(
            status_code=404,
            detail="No roadmap found.",
        )
    graph_raw = await db.get_concept_graph(session_id)
    
    graph_data = None
    if graph_raw:
        concepts = graph_raw.get("concepts", [])
        G = graph_builder.build_graph(concepts)
        graph_data = graph_builder.get_graph_data(G)

    return {
        "session_id": session_id,
        "graph": graph_data,
        "roadmap": roadmap,
    }


@app.post("/quiz/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_step_quiz(session_id: str, request: QuizRequest):
    """Return a few questions about a roadmap step, writing them the first time they're asked for."""
    materials_at = await db.get_materials_version(session_id)
    steps = await db.get_roadmap(session_id) or []
    step = next((s for s in steps if s.get("concept") == request.concept), None)
    if step is None:
        raise HTTPException(status_code=404, detail="That step isn't in this roadmap.")

    questions = await db.get_quiz(session_id, request.concept)
    if not questions:
        # The page the step points to, plus whatever else covers the concept,
        # except pages that belong to other steps
        query_vec = await asyncio.to_thread(embeddings.generate_query_embedding, request.concept)
        related = await db.semantic_search(session_id, query_vec, top_n=3)
        chunks = await db.get_session_nir_chunks(session_id)
        source = [c for c in chunks if c["pointer"] == step.get("pointer")]
        elsewhere = {s.get("pointer") for s in steps}
        extra = [c for c in related if c["pointer"] not in elsewhere]
        notes = [*source, *extra] or related
        try:
            questions = await asyncio.to_thread(quiz_generator.generate_quiz, request.concept, notes)
        except Exception as e:
            print(f"[{session_id}] Quiz generation failed: {e}")
            questions = []
        if not questions:
            raise HTTPException(status_code=502, detail="Questions couldn't be written for this step.")
        await db.store_quiz(session_id, request.concept, questions, materials_at)

    return {"concept": request.concept, "questions": questions}


@app.get("/progress/{session_id}", dependencies=[Depends(_require_session_access)])
async def get_progress(session_id: str, user: dict = Depends(require_user)):
    """Get the current user's progress through a roadmap."""
    return {"steps": await db.get_progress(user["id"], session_id)}


@app.put("/progress/{session_id}", dependencies=[Depends(_require_session_access)])
async def save_progress(session_id: str, request: ProgressRequest, user: dict = Depends(require_user)):
    """Save the given steps, leave the others alone, and return the full progress."""
    await db.save_progress(user["id"], session_id, [s.model_dump() for s in request.steps])
    return {"steps": await db.get_progress(user["id"], session_id)}


# ---------------------------------------------------------------------------
# Phase 5: Q&A Agent (SSE streaming)
# ---------------------------------------------------------------------------

@app.get("/qa/{session_id}", dependencies=[Depends(_require_session_access)])
async def qa_stream(session_id: str, q: str):
    """
    Answer a question grounded in the session's content.
    Streams tokens via Server-Sent Events.
    """
    from fastapi.responses import StreamingResponse
    import qa_agent

    if not q.strip():
        raise HTTPException(status_code=400, detail="Query parameter 'q' is required.")

    # 1. Retrieve relevant chunks via vector search
    try:
        query_vec = await asyncio.to_thread(embeddings.generate_query_embedding, q)
        context_chunks = await db.semantic_search(session_id, query_vec, top_n=8)
    except Exception:
        # Fallback: use all chunks if search fails
        context_chunks = await db.get_session_nir_chunks(session_id)
        context_chunks = context_chunks[:15]  # Limit context size

    if not context_chunks:
        raise HTTPException(status_code=404, detail="No content found for this session.")

    # 2. Stream the response
    return StreamingResponse(
        qa_agent.answer_question_stream(q, context_chunks),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/history")
async def get_history(user: dict = Depends(require_user)):
    """Retrieve all roadmaps generated by the current user."""
    return await db.get_user_roadmaps(user["id"])


@app.get("/health")
async def health():
    """Simple health check."""
    return {"status": "ok", "service": "vaultflow-api"}

