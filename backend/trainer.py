from pathlib import Path
import json
import uuid

import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier, ExtraTreesClassifier, HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, classification_report
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.compose import make_column_selector


MODEL_TYPES = {
    "random_forest": RandomForestClassifier,
    "extra_trees": ExtraTreesClassifier,
    "hist_gradient_boosting": HistGradientBoostingClassifier,
}


def train_classifier(csv_path: str, target_column: str, model_type: str, test_size: float, artifact_dir: str):
    if model_type not in MODEL_TYPES:
        raise ValueError("Unsupported model type.")
    frame = pd.read_csv(csv_path)
    if target_column not in frame.columns:
        raise ValueError(f"Target column '{target_column}' was not found.")
    if len(frame) < 10:
        raise ValueError("The dataset needs at least 10 rows to train and evaluate a model.")
    frame = frame.dropna(subset=[target_column])
    if frame[target_column].nunique() < 2:
        raise ValueError("The target column must contain at least two classes.")
    if frame[target_column].nunique() > 100:
        raise ValueError("V1 classification supports up to 100 distinct target classes.")
    X = frame.drop(columns=[target_column])
    y = frame[target_column].astype(str)
    if X.shape[1] == 0:
        raise ValueError("Add at least one feature column besides the target.")
    numeric_features = X.select_dtypes(include=["number"]).columns.tolist()
    categorical_features = [c for c in X.columns if c not in numeric_features]
    transformers = []
    if numeric_features:
        transformers.append(("numeric", Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]), numeric_features))
    if categorical_features:
        transformers.append(("categorical", Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore")),
        ]), categorical_features))
    preprocessor = ColumnTransformer(transformers)
    stratify = y if y.value_counts().min() >= 2 else None
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=stratify
    )
    estimator_class = MODEL_TYPES[model_type]
    if model_type == "hist_gradient_boosting":
        estimator = estimator_class(random_state=42)
    else:
        estimator = estimator_class(n_estimators=180, random_state=42, n_jobs=-1)
    pipeline = Pipeline([("preprocessor", preprocessor), ("model", estimator)])
    pipeline.fit(X_train, y_train)
    predictions = pipeline.predict(X_test)
    labels = sorted(y.unique().tolist())
    metrics = {
        "accuracy": round(float(accuracy_score(y_test, predictions)), 4),
        "precision_weighted": round(float(precision_score(y_test, predictions, average="weighted", zero_division=0)), 4),
        "recall_weighted": round(float(recall_score(y_test, predictions, average="weighted", zero_division=0)), 4),
        "f1_weighted": round(float(f1_score(y_test, predictions, average="weighted", zero_division=0)), 4),
        "train_rows": int(len(X_train)),
        "test_rows": int(len(X_test)),
        "feature_count": int(X.shape[1]),
        "class_count": int(len(labels)),
        "classes": labels,
        "report": classification_report(y_test, predictions, output_dict=True, zero_division=0),
    }
    artifact_id = uuid.uuid4().hex
    Path(artifact_dir).mkdir(parents=True, exist_ok=True)
    artifact_path = str(Path(artifact_dir) / f"{artifact_id}.joblib")
    joblib.dump({"pipeline": pipeline, "columns": X.columns.tolist(), "target": target_column}, artifact_path)
    return artifact_path, metrics
