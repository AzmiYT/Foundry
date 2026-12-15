# Foundry

**Build. Train. Evaluate. Improve. Release.**

Foundry is a model-development workspace for teams building and operating machine-learning models. A company workspace is created inside the platform; company and model names are chosen by the user.

## V1 scope

- Company workspace and overview dashboard
- Dataset registration and CSV upload
- Real CPU training for tabular classification using scikit-learn
- Configurable target column, test split, and model family
- Training job history and evaluation metrics
- Model registry with downloadable artifacts
- Prediction/testing endpoint for trained models

## Run locally

Requires Python 3.10+.

```bash
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
uvicorn backend.app:app --reload
```

Open http://127.0.0.1:8000.

## Training support in V1

V1 performs actual supervised tabular classification training on the server CPU. Upload a CSV with a target column, select the target, and start a run. Foundry splits the data, trains a scikit-learn pipeline, evaluates it on held-out data, and stores the fitted model artifact locally.

This is not a hosted foundation-model trainer. GPU/distributed training, neural-network fine-tuning, team accounts, billing, and production deployment are future capabilities.

## Data and storage

SQLite metadata and model artifacts are stored in the `data/` directory. Uploaded CSVs and trained model files stay on the server running Foundry. Do not upload sensitive or regulated data to an untrusted deployment.

## Project structure

```
backend/
  app.py
  trainer.py
  schemas.py
  __init__.py
frontend/
  index.html
  app.js
  styles.css
data/                 # created automatically
requirements.txt
```
