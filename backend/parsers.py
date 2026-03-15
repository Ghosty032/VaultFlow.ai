"""
VaultFlow.ai — File & Link Parsers
Each parser takes raw content and returns a list of NIR chunk dicts.
Pointers are ALWAYS Python-generated — never LLM-generated.
"""
import io
import re
import uuid
from urllib.parse import urlparse

import fitz  # PyMuPDF
import docx
from pptx import Presentation
import webvtt
import mistletoe
from mistletoe.ast_renderer import AstRenderer
from bs4 import BeautifulSoup
import httpx


# ---------------------------------------------------------------------------
# Helper
# ---------------------------------------------------------------------------

def _chunk(
    item_id: str,
    source_ref: str,
    source_type: str,
    pointer: str,
    text: str,
    seq: int,
    heading_level: int | None = None,
) -> dict:
    """Build a single NIR chunk dict ready for DB insertion."""
    return {
        "chunk_id": str(uuid.uuid4()),
        "item_id": item_id,
        "source_ref": source_ref,
        "source_type": source_type,
        "pointer": pointer,
        "text_content": text.strip(),
        "heading_level": heading_level,
        "sequence_index": seq,
    }


# ---------------------------------------------------------------------------
# 1. PDF — PyMuPDF
# ---------------------------------------------------------------------------

def parse_pdf(file_bytes: bytes, filename: str, item_id: str) -> list[dict]:
    """Extract text per page from a PDF. Returns NIR chunks."""
    doc = fitz.open(stream=file_bytes, filetype="pdf")
    chunks: list[dict] = []
    for page_num in range(len(doc)):
        page = doc.load_page(page_num)
        text = page.get_text()
        if text.strip():
            chunks.append(
                _chunk(
                    item_id=item_id,
                    source_ref=filename,
                    source_type="pdf",
                    pointer=f"{filename} — Page {page_num + 1}",
                    text=text,
                    seq=page_num,
                )
            )
    doc.close()
    return chunks


# ---------------------------------------------------------------------------
# 2. DOCX — python-docx
# ---------------------------------------------------------------------------

def parse_docx(file_bytes: bytes, filename: str, item_id: str) -> list[dict]:
    """Extract text by paragraph/heading from a DOCX file."""
    document = docx.Document(io.BytesIO(file_bytes))
    chunks: list[dict] = []
    current_section = "Introduction"
    section_texts: list[str] = []
    seq = 0

    def _flush():
        nonlocal seq, section_texts
        if section_texts:
            combined = "\n".join(section_texts)
            if combined.strip():
                chunks.append(
                    _chunk(
                        item_id=item_id,
                        source_ref=filename,
                        source_type="docx",
                        pointer=f"{filename} — {current_section}",
                        text=combined,
                        seq=seq,
                    )
                )
                seq += 1
            section_texts = []

    for para in document.paragraphs:
        if para.style.name.startswith("Heading"):
            _flush()
            current_section = para.text.strip() or current_section
        else:
            if para.text.strip():
                section_texts.append(para.text.strip())

    _flush()  # flush last section
    return chunks


# ---------------------------------------------------------------------------
# 3. PPTX — python-pptx
# ---------------------------------------------------------------------------

def parse_pptx(file_bytes: bytes, filename: str, item_id: str) -> list[dict]:
    """Extract text + speaker notes per slide from a PPTX file."""
    prs = Presentation(io.BytesIO(file_bytes))
    chunks: list[dict] = []
    for slide_num, slide in enumerate(prs.slides, start=1):
        texts: list[str] = []
        # Slide text
        for shape in slide.shapes:
            if shape.has_text_frame:
                for paragraph in shape.text_frame.paragraphs:
                    line = paragraph.text.strip()
                    if line:
                        texts.append(line)
        # Speaker notes
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                texts.append(f"[Speaker Notes] {notes}")

        if texts:
            chunks.append(
                _chunk(
                    item_id=item_id,
                    source_ref=filename,
                    source_type="pptx",
                    pointer=f"{filename} — Slide {slide_num}",
                    text="\n".join(texts),
                    seq=slide_num - 1,
                )
            )
    return chunks


# ---------------------------------------------------------------------------
# 4. VTT / SRT — webvtt-py
# ---------------------------------------------------------------------------

def parse_vtt(file_bytes: bytes, filename: str, item_id: str) -> list[dict]:
    """Parse VTT/SRT captions into timestamped chunks."""
    text_content = file_bytes.decode("utf-8", errors="replace")

    # webvtt expects a file-like object or path; write to a StringIO wrapper
    # We create a temporary buffer
    buffer = io.StringIO(text_content)

    # webvtt-py can read from a buffer if we use read()
    try:
        captions = webvtt.read_buffer(buffer)
    except Exception:
        # Fallback: try parsing as SRT by converting to VTT format
        buffer.seek(0)
        captions = webvtt.read_buffer(buffer)

    chunks: list[dict] = []
    for seq, caption in enumerate(captions):
        text = caption.text.strip()
        if text:
            # Use the start timestamp as the pointer
            timestamp = caption.start  # e.g. "00:02:14.000"
            # Format to HH:MM:SS
            ts_clean = timestamp.split(".")[0] if "." in timestamp else timestamp
            chunks.append(
                _chunk(
                    item_id=item_id,
                    source_ref=filename,
                    source_type="vtt",
                    pointer=f"{filename} — [{ts_clean}]",
                    text=text,
                    seq=seq,
                )
            )
    return chunks


# ---------------------------------------------------------------------------
# 5. Markdown — mistletoe
# ---------------------------------------------------------------------------

def parse_markdown(file_bytes: bytes, filename: str, item_id: str) -> list[dict]:
    """Parse Markdown into section-based chunks preserving heading hierarchy."""
    text_content = file_bytes.decode("utf-8", errors="replace")
    lines = text_content.split("\n")
    chunks: list[dict] = []
    current_sections: list[str] = []
    current_text: list[str] = []
    seq = 0

    def _flush():
        nonlocal seq
        if current_text:
            section_path = " > ".join(current_sections) if current_sections else "Top"
            combined = "\n".join(current_text).strip()
            if combined:
                chunks.append(
                    _chunk(
                        item_id=item_id,
                        source_ref=filename,
                        source_type="md",
                        pointer=f"{filename} — {section_path}",
                        text=combined,
                        seq=seq,
                        heading_level=len(current_sections) if current_sections else None,
                    )
                )
                seq += 1

    for line in lines:
        heading_match = re.match(r"^(#{1,6})\s+(.+)$", line)
        if heading_match:
            _flush()
            level = len(heading_match.group(1))
            title = heading_match.group(2).strip()
            # Trim section stack to current level
            current_sections = current_sections[: level - 1]
            current_sections.append(title)
            current_text = []
        else:
            current_text.append(line)

    _flush()  # flush last section
    return chunks


# ---------------------------------------------------------------------------
# 6. YouTube — youtube-transcript-api
# ---------------------------------------------------------------------------

def extract_youtube_id(url: str) -> str | None:
    """Extract video ID from a YouTube URL."""
    patterns = [
        r"(?:v=|/v/|youtu\.be/)([a-zA-Z0-9_-]{11})",
    ]
    for pattern in patterns:
        match = re.search(pattern, url)
        if match:
            return match.group(1)
    return None


def parse_youtube(url: str, item_id: str) -> list[dict]:
    """Fetch YouTube transcript and return timestamped NIR chunks."""
    from youtube_transcript_api import YouTubeTranscriptApi

    video_id = extract_youtube_id(url)
    if not video_id:
        raise ValueError(f"Could not extract YouTube video ID from: {url}")

    transcript = YouTubeTranscriptApi.get_transcript(video_id)
    chunks: list[dict] = []

    # Group captions into ~30-second windows for meaningful chunks
    window_seconds = 30
    window_texts: list[str] = []
    window_start: float = 0
    seq = 0

    for entry in transcript:
        if not window_texts:
            window_start = entry["start"]
        window_texts.append(entry["text"])

        if entry["start"] - window_start >= window_seconds:
            combined = " ".join(window_texts).strip()
            if combined:
                hours = int(window_start // 3600)
                minutes = int((window_start % 3600) // 60)
                seconds = int(window_start % 60)
                ts = f"{hours:02d}:{minutes:02d}:{seconds:02d}"
                short_url = f"youtube.com/watch?v={video_id}"
                chunks.append(
                    _chunk(
                        item_id=item_id,
                        source_ref=url,
                        source_type="youtube",
                        pointer=f"{short_url} — [{ts}]",
                        text=combined,
                        seq=seq,
                    )
                )
                seq += 1
            window_texts = []

    # Flush remaining
    if window_texts:
        combined = " ".join(window_texts).strip()
        if combined:
            hours = int(window_start // 3600)
            minutes = int((window_start % 3600) // 60)
            seconds = int(window_start % 60)
            ts = f"{hours:02d}:{minutes:02d}:{seconds:02d}"
            short_url = f"youtube.com/watch?v={video_id}"
            chunks.append(
                _chunk(
                    item_id=item_id,
                    source_ref=url,
                    source_type="youtube",
                    pointer=f"{short_url} — [{ts}]",
                    text=combined,
                    seq=seq,
                )
            )

    return chunks


# ---------------------------------------------------------------------------
# 7. Web Pages — httpx + BeautifulSoup
# ---------------------------------------------------------------------------

async def parse_webpage(url: str, item_id: str) -> list[dict]:
    """Fetch a web page and extract text content chunked by headings."""
    async with httpx.AsyncClient(follow_redirects=True, timeout=30) as client:
        resp = await client.get(url)
        resp.raise_for_status()

    soup = BeautifulSoup(resp.text, "html.parser")

    # Remove nav, footer, ads, scripts, styles
    for tag in soup(["nav", "footer", "script", "style", "aside", "header"]):
        tag.decompose()

    domain = urlparse(url).netloc
    path = urlparse(url).path

    chunks: list[dict] = []
    seq = 0
    current_section = "Main"
    current_texts: list[str] = []

    def _flush():
        nonlocal seq
        if current_texts:
            combined = "\n".join(current_texts).strip()
            if combined:
                chunks.append(
                    _chunk(
                        item_id=item_id,
                        source_ref=url,
                        source_type="webpage",
                        pointer=f"{domain}{path} — {current_section}",
                        text=combined,
                        seq=seq,
                    )
                )
                seq += 1

    body = soup.find("body") or soup
    for element in body.children:
        if hasattr(element, "name") and element.name in ("h1", "h2", "h3", "h4", "h5", "h6"):
            _flush()
            current_section = element.get_text(strip=True) or current_section
            current_texts = []
        elif hasattr(element, "get_text"):
            text = element.get_text(strip=True)
            if text:
                current_texts.append(text)

    _flush()

    if not chunks:
        # Fallback: grab all text as a single chunk
        all_text = soup.get_text(separator="\n", strip=True)
        if all_text.strip():
            chunks.append(
                _chunk(
                    item_id=item_id,
                    source_ref=url,
                    source_type="webpage",
                    pointer=f"{domain}{path} — Main",
                    text=all_text,
                    seq=0,
                )
            )

    return chunks


# ---------------------------------------------------------------------------
# Dispatcher — routes file_type to the correct parser
# ---------------------------------------------------------------------------

PARSER_MAP = {
    "pdf": parse_pdf,
    "docx": parse_docx,
    "pptx": parse_pptx,
    "vtt": parse_vtt,
    "srt": parse_vtt,
    "md": parse_markdown,
}


def parse_file(file_bytes: bytes, filename: str, file_type: str, item_id: str) -> list[dict]:
    """Route to the correct parser based on file_type."""
    parser = PARSER_MAP.get(file_type)
    if not parser:
        raise ValueError(f"Unsupported file type: {file_type}")
    return parser(file_bytes, filename, item_id)
