from pathlib import Path
from datetime import datetime, timezone
import json
import shutil
import sqlite3
import threading
import uuid

import joblib
import pandas as pd
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .schemas import CompanyUpdate, TrainRequest
from .trainer import train_classifier

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
ARTIFACT_DIR = DATA_DIR / "artifacts"
FRONTEND_DIR = ROOT / "frontend"
DB_PATH = DATA_DIR / "foundry.sqlite3"
for directory in (DATA_DIR, UPLOAD_DIR, ARTIFACT_DIR):
    directory.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Foundry API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://azmiyt.github.io"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
jobs_lock = threading.Lock()


def now():
    return datetime.now(timezone.utc).isoformat()


def connect():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return db


def init_db():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS company (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            name TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS datasets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            filename TEXT NOT NULL,
            rows_count INTEGER NOT NULL,
            columns_json TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS models (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            model_type TEXT NOT NULL,
            dataset_id INTEGER NOT NULL,
            target_column TEXT NOT NULL,
            artifact_path TEXT NOT NULL,
            metrics_json TEXT NOT NULL,
            status TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            model_name TEXT NOT NULL,
            model_type TEXT NOT NULL,
            dataset_id INTEGER NOT NULL,
            status TEXT NOT NULL,
            metrics_json TEXT,
            error TEXT,
            created_at TEXT NOT NULL,
            completed_at TEXT
        );
        """)
        db.execute(
            "INSERT OR IGNORE INTO company (id, name, created_at) VALUES (1, ?, ?)",
            ("My Company", now())
        )


init_db()


def row_dict(row):
    return dict(row) if row else None


@app.get("/api/health")
def health():
    return {"status": "ok", "product": "Foundry", "version": "1.0.0"}


@app.get("/api/company")
def get_company():
    with connect() as db:
        return row_dict(db.execute("SELECT * FROM company WHERE id=1").fetchone())


@app.put("/api/company")
def update_company(payload: CompanyUpdate):
    name = payload.name.strip()
    if not name:
        raise HTTPException(400, "Company name cannot be empty.")
    with connect() as db:
        db.execute("UPDATE company SET name=? WHERE id=1", (name,))
    return get_company()


@app.get("/api/overview")
def overview():
    with connect() as db:
        datasets = db.execute("SELECT COUNT(*) n FROM datasets").fetchone()["n"]
        models = db.execute("SELECT COUNT(*) n FROM models").fetchone()["n"]
        runs = db.execute("SELECT COUNT(*) n FROM runs").fetchone()["n"]
        completed = db.execute("SELECT COUNT(*) n FROM runs WHERE status='completed'").fetchone()["n"]
        recent = db.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 5").fetchall()
    return {"datasets": datasets, "models": models, "runs": runs, "completed_runs": completed,
            "recent_runs": [row_dict(x) for x in recent]}


@app.get("/api/datasets")
def list_datasets():
    with connect() as db:
        rows = db.execute("SELECT * FROM datasets ORDER BY id DESC").fetchall()
    return [row_dict(x) for x in rows]


@app.post("/api/datasets")
async def upload_dataset(file: UploadFile = File(...)):
    filename = Path(file.filename or "dataset.csv").name
    if not filename.lower().endswith(".csv"):
        raise HTTPException(400, "V1 currently accepts CSV files.")
    dataset_id = uuid.uuid4().hex
    destination = UPLOAD_DIR / f"{dataset_id}.csv"
    size = 0
    try:
        with destination.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                size += len(chunk)
                if size > 100 * 1024 * 1024:
                    raise HTTPException(413, "CSV files must be 100 MB or smaller.")
                output.write(chunk)
        frame = pd.read_csv(destination, nrows=100000)
        if frame.empty or len(frame.columns) < 2:
            raise HTTPException(400, "CSV needs data rows and at least two columns.")
        with connect() as db:
            cursor = db.execute(
                "INSERT INTO datasets (name, filename, rows_count, columns_json, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (Path(filename).stem, str(destination), len(frame), json.dumps(frame.columns.tolist()), size, now())
            )
            new_id = cursor.lastrowid
        return {"id": new_id, "name": Path(filename).stem, "rows_count": len(frame),
                "columns": frame.columns.tolist(), "size_bytes": size, "created_at": now()}
    except HTTPException:
        destination.unlink(missing_ok=True)
        raise
    except Exception as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(400, f"Could not read CSV: {exc}")
    finally:
        await file.close()


@app.get("/api/datasets/{dataset_id}/preview")
def preview_dataset(dataset_id: int):
    with connect() as db:
        row = db.execute("SELECT * FROM datasets WHERE id=?", (dataset_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Dataset not found.")
    frame = pd.read_csv(row["filename"], nrows=8)
    return {"columns": frame.columns.tolist(), "rows": frame.fillna("").astype(str).to_dict(orient="records")}


@app.delete("/api/datasets/{dataset_id}")
def delete_dataset(dataset_id: int):
    with connect() as db:
        row = db.execute("SELECT * FROM datasets WHERE id=?", (dataset_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Dataset not found.")
        used = db.execute("SELECT COUNT(*) n FROM models WHERE dataset_id=?", (dataset_id,)).fetchone()["n"]
        if used:
            raise HTTPException(409, "This dataset is attached to a registered model and cannot be deleted.")
        Path(row["filename"]).unlink(missing_ok=True)
        db.execute("DELETE FROM datasets WHERE id=?", (dataset_id,))
    return {"deleted": True}


@app.get("/api/models")
def list_models():
    with connect() as db:
        rows = db.execute("SELECT * FROM models ORDER BY id DESC").fetchall()
    result = []
    for row in rows:
        item = row_dict(row)
        item["metrics"] = json.loads(item.pop("metrics_json"))
        result.append(item)
    return result


@app.get("/api/runs")
def list_runs():
    with connect() as db:
        rows = db.execute("SELECT * FROM runs ORDER BY id DESC LIMIT 50").fetchall()
    result = []
    for row in rows:
        item = row_dict(row)
        item["metrics"] = json.loads(item.pop("metrics_json")) if item["metrics_json"] else None
        result.append(item)
    return result


@app.post("/api/train")
def start_training(payload: TrainRequest):
    with connect() as db:
        dataset = db.execute("SELECT * FROM datasets WHERE id=?", (payload.dataset_id,)).fetchone()
        if not dataset:
            raise HTTPException(404, "Dataset not found.")
    if payload.model_type not in {"random_forest", "extra_trees", "hist_gradient_boosting"}:
        raise HTTPException(400, "Unsupported model type.")
    run_id = None
    with connect() as db:
        cursor = db.execute(
            "INSERT INTO runs (model_name, model_type, dataset_id, status, created_at) VALUES (?, ?, ?, 'queued', ?)",
            (payload.model_name.strip(), payload.model_type, payload.dataset_id, now())
        )
        run_id = cursor.lastrowid

    def work():
        with connect() as db:
            db.execute("UPDATE runs SET status='training' WHERE id=?", (run_id,))
        try:
            artifact_path, metrics = train_classifier(
                dataset["filename"], payload.target_column, payload.model_type,
                payload.test_size, str(ARTIFACT_DIR)
            )
            with connect() as db:
                db.execute(
                    "INSERT INTO models (name, model_type, dataset_id, target_column, artifact_path, metrics_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'ready', ?)",
                    (payload.model_name.strip(), payload.model_type, payload.dataset_id,
                     payload.target_column, artifact_path, json.dumps(metrics), now())
                )
                db.execute(
                    "UPDATE runs SET status='completed', metrics_json=?, completed_at=? WHERE id=?",
                    (json.dumps(metrics), now(), run_id)
                )
        except Exception as exc:
            with connect() as db:
                db.execute(
                    "UPDATE runs SET status='failed', error=?, completed_at=? WHERE id=?",
                    (str(exc), now(), run_id)
                )

    threading.Thread(target=work, daemon=True).start()
    return {"run_id": run_id, "status": "queued"}


@app.post("/api/models/{model_id}/predict")
def predict(model_id: int, payload: dict):
    with connect() as db:
        model = db.execute("SELECT * FROM models WHERE id=?", (model_id,)).fetchone()
    if not model:
        raise HTTPException(404, "Model not found.")
    try:
        saved = joblib.load(model["artifact_path"])
        sample = payload.get("features")
        if not isinstance(sample, dict):
            raise ValueError("Send a 'features' object with feature names and values.")
        frame = pd.DataFrame([sample], columns=saved["columns"])
        prediction = str(saved["pipeline"].predict(frame)[0])
        return {"prediction": prediction, "model": model["name"]}
    except Exception as exc:
        raise HTTPException(400, str(exc))


@app.get("/api/models/{model_id}/download")
def download_model(model_id: int):
    with connect() as db:
        model = db.execute("SELECT * FROM models WHERE id=?", (model_id,)).fetchone()
    if not model or not Path(model["artifact_path"]).exists():
        raise HTTPException(404, "Model artifact not found.")
    return FileResponse(model["artifact_path"], filename=f"foundry-model-{model_id}.joblib")


app.mount("/assets", StaticFiles(directory=FRONTEND_DIR), name="assets")


@app.get("/")
def index():
    return FileResponse(FRONTEND_DIR / "index.html")
