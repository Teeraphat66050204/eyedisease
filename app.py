import os
import time
import glob
import numpy as np
from flask import Flask, render_template, request, jsonify, url_for
from PIL import Image
import tensorflow as tf
from werkzeug.utils import secure_filename

app = Flask(__name__)

IMG_SIZE = (224, 224)
CLASS_NAMES = ["cataract", "diabetic_retinopathy", "glaucoma", "normal"]

MODEL_GROUPS = [
    {
        "id": "80_20",
        "title": "Train/Test 80/20",
        "description": "Models trained with 80% training data and 20% testing data.",
        "folder": "Model80_20",
        "models": [
            {"id": "mobilenetv2_80_20", "name": "MobileNetV2", "file": "eye_mode_MobileNetV2.keras"},
            {"id": "mobilenetv3_80_20", "name": "MobileNetV3", "file": "eye_model_mobilenetv3_80_20.keras"},
            {"id": "resnet50_80_20", "name": "ResNet50", "file": "eye_model_resnet50.keras"},
            {"id": "densenet121_80_20", "name": "DenseNet121", "file": "eye_model_denseNet121.keras"},
        ],
    },
    {
        "id": "70_30",
        "title": "Train/Test 70/30",
        "description": "Models trained with 70% training data and 30% testing data.",
        "folder": "Model70_30",
        "models": [
            {"id": "mobilenetv2_70_30", "name": "MobileNetV2", "file": "Eye_Disease_MobileNetV2_70_30.keras"},
            {"id": "mobilenetv3_70_30", "name": "MobileNetV3", "file": "eye_model_mobilenetv3_70_30.keras"},
            {"id": "resnet50_70_30", "name": "ResNet50", "file": "eye_model_resnet50_70_20.keras"},
            {"id": "densenet121_70_30", "name": "DenseNet121", "file": "Eye_Disease_DenseNet121_70_30.keras"},
        ],
    },
]

MODEL_REGISTRY = {}
for group in MODEL_GROUPS:
    for model in group["models"]:
        MODEL_REGISTRY[model["id"]] = {
            "id": model["id"],
            "name": model["name"],
            "group_id": group["id"],
            "group_title": group["title"],
            "path": os.path.join(app.root_path, group["folder"], model["file"]),
            "file": model["file"],
        }

# ---- Recent uploads config ----
UPLOAD_DIR = os.path.join(app.static_folder, "uploads")
MAX_RECENT = 4
ALLOWED_EXT = {"jpg", "jpeg", "png", "webp"}

os.makedirs(UPLOAD_DIR, exist_ok=True)

# Cache: {model_name: (model, expects_01)}
_CACHE = {}

CUSTOM_OBJECTS = {
    "preprocess_input": tf.keras.applications.mobilenet_v3.preprocess_input,
}

def _model_expects_01(model: tf.keras.Model) -> bool:
    # If model has Rescaling => it rescales internally => expects 0..255 inputs
    for layer in model.layers:
        if isinstance(layer, tf.keras.layers.Rescaling):
            return False
        if isinstance(layer, tf.keras.Sequential):
            for sub in layer.layers:
                if isinstance(sub, tf.keras.layers.Rescaling):
                    return False
    return True  # no Rescaling => expects already rescaled 0..1

def load_model(model_name: str):
    if model_name not in MODEL_REGISTRY:
        raise ValueError("Unknown model")

    if model_name in _CACHE:
        return _CACHE[model_name]

    model_path = MODEL_REGISTRY[model_name]["path"]
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model file not found: {model_path}")

    try:
        model = tf.keras.models.load_model(
            model_path,
            compile=False,
            custom_objects=CUSTOM_OBJECTS,
        )
    except Exception:
        # Some exported models include Lambda layers referencing preprocessing
        # functions that require non-safe deserialization mode.
        model = tf.keras.models.load_model(
            model_path,
            compile=False,
            custom_objects=CUSTOM_OBJECTS,
            safe_mode=False,
        )
    expects_01 = _model_expects_01(model)
    _CACHE[model_name] = (model, expects_01)
    return model, expects_01

def preprocess_pil(img: Image.Image, expects_01: bool):
    img = img.convert("RGB").resize(IMG_SIZE)
    arr = np.array(img, dtype=np.float32)  # 0..255
    if expects_01:
        arr = arr / 255.0                  # 0..1
    return np.expand_dims(arr, axis=0)

def _ext_from_filename(name: str) -> str:
    name = (name or "").lower()
    if "." in name:
        ext = name.rsplit(".", 1)[-1]
        if ext in ALLOWED_EXT:
            return ext
    return "jpg"

def _build_saved_filename(original_filename: str) -> str:
    ext = _ext_from_filename(original_filename)
    ts = int(time.time() * 1000)
    original_base = os.path.splitext(original_filename or "")[0]
    safe_base = secure_filename(original_base).strip("_")
    if safe_base:
        safe_base = safe_base[:40]
        return f"upload_{ts}_{safe_base}.{ext}"
    return f"upload_{ts}.{ext}"

def _display_name_from_saved(filename: str) -> str:
    name_no_ext, ext = os.path.splitext(filename)
    parts = name_no_ext.split("_", 2)
    if len(parts) == 3 and parts[0] == "upload":
        return f"{parts[2]}{ext}"
    if len(parts) == 2 and parts[0] == "upload":
        return f"{parts[1]}{ext}"
    return filename

def _serialize_recent(path: str) -> dict:
    filename = os.path.basename(path)
    return {
        "url": url_for("static", filename=f"uploads/{filename}"),
        "filename": filename,
        "name": _display_name_from_saved(filename),
    }

def save_recent_image_from_pil(img: Image.Image, original_filename: str = "") -> tuple[str, str]:
    """
    Save image into /static/uploads as a timestamped file.
    Returns URL path and saved filename.
    """
    ext = _ext_from_filename(original_filename)
    filename = _build_saved_filename(original_filename)
    save_path = os.path.join(UPLOAD_DIR, filename)

    if ext in {"jpg", "jpeg"}:
        img.save(save_path, format="JPEG", quality=92)
    elif ext == "png":
        img.save(save_path, format="PNG", optimize=True)
    elif ext == "webp":
        img.save(save_path, format="WEBP", quality=92)
    else:
        img.save(save_path, format="JPEG", quality=92)

    cleanup_recent_images()
    return url_for("static", filename=f"uploads/{filename}"), filename

def cleanup_recent_images():
    files = sorted(
        glob.glob(os.path.join(UPLOAD_DIR, "upload_*.*")),
        key=os.path.getmtime,
        reverse=True
    )
    for f in files[MAX_RECENT:]:
        try:
            os.remove(f)
        except:
            pass

def get_recent_images():
    files = sorted(
        glob.glob(os.path.join(UPLOAD_DIR, "upload_*.*")),
        key=os.path.getmtime,
        reverse=True
    )[:MAX_RECENT]
    return [_serialize_recent(path) for path in files]

def get_model_groups_for_view():
    groups = []
    for group in MODEL_GROUPS:
        models = []
        for m in group["models"]:
            meta = MODEL_REGISTRY[m["id"]]
            models.append({
                "id": meta["id"],
                "name": meta["name"],
                "group_title": meta["group_title"],
                "file": meta["file"],
                "available": os.path.exists(meta["path"]),
            })
        groups.append({
            "id": group["id"],
            "title": group["title"],
            "description": group["description"],
            "models": models,
        })
    return groups

def get_default_model_id():
    for model_id, meta in MODEL_REGISTRY.items():
        if os.path.exists(meta["path"]):
            return model_id
    return next(iter(MODEL_REGISTRY.keys()), "")

@app.get("/")
def home():
    return render_template(
        "index.html",
        model_groups=get_model_groups_for_view(),
        default_model=get_default_model_id(),
    )

@app.get("/models")
def model_catalog():
    return render_template(
        "models.html",
        model_groups=get_model_groups_for_view(),
        default_model=get_default_model_id(),
    )

@app.get("/recent")
def recent():
    return jsonify({"ok": True, "images": get_recent_images()})

@app.delete("/recent/<path:filename>")
def delete_recent(filename):
    safe_name = os.path.basename(filename or "")
    if not safe_name.startswith("upload_"):
        return jsonify({"ok": False, "error": "Invalid filename"}), 400

    file_path = os.path.join(UPLOAD_DIR, safe_name)
    if not os.path.exists(file_path):
        return jsonify({"ok": False, "error": "File not found"}), 404

    try:
        os.remove(file_path)
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500

    return jsonify({"ok": True, "images": get_recent_images()})

@app.post("/predict")
def predict():
    try:
        model_name = request.form.get("model", get_default_model_id())

        if "image" not in request.files:
            return jsonify({"ok": False, "error": "No image uploaded"}), 400

        f = request.files["image"]
        if not f or f.filename == "":
            return jsonify({"ok": False, "error": "Empty file"}), 400

        img = Image.open(f).convert("RGB")

        saved_url, saved_filename = save_recent_image_from_pil(img, f.filename)

        model, expects_01 = load_model(model_name)
        x = preprocess_pil(img, expects_01)

        probs = model.predict(x, verbose=0)[0].astype(float)
        idx = int(np.argmax(probs))

        return jsonify({
            "ok": True,
            "model": MODEL_REGISTRY[model_name]["name"],
            "model_id": model_name,
            "model_group": MODEL_REGISTRY[model_name]["group_title"],
            "pred_class": CLASS_NAMES[idx],
            "confidence": float(probs[idx]),
            "probs": {CLASS_NAMES[i]: float(probs[i]) for i in range(len(CLASS_NAMES))},
            "expects_01": expects_01,
            "saved_image_url": saved_url,
            "saved_image_filename": saved_filename,
            "recent_images": get_recent_images()
        })
    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500

if __name__ == "__main__":
    host = "0.0.0.0"
    port = int(os.getenv("PORT", "7860"))
    debug = os.getenv("FLASK_DEBUG", "0") == "1"
    app.run(host=host, port=port, debug=debug)
