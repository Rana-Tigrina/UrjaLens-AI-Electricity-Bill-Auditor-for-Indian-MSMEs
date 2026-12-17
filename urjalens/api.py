"""Local FastAPI service and production frontend entry point."""

import json
import logging
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from langsmith import tracing_context
from pydantic import BaseModel, ConfigDict, StrictBool

from .audit import Bill
from .intake import MAX_BYTES, extract_bill
from .workflow import workflow

app = FastAPI(title="UrjaLens")
LOGGER = logging.getLogger(__name__)
DEMO = json.loads(Path(__file__).with_name("demo.json").read_text())


class AuditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bill: Bill
    use_gemini: StrictBool = False


@app.get("/api/demo")
def demo():
    return DEMO


@app.post("/api/audit")
def audit(request: AuditRequest):
    with tracing_context(enabled=False):
        state = workflow.invoke({"bill": request.bill, "use_gemini": request.use_gemini})
    return state["report"]


@app.post("/api/extract")
def extract(file: UploadFile = File()):
    try:
        content = file.file.read(MAX_BYTES + 1)
        if len(content) > MAX_BYTES:
            raise HTTPException(413, "Choose a file of 10 MB or less.")
        return extract_bill(content)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except HTTPException:
        raise
    except Exception as error:
        # Docling exceptions may contain document text. Keep that out of logs and responses.
        LOGGER.warning("Docling could not process the bill (%s)", type(error).__name__)
        raise HTTPException(422, "Local OCR could not read this bill. Try another file or enter values manually.") from error
    finally:
        file.file.close()


DIST = Path(__file__).resolve().parents[1] / "dist"
if (DIST / "index.html").is_file():
    app.mount("/", StaticFiles(directory=DIST, html=True), name="ui")
