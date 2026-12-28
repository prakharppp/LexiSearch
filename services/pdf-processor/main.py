from fastapi import FastAPI, File, HTTPException, UploadFile
from pypdf import PdfReader
import io

app = FastAPI(title="LexiSearch PDF Processor", version="1.0.0")


@app.get("/health")
def health():
    return {"status": "ok", "service": "lexisearch-pdf-processor"}


@app.post("/extract")
async def extract_pdf(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")

    raw = await file.read()
    if b"%PDF-" not in raw[:1024]:
        raise HTTPException(status_code=400, detail="Invalid PDF signature")

    try:
        reader = PdfReader(io.BytesIO(raw))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            pages.append({"pageNumber": idx, "text": text})
        return {"pageCount": len(reader.pages), "pages": pages}
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"PDF extraction failed: {exc}") from exc
