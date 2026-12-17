"""Retrieve official rule summaries and optionally ask Gemini to explain them."""

import hashlib
import json
import logging
import os
import re
from functools import lru_cache
from decimal import Decimal
from typing import TypedDict

import chromadb
import httpx
from chromadb.config import Settings
from langgraph.graph import END, START, StateGraph

from .audit import Bill, audit_bill
from .sources import CLAUSES, RETRIEVAL_CONTEXT

LOGGER = logging.getLogger(__name__)


def embedding(text):
    # Local lexical vector for a small, curated corpus. No model downloads or bill data.
    vector = [0.0] * 512
    for token in set(re.findall(r"[a-z]+", text.lower())):
        index = int.from_bytes(hashlib.blake2b(token.encode(), digest_size=2).digest(), "big") % len(vector)
        vector[index] += 1
    length = sum(value ** 2 for value in vector) ** .5
    return [value / (length or 1) for value in vector]


@lru_cache(maxsize=1)
def index():
    client = chromadb.EphemeralClient(Settings(anonymized_telemetry=False))
    collection = client.get_or_create_collection("urjalens-clauses", embedding_function=None)
    corpus = [(key, key, source["label"] + " " + source["summary"]) for key, source in CLAUSES.items()]
    corpus.extend(RETRIEVAL_CONTEXT)
    collection.upsert(
        ids=[identifier for identifier, _, _ in corpus],
        documents=[text for _, _, text in corpus],
        embeddings=[embedding(text) for _, _, text in corpus],
        metadatas=[{"topic": topic} for _, topic, _ in corpus],
    )
    return collection


class State(TypedDict, total=False):
    bill: Bill
    use_gemini: bool
    report: dict
    topics: list[str]
    retrieved: dict


def calculate(state: State) -> State:
    return {"report": audit_bill(state["bill"])}


def retrieve(state: State) -> State:
    report = state["report"]
    labels = {}
    for item in report["lines"] + report["opportunities"]:
        labels.setdefault(item["id"], []).append(item["label"])
    if any(line["status"] == "review" and line["delta_paise"] > 0 for line in report["lines"]):
        labels["cgrf"] = ["Consumer grievance escalation and complaint process"]
    # Retrieve by vector and require the relevant reviewed rule for each audited finding.
    collection = index()
    retrieved = {}
    for topic, terms in labels.items():
        matches = collection.query(
            query_embeddings=[embedding(" ".join(terms))], n_results=2,
            where={"topic": topic}, include=["documents"],
        )
        if not matches["documents"][0]:
            raise RuntimeError("The audit clause index did not return a required rule.")
        retrieved[topic] = " ".join(matches["documents"][0])
    return {"topics": list(labels), "retrieved": retrieved}


def generated_explanations(retrieved: dict) -> dict:
    key = os.environ.get("GEMINI_API_KEY")
    model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
    if not key or not re.fullmatch(r"gemini-[\w.-]+", model):
        raise ValueError("Gemini is not configured.")
    prompt = (
        "Explain each public rule below in plain English for a Delhi workshop owner. "
        "Return a JSON object with the same keys and one sentence per key. "
        "Use only the rules supplied. Omit numeric values, links and instructions to file or install anything. "
        "Public rule summaries:\n" + json.dumps(retrieved, ensure_ascii=False)
    )
    response = httpx.post(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": key}, timeout=20,
        json={
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "maxOutputTokens": 1500},
        },
    )
    response.raise_for_status()
    parts = response.json()["candidates"][0]["content"]["parts"]
    explanation = json.loads("".join(part.get("text", "") for part in parts if not part.get("thought")))
    if not isinstance(explanation, dict) or explanation.keys() != retrieved.keys() or any(
        not isinstance(value, str) or not 5 <= len(value) <= 420 or re.search(r"\d|https?://", value, re.I)
        for value in explanation.values()
    ):
        raise ValueError("Gemini returned an invalid explanation.")
    return explanation


def format_rupees(value):
    return f"₹{Decimal(value) / 100:,.2f}"


def draft_complaint(bill, lines):
    findings = [line for line in lines if line["status"] == "review" and line["delta_paise"] > 0]
    if not findings:
        return None
    entries = "\n".join(
        f"- {item['label']}: billed {format_rupees(item['billed_paise'])}, "
        f"expected {format_rupees(item['expected_paise'])}, difference {format_rupees(item['delta_paise'])}. "
        f"Basis: {item['formula']}. {item['source']['label']} ({item['source']['url']})"
        for item in findings
    )
    source = CLAUSES["cgrf"]
    return (
        "To the Consumer Grievance Redressal Forum, BSES Rajdhani Power Limited\n\n"
        "Subject: Request to review an industrial electricity bill\n\n"
        "Consumer and account number: [fill in]\n"
        "Service address: [fill in]\n"
        "BRPL complaint reference and response, if any: [fill in]\n\n"
        f"Please review my bill for {bill.start} to {bill.end}. Based on the attached bill and tariff schedule, "
        "I found the following differences and request verification:\n\n"
        f"{entries}\n\n"
        "Please provide the meter readings, billing basis and tariff applied for these lines. "
        "If the review confirms an overcharge, please correct the bill and adjust the account.\n\n"
        "Attachments: [bill, calculation, applicable tariff and correspondence]\n"
        f"Procedure: {source['label']} ({source['url']})\n\n"
        "[Name, signature, date and contact details]"
    )


def explain(state: State) -> State:
    explanations = {key: CLAUSES[key]["summary"] for key in state["topics"]}
    mode = "Source summaries"
    if state["use_gemini"]:
        try:
            explanations = generated_explanations(state["retrieved"])
            mode = "Gemini-assisted summaries"
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as error:
            LOGGER.info("Gemini explanation unavailable (%s)", type(error).__name__)
            mode = "Source summaries · Gemini unavailable"
    report = state["report"]
    return {"report": {
        **report,
        "explanation_mode": mode,
        "explanations": [
            {"id": key, "text": explanations[key], "source": CLAUSES[key]} for key in state["topics"]
        ],
        "complaint": draft_complaint(state["bill"], report["lines"]),
    }}


builder = StateGraph(State)
builder.add_node("calculate", calculate)
builder.add_node("retrieve", retrieve)
builder.add_node("explain", explain)
builder.add_edge(START, "calculate")
builder.add_edge("calculate", "retrieve")
builder.add_edge("retrieve", "explain")
builder.add_edge("explain", END)
workflow = builder.compile()
