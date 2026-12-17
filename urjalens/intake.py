"""Local Docling intake. Only proposed fields and their page evidence leave this module."""

import re
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock

MAX_BYTES = 10 * 1024 * 1024
OCR_LOCK = Lock()
NUMERIC = r"[+-]?(?:\d[\d,]*)(?:\.\d+)?"
LABELS = {
    "total_kvah": (r"(?:billed|metered|total) (?:energy|units)", "kVAh"),
    "sanctioned_kva": (r"sanctioned (?:load|demand)", "kVA"),
    "contract_kva": (r"contract demand", "kVA"),
    "measured_kva": (r"(?:recorded |measured )?(?:maximum demand|MDI)", "kVA"),
    "billed_energy": (r"(?:base )?energy charges?", ""),
    "billed_fixed": (r"fixed charges?", ""),
    "billed_excess": (r"(?:excess demand|load violation) surcharge", ""),
    "peak_kvah": (r"peak (?:energy|units)", "kVAh"),
    "offpeak_kvah": (r"off[- ]?peak (?:energy|units)", "kVAh"),
    "normal_kvah": (r"normal (?:energy|units)", "kVAh"),
    "billed_tod": (r"(?:net )?(?:time.of.day|ToD) (?:adjustment|charges?)", ""),
    "import_kwh": (r"(?:grid import|active energy)", "kWh"),
    "start": (r"(?:billing|period) start", None),
    "end": (r"(?:billing|period) end", None),
}


def proposed_fields(lines):
    candidates = {}
    conflicts = set()

    def add(key, value, page, line):
        previous = candidates.get(key)
        if previous and previous["value"] != value:
            conflicts.add(key)
        candidates[key] = {"value": value, "page": page, "text": line[:150]}

    for page, line in lines:
        line = " ".join(line.split())
        if re.fullmatch(r"(?:Utility\s*[:=-]?\s*)?(?:BRPL|BSES Rajdhani Power Limited)", line, re.I):
            add("utility", "BRPL", page, line)
        if re.fullmatch(r"(?:tariff|category)\s*[:=-]?\s*(?:Industrial LT|LT Industrial|SIP)", line, re.I):
            add("category", "Industrial LT", page, line)
        for key, (label, unit) in LABELS.items():
            boundary = r"\s*(?:[:=]\s*|\s+)"
            if unit is None:
                value_pattern = r"(\d{4}-\d{2}-\d{2})"
            elif unit:
                value_pattern = rf"({NUMERIC})\s*{unit}"
            else:
                value_pattern = rf"(?:(?:INR|Rs\.?|₹)\s*)?({NUMERIC})(?:\s*(?:INR|Rs\.?|₹))?"
            match = re.fullmatch(label + boundary + value_pattern, line, re.I)
            if match:
                add(key, match[1].replace(",", ""), page, line)

    return {
        "fields": {key: value for key, value in candidates.items() if key not in conflicts},
        "conflicts": sorted(conflicts),
    }


@lru_cache(maxsize=1)
def converter():
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, ImageFormatOption, PdfFormatOption
    from docling.datamodel.pipeline_options import RapidOcrOptions

    options = PdfPipelineOptions(
        do_ocr=True, do_table_structure=False, enable_remote_services=False,
        ocr_options=RapidOcrOptions(backend="onnxruntime"),
        document_timeout=90,
    )
    return DocumentConverter(
        allowed_formats=[InputFormat.PDF, InputFormat.IMAGE],
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=options),
            InputFormat.IMAGE: ImageFormatOption(pipeline_options=options),
        },
    )


def extract_bill(content):
    formats = {b"%PDF-": ".pdf", b"\x89PNG\r\n\x1a\n": ".png", b"\xff\xd8\xff": ".jpg"}
    suffix = next((extension for signature, extension in formats.items() if content.startswith(signature)), None)
    if suffix is None:
        raise ValueError("Choose a PDF, PNG or JPEG bill.")
    if len(content) > MAX_BYTES:
        raise ValueError("Choose a file of 10 MB or less.")

    with TemporaryDirectory(prefix="urjalens-") as directory:
        path = Path(directory) / ("bill" + suffix)
        path.write_bytes(content)
        with OCR_LOCK:
            result = converter().convert(path, max_file_size=MAX_BYTES, max_num_pages=4)

    from docling.datamodel.base_models import ConversionStatus
    from docling_core.types.doc import TableItem

    if result.status != ConversionStatus.SUCCESS:
        raise ValueError("The full document could not be read. Use a bill of up to four pages or enter values manually.")
    lines = []
    for item, _ in result.document.iterate_items():
        if not item.prov:
            continue
        page = item.prov[0].page_no
        if isinstance(item, TableItem):
            lines.extend((page, " ".join(cell.text for cell in row)) for row in item.data.grid)
        else:
            lines.extend((page, line) for line in getattr(item, "text", "").splitlines())
    return proposed_fields(lines)
