"""
VaultFlow.ai — FastAPI Main Application
API gateway for file uploads, link submissions, and session management.
"""
import asyncio
from pathlib import Path
import io
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseDownload

from fastapi import FastAPI, UploadFile, File, BackgroundTasks, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from config import ALLOWED_EXTENSIONS, MAX_FILE_SIZE_MB, MAX_ITEMS_PER_SESSION
import database as db
import parsers
import embeddings
import concept_extractor
import graph_builder
import roadmap_generator
from fastapi import Depends, Header
import jwt  # PyJWT

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------

app = FastAPI(
    title="VaultFlow.ai API",
    version="0.1.0",
    description="Academic learning roadmap generator — backend API",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # Next.js dev server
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


class SessionResponse(BaseModel):
    session_id: str


async def _process_drive_item(item_id: str, file_id: str, access_token: str, filename: str):
    """Background task: download from Drive, then parse/embed."""
    try:
        await db.update_item_status(item_id, "processing")
        
        # 1. Initialize Drive service with the user's token
        from google.oauth2.credentials import Credentials
        creds = Credentials(token=access_token)
        service = build("drive", "v3", credentials=creds)

        # 2. Download file content
        request = service.files().get_media(fileId=file_id)
        file_stream = io.BytesIO()
        downloader = MediaIoBaseDownload(file_stream, request)
        
        done = False
        while not done:
            _, done = downloader.next_chunk()
            
        file_bytes = file_stream.getvalue()
        ext = _get_extension(filename)

        # 3. Parse and Store
        chunks = parsers.parse_file(file_bytes, filename, ext, item_id)
        if chunks:
            await db.insert_nir_chunks(chunks)
            await _embed_chunks(item_id)
            
        await db.update_item_status(item_id, "done")
    except Exception as e:
        await db.update_item_status(item_id, "error", str(e))


# ---------------------------------------------------------------------------
# Auth Dependency
# ---------------------------------------------------------------------------

async def get_current_user(authorization: str | None = Header(None)) -> tuple[str | None, str | None]:
    """
    Extracts user_id (sub) from Supabase JWT.
    Returns (user_id, raw_token).
    """
    if not authorization or not authorization.startswith("Bearer "):
        return None, None
    
    token = authorization.split(" ")[1]
    try:
        # We don't verify the signature here because Supabase does it at the DB level
        # but we decode it to get the 'sub' (User ID) for our logic.
        payload = jwt.decode(token, options={"verify_signature": False})
        return payload.get("sub"), token
    except Exception:
        return None, None


# ---------------------------------------------------------------------------
# Background tasks
# ---------------------------------------------------------------------------

async def _embed_chunks(item_id: str) -> None:
    """Generate embeddings for all chunks of an item."""
    chunks = await db.get_chunks_without_embeddings(item_id)
    if not chunks:
        return

    texts = [c["text_content"] for c in chunks]
    try:
        vecs = embeddings.generate_embeddings_batch(texts)
        for chunk, vec in zip(chunks, vecs):
            await db.update_chunk_embedding(chunk["chunk_id"], vec)
    except Exception as e:
        # Embedding failure is non-fatal — parsing still succeeded
        print(f"[WARN] Embedding failed for item {item_id}: {e}")


async def _process_file_item(item_id: str, file_bytes: bytes, filename: str, file_type: str):
    """Background task: parse a file, store NIR chunks, then embed."""
    try:
        await db.update_item_status(item_id, "processing")
        chunks = parsers.parse_file(file_bytes, filename, file_type, item_id)
        if chunks:
            await db.insert_nir_chunks(chunks)
            await _embed_chunks(item_id)
        await db.update_item_status(item_id, "done")
    except Exception as e:
        await db.update_item_status(item_id, "error", str(e))


async def _process_link_item(item_id: str, url: str, link_type: str):
    """Background task: parse a link, store NIR chunks, then embed."""
    try:
        await db.update_item_status(item_id, "processing")
        if link_type == "youtube":
            chunks = parsers.parse_youtube(url, item_id)
        else:
            chunks = await parsers.parse_webpage(url, item_id)
        if chunks:
            await db.insert_nir_chunks(chunks)
            await _embed_chunks(item_id)
        await db.update_item_status(item_id, "done")
    except Exception as e:
        await db.update_item_status(item_id, "error", str(e))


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


async def _get_or_create_session(session_id: str | None) -> str:
    """Return existing session_id or create a new session."""
    if session_id:
        return session_id
    session = await db.create_session()
    return session["id"]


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
    session_id: str | None = None,
    auth: tuple[str | None, str | None] = Depends(get_current_user),
):
    user_id, token = auth
    if not session_id:
        session = await db.create_session(user_id=user_id, auth_token=token)
        session_id = session["id"]
    # Validate file types
    for f in files:
        ext = _get_extension(f.filename or "")
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type: .{ext}. Allowed: {', '.join(ALLOWED_EXTENSIONS)}",
            )

    sid = await _get_or_create_session(session_id)
    await _check_session_capacity(sid, len(files))

    for f in files:
        ext = _get_extension(f.filename or "")
        file_bytes = await f.read()

        # Check file size
        size_mb = len(file_bytes) / (1024 * 1024)
        if size_mb > MAX_FILE_SIZE_MB:
            raise HTTPException(
                status_code=400,
                detail=f"File {f.filename} is {size_mb:.1f} MB, max is {MAX_FILE_SIZE_MB} MB.",
            )

        item = await db.create_item(
            session_id=sid,
            item_type="file",
            original_name=f.filename,
            file_type=ext,
        )
        background_tasks.add_task(_process_file_item, item["id"], file_bytes, f.filename, ext)

    return SessionResponse(session_id=sid)


@app.post("/upload/links", response_model=SessionResponse)
async def upload_links(
    background_tasks: BackgroundTasks,
    request: LinksRequest,
):
    """Accept a list of URLs (YouTube + web pages) and queue for parsing."""
    if not request.urls:
        raise HTTPException(status_code=400, detail="No URLs provided.")

    sid = await _get_or_create_session(request.session_id)
    await _check_session_capacity(sid, len(request.urls))

    for url in request.urls:
        link_type = _classify_url(url)
        item = await db.create_item(
            session_id=sid,
            item_type=link_type,
            original_name=url,
            file_type=None,
        )
        background_tasks.add_task(_process_link_item, item["id"], url, link_type)

    return SessionResponse(session_id=sid)


@app.post("/upload/drive", response_model=SessionResponse)
async def upload_drive(
    background_tasks: BackgroundTasks,
    request: DriveRequest,
    auth: tuple[str | None, str | None] = Depends(get_current_user),
):
    """Accept a Google Drive file ID + token and queue for download/parsing."""
    user_id, token = auth
    if not request.session_id:
        session = await db.create_session(user_id=user_id, auth_token=token)
        sid = session["id"]
    else:
        sid = request.session_id

    item = await db.create_item(
        session_id=sid,
        item_type="google_drive",
        original_name=request.file_name,
        drive_file_id=request.file_id,
        auth_token=token
    )
    
    background_tasks.add_task(
        _process_drive_item, 
        item["id"], 
        request.file_id, 
        request.access_token, 
        request.file_name
    )

    return SessionResponse(session_id=sid)


@app.get("/status/{item_id}")
async def get_item_status(item_id: str):
    """Poll parse status for a single item."""
    item = await db.get_item(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found.")
    return {
        "id": item["id"],
        "status": item["status"],
        "original_name": item.get("original_name"),
        "error_message": item.get("error_message"),
    }


@app.get("/session/{session_id}")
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


@app.get("/nir/{session_id}")
async def get_nir_chunks(session_id: str):
    """Retrieve all NIR chunks for a completed session."""
    chunks = await db.get_session_nir_chunks(session_id)
    return {"session_id": session_id, "total_chunks": len(chunks), "chunks": chunks}


@app.get("/search/{session_id}")
async def search_chunks(session_id: str, q: str, top_n: int = 10):
    """Semantic search across a session's NIR chunks."""
    if not q.strip():
        raise HTTPException(status_code=400, detail="Query parameter 'q' is required.")

    query_vec = embeddings.generate_query_embedding(q)
    results = await db.semantic_search(session_id, query_vec, top_n)
    return {
        "session_id": session_id,
        "query": q,
        "results": results,
    }


# ---------------------------------------------------------------------------
# Phase 3: Concept extraction + prerequisite graph
# ---------------------------------------------------------------------------

@app.post("/concepts/{session_id}")
async def extract_session_concepts(session_id: str):
    """
    Extract concepts from a session's NIR chunks using the LLM,
    build a prerequisite graph, and return the result.
    """
    import concept_extractor
    import graph_builder

    # 1. Get all NIR chunks for the session
    chunks = await db.get_session_nir_chunks(session_id)
    if not chunks:
        raise HTTPException(status_code=404, detail="No NIR chunks found for this session.")

    # 2. Extract concepts via LLM (pass 1)
    concepts = concept_extractor.extract_concepts(chunks)
    if not concepts:
        raise HTTPException(status_code=500, detail="LLM failed to extract concepts.")

    # 3. Build similarity hints using embeddings
    similarity_hints: list[dict] = []
    try:
        for i, c1 in enumerate(concepts):
            for c2 in concepts[i + 1 :]:
                # Use concept name as the query against all chunks
                vec1 = embeddings.generate_query_embedding(c1["concept"])
                vec2 = embeddings.generate_query_embedding(c2["concept"])
                # Cosine similarity between concept embeddings
                dot = sum(a * b for a, b in zip(vec1, vec2))
                mag1 = sum(a * a for a in vec1) ** 0.5
                mag2 = sum(a * a for a in vec2) ** 0.5
                score = dot / (mag1 * mag2) if mag1 and mag2 else 0
                if score > 0.7:  # High similarity threshold
                    similarity_hints.append({
                        "concept_a": c1["concept"],
                        "concept_b": c2["concept"],
                        "score": score,
                    })
    except Exception:
        pass  # Similarity hints are optional

    # 4. Refine prerequisites via LLM (pass 2)
    refined = concept_extractor.refine_prerequisites(concepts, similarity_hints)

    # 5. Build the graph
    G = graph_builder.build_graph(refined)
    graph_data = graph_builder.get_graph_data(G)

    # 6. Store edges in database
    edges = graph_builder.get_graph_edges(G)
    if edges:
        await db.insert_concept_edges(session_id, edges, refined)

    return {
        "session_id": session_id,
        "graph": graph_data,
    }


@app.get("/graph/{session_id}")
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

@app.post("/roadmap/{session_id}")
async def generate_session_roadmap(
    session_id: str,
    auth: tuple[str | None, str | None] = Depends(get_current_user)
):
    user_id, token = auth
    # 1. Get NIR chunks
    chunks = await db.get_session_nir_chunks(session_id)
    if not chunks:
        raise HTTPException(status_code=404, detail="No NIR chunks found for this session.")

    # 2. Check if concept graph already exists
    existing_graph = await db.get_concept_graph(session_id)

    graph_data = None
    if existing_graph:
        print(f"[{session_id}] Existing graph found. Rebuilding GraphData structure for UI...")
        concepts = existing_graph.get("concepts", [])
        G = graph_builder.build_graph(concepts)
        graph_data = graph_builder.get_graph_data(G)
    else:
        # 3. If no existing graph, trigger extraction (Phase 2 -> 3)
        print(f"[{session_id}] No existing graph found. Starting Concept Extraction pass...")
        concepts = concept_extractor.extract_concepts(chunks)
        print(f"[{session_id}] Concept extraction complete. Extracted {len(concepts)} concepts.")
        if not concepts:
            raise HTTPException(status_code=500, detail="LLM failed to extract concepts.")

        # Build similarity hints
        similarity_hints: list[dict] = []
        try:
            for i, c1 in enumerate(concepts):
                for c2 in concepts[i + 1 :]:
                    vec1 = embeddings.generate_query_embedding(c1["concept"])
                    vec2 = embeddings.generate_query_embedding(c2["concept"])
                    dot = sum(a * b for a, b in zip(vec1, vec2))
                    mag1 = sum(a * a for a in vec1) ** 0.5
                    mag2 = sum(a * a for a in vec2) ** 0.5
                    score = dot / (mag1 * mag2) if mag1 and mag2 else 0
                    if score > 0.7:
                        similarity_hints.append({
                            "concept_a": c1["concept"],
                            "concept_b": c2["concept"],
                            "score": score,
                        })
        except Exception:
            pass

        refined = concept_extractor.refine_prerequisites(concepts, similarity_hints)
        G = graph_builder.build_graph(refined)
        print(f"[{session_id}] Building concept graph...")
        graph_data = graph_builder.get_graph_data(G)
        print(f"[{session_id}] Graph built successfully: {len(graph_data['nodes'])} nodes, {len(graph_data['edges'])} edges.")

        edges = graph_builder.get_graph_edges(G)
        if edges:
            await db.insert_concept_edges(session_id, edges, refined)

    # 4. Synthesize roadmap using Qwen/Llama (Phase 4)
    print(f"[{session_id}] Commencing Roadmap Generation using LLM...")
    try:
        roadmap = roadmap_generator.generate_roadmap(graph_data, chunks)
        print(f"[{session_id}] Roadmap generated successfully with {len(roadmap)} steps.")
        # Persist
        await db.store_roadmap(session_id, roadmap, user_id=user_id, auth_token=token)
    except Exception as e:
        print(f"[{session_id}] Roadmap generation failed: {e}")
        raise HTTPException(status_code=500, detail=str(e))

    return {
        "session_id": session_id,
        "graph": graph_data,
        "roadmap": roadmap,
    }


@app.get("/roadmap/{session_id}")
async def get_session_roadmap(
    session_id: str,
    auth: tuple[str | None, str | None] = Depends(get_current_user)
):
    user_id, token = auth
    roadmap = await db.get_roadmap(session_id, user_id=user_id, auth_token=token)
    if not roadmap:
        raise HTTPException(
            status_code=404,
            detail="No roadmap found or unauthorized access.",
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


# ---------------------------------------------------------------------------
# Phase 5: Q&A Agent (SSE streaming)
# ---------------------------------------------------------------------------

@app.get("/qa/{session_id}")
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
        query_vec = embeddings.generate_query_embedding(q)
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
async def get_history(
    auth: tuple[str | None, str | None] = Depends(get_current_user)
):
    """Retrieve all roadmaps generated by the current user."""
    user_id, token = auth
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentication required for history.")
    
    history = await db.get_user_roadmaps(user_id, auth_token=token)
    return history


@app.get("/health")
async def health():
    """Simple health check."""
    return {"status": "ok", "service": "vaultflow-api"}

