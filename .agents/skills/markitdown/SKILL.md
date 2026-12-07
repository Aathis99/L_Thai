---
name: markitdown
description: >-
  Use this skill when converting documents, spreadsheets, presentations, web pages,
  archives, or media files (PDF, DOCX, PPTX, XLSX, XLS, HTML, CSV, JSON, XML, ZIP,
  EPUB, Outlook MSG, images, audio, or YouTube URLs) into clean Markdown for LLM
  analysis using Microsoft MarkItDown CLI, MCP server, or Python API.
---

# MarkItDown — Convert Files to Markdown

Use [Microsoft MarkItDown](https://github.com/microsoft/markitdown) to convert office documents, PDFs, spreadsheets, web pages, and other files into clean, token-efficient Markdown preserving headings, lists, links, and tables.

## Supported Formats

| Category | Formats | Notes |
| :--- | :--- | :--- |
| **Office** | `.docx`, `.pptx`, `.xlsx`, `.xls`, `.msg` | Preserves headings, tables, slide text/notes |
| **PDF & E-books** | `.pdf`, `.epub` | Local text extraction (use OCR/Azure for scanned PDFs) |
| **Web & Data** | `.html`, `.csv`, `.json`, `.xml`, RSS, Wikipedia | Clean Markdown tables and text |
| **Archives** | `.zip` | Iterates and converts archive contents |
| **Media & URLs** | Images (EXIF/LLM caption), Audio (`.wav`/`.mp3`), YouTube URLs | Image captioning and speech transcription require external services/APIs |

## Choosing How to Run MarkItDown

### 1. MCP Tool (Fastest when connected)

If the `markitdown` MCP server is active in this session, call `convert_to_markdown(uri)`:

- **Local Windows file**: `file:///D:/path/to/document.xlsx` (use forward slashes `/` and URL-encode spaces as `%20`)
- **Web / YouTube URL**: `https://example.com/page`
- **Data URI**: `data:text/html;base64,...`

### 2. Command-Line (`markitdown`)

Installed globally via `uv` at `%USERPROFILE%\.local\bin\markitdown.exe` (`markitdown[all]`).

```powershell
# Recommended on Windows PowerShell: write UTF-8 directly with -o
markitdown "path\to\file.pdf" -o "output.md"

# If PATH hasn't refreshed in the current terminal yet:
& "$HOME\.local\bin\markitdown.exe" "path\to\file.xlsx" -o "output.md"

# Provide format hints when extension/charset is ambiguous
markitdown "input.bin" -x .xlsx -c UTF-8 -o "output.md"

# Keep base64 data URIs (omitted by default)
markitdown "slides.pptx" --keep-data-uris -o "slides.md"

# List or enable 3rd-party plugins (disabled by default)
markitdown --list-plugins
markitdown --use-plugins "file.pdf" -o "output.md"
```

> **Windows PowerShell 5.1 Warning:** Prefer `-o output.md` instead of `markitdown file.pdf > output.md`. MarkItDown's `-o` writes clean UTF-8 (preserving Thai and Unicode text), whereas PowerShell 5.1 redirection `>` defaults to UTF-16LE and may replace non-codepage stdout characters.

### 3. Batch Conversion / Python API (via `uv run`)

For converting a directory of files or using `MarkItDown` programmatically without polluting project dependencies:

```powershell
uv run --python 3.12 --with "markitdown[all]" python -c @"
from pathlib import Path
from markitdown import MarkItDown

md = MarkItDown()
src = Path('input_dir')
out = Path('output_md')
out.mkdir(exist_ok=True)

for f in src.glob('*.xlsx'):
    res = md.convert_local(str(f))
    (out / f'{f.stem}.md').write_text(res.markdown, encoding='utf-8')
    print(f'Converted: {f.name}')
"@
```

## Optional Cloud & OCR Extensions

- **LLM Vision OCR (`markitdown-ocr` plugin):** Extracts text from embedded images in PDF, DOCX, PPTX, and XLSX using an OpenAI-compatible vision client:
  ```python
  from markitdown import MarkItDown
  from openai import OpenAI

  md = MarkItDown(enable_plugins=True, llm_client=OpenAI(), llm_model="gpt-4o")
  result = md.convert_local("scanned.pdf")
  ```
- **Azure Document Intelligence:** Pass `-d -e "<endpoint>"` (or set `MARKITDOWN_DOCINTEL_ENDPOINT` and `AZURE_API_KEY`). Optional flags: `--docintel-model-id`, `--docintel-features`, `--docintel-query-fields`.
- **Azure Content Understanding:** Pass `--use-cu --cu-endpoint "<endpoint>"` (or set `MARKITDOWN_CU_ENDPOINT`) for scanned PDFs, audio, video, and structured YAML front matter extraction.

## Security Guidelines

- MarkItDown performs local file and network I/O with the privileges of the current process.
- In application code, never pass untrusted user paths or URLs directly to `convert()`. Prefer the narrowest API: `convert_local()` for validated local paths, `convert_stream()` for already-opened binary streams, or `convert_response()` for pre-validated HTTP responses.
- Keep `markitdown-mcp` bound to `STDIO` (default) or `127.0.0.1` only — it has no built-in authentication.

## Verification Checklist

After converting a document:
1. Confirm the output `.md` file exists and is non-empty.
2. Spot-check the first lines and any tables to ensure headings, columns, and Thai/UTF-8 characters rendered cleanly.
3. If a PDF returns empty or garbled text, it is likely a scanned image PDF — switch to OCR (`markitdown-ocr`, Azure Document Intelligence, or direct visual inspection).
