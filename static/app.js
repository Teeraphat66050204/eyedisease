const form = document.getElementById("predictForm");
const imageInput = document.getElementById("imageInput");
const modelSelect = document.getElementById("modelSelect");
const selectedModelLabel = document.getElementById("selectedModelLabel");
const modelCards = document.querySelectorAll(".model-card");
const selectBtn = document.getElementById("selectBtn");
const predictBtn = document.getElementById("predictBtn");

const previewImg = document.getElementById("previewImg");
const previewHint = document.getElementById("previewHint");

const predText = document.getElementById("predText");
const confText = document.getElementById("confText");
const probTable = document.getElementById("probTable");
const errorBox = document.getElementById("errorBox");
const metaText = document.getElementById("metaText");
const recentGrid = document.getElementById("recentGrid");

let selectedRecentUrl = "";
let selectedRecentFilename = "";

const classLabelsTh = {
  cataract: "ต้อกระจก",
  diabetic_retinopathy: "เบาหวานขึ้นจอประสาทตา",
  glaucoma: "ต้อหิน",
  normal: "ปกติ",
};

function withThaiLabel(className) {
  const th = classLabelsTh[className];
  return th ? `${className} (${th})` : className;
}

if (selectBtn && imageInput) {
  selectBtn.addEventListener("click", () => imageInput.click());
}

function updateSelectedModelLabel(card) {
  if (!selectedModelLabel || !card) return;
  const name = card.dataset.modelName || card.dataset.modelId || "-";
  const group = card.dataset.modelGroup || "";
  selectedModelLabel.textContent = `${name}${group ? ` (${group})` : ""}`;
}

function setActiveModel(modelId) {
  let activeCard = null;

  modelCards.forEach((card) => {
    const isActive = card.dataset.modelId === modelId;
    card.classList.toggle("is-active", isActive);
    if (isActive) activeCard = card;
  });

  if (activeCard) {
    modelSelect.value = modelId;
    updateSelectedModelLabel(activeCard);
  }
}

if (modelCards.length > 0 && modelSelect) {
  modelCards.forEach((card) => {
    card.addEventListener("click", () => {
      if (card.disabled) return;
      setActiveModel(card.dataset.modelId || "");
    });
  });

  const initialCard =
    document.querySelector(`.model-card[data-model-id="${modelSelect.value}"]`) ||
    document.querySelector(".model-card:not(.is-disabled)");

  if (initialCard) {
    setActiveModel(initialCard.dataset.modelId || "");
  }
}

function setPreview(src) {
  previewImg.src = src;
  previewImg.style.display = "block";
  previewHint.style.display = "none";
}

function resetPreview() {
  previewImg.removeAttribute("src");
  previewImg.style.display = "none";
  previewHint.style.display = "block";
}

function clearResult() {
  predText.textContent = "Upload an image to predict.";
  confText.textContent = "";
  probTable.hidden = true;
}

function highlightRecent(filename) {
  recentGrid.querySelectorAll(".recent-item").forEach((item) => {
    item.classList.toggle("is-active", item.dataset.filename === filename);
  });
}

function renderRecent(images) {
  recentGrid.innerHTML = "";

  if (!images || images.length === 0) {
    const empty = document.createElement("div");
    empty.className = "recent-empty";
    empty.textContent = "No recent uploads yet";
    recentGrid.appendChild(empty);
    return;
  }

  images.forEach((item, idx) => {
    const url = item.url;
    const filename = item.filename;
    const name = item.name || filename || `Recent ${idx + 1}`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-item";
    btn.dataset.filename = filename;
    btn.title = name;

    const img = document.createElement("img");
    img.src = url;
    img.alt = name;
    btn.appendChild(img);

    const nameTag = document.createElement("div");
    nameTag.className = "recent-name";
    nameTag.textContent = name;
    btn.appendChild(nameTag);

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "recent-delete";
    deleteBtn.textContent = "Delete";
    deleteBtn.title = `Delete ${name}`;
    deleteBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await deleteRecentImage(filename);
    });
    btn.appendChild(deleteBtn);

    btn.addEventListener("click", () => {
      selectedRecentUrl = url;
      selectedRecentFilename = filename;
      imageInput.value = "";
      setPreview(url);
      predictBtn.disabled = false;
      predText.textContent = "Ready to predict (recent image).";
      confText.textContent = "";
      probTable.hidden = true;
      highlightRecent(filename);
    });

    recentGrid.appendChild(btn);
  });

  highlightRecent(selectedRecentFilename);
}

async function loadRecentImages() {
  try {
    const res = await fetch("/recent");
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Cannot load recent images");
    renderRecent(out.images || []);
  } catch {
    renderRecent([]);
  }
}

imageInput.addEventListener("change", () => {
  errorBox.hidden = true;

  const file = imageInput.files?.[0];
  if (!file) {
    if (!selectedRecentUrl) {
      predictBtn.disabled = true;
      resetPreview();
      clearResult();
    }
    return;
  }

  selectedRecentUrl = "";
  selectedRecentFilename = "";
  highlightRecent("");

  const url = URL.createObjectURL(file);
  setPreview(url);

  predictBtn.disabled = false;
  predText.textContent = "Ready to predict.";
  confText.textContent = "";
  probTable.hidden = true;
});

function renderProbs(probs) {
  probTable.innerHTML = "";
  Object.entries(probs).forEach(([k, v]) => {
    const row = document.createElement("div");
    row.className = "prob-row";

    const name = document.createElement("div");
    name.textContent = withThaiLabel(k);

    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    fill.style.width = `${Math.round(v * 100)}%`;
    bar.appendChild(fill);

    const pct = document.createElement("div");
    pct.style.textAlign = "right";
    pct.textContent = `${(v * 100).toFixed(2)}%`;

    row.appendChild(name);
    row.appendChild(bar);
    row.appendChild(pct);
    probTable.appendChild(row);
  });
  probTable.hidden = false;
}

async function buildPredictPayload() {
  const data = new FormData();
  data.append("model", modelSelect.value);

  const file = imageInput.files?.[0];
  if (file) {
    data.append("image", file);
    return data;
  }

  if (selectedRecentUrl) {
    const resp = await fetch(selectedRecentUrl);
    const blob = await resp.blob();
    const ext = blob.type.includes("png") ? "png" : "jpg";
    const recentFile = new File([blob], `recent.${ext}`, { type: blob.type || "image/jpeg" });
    data.append("image", recentFile);
    return data;
  }

  return null;
}

async function deleteRecentImage(filename) {
  try {
    const res = await fetch(`/recent/${encodeURIComponent(filename)}`, { method: "DELETE" });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "Cannot delete image");

    if (selectedRecentFilename === filename) {
      selectedRecentUrl = "";
      selectedRecentFilename = "";
      if (!imageInput.files?.[0]) {
        predictBtn.disabled = true;
        resetPreview();
        clearResult();
      }
    }

    renderRecent(out.images || []);
  } catch (err) {
    errorBox.hidden = false;
    errorBox.textContent = err.message || String(err);
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errorBox.hidden = true;

  const data = await buildPredictPayload();
  if (!data) return;

  predictBtn.disabled = true;
  predText.textContent = "Predicting...";
  confText.textContent = "";
  probTable.hidden = true;

  try {
    const res = await fetch("/predict", { method: "POST", body: data });
    const out = await res.json();

    if (!out.ok) throw new Error(out.error || "Prediction failed");

    metaText.textContent = `Model: ${out.model} (${out.model_group}) | expects_01: ${out.expects_01}`;
    predText.textContent = `Prediction: ${withThaiLabel(out.pred_class)}`;
    confText.textContent = `Confidence: ${(out.confidence * 100).toFixed(2)}%`;
    renderProbs(out.probs);

    if (out.model_id) {
      setActiveModel(out.model_id);
    }

    if (out.saved_image_url) {
      selectedRecentUrl = out.saved_image_url;
      selectedRecentFilename = out.saved_image_filename || "";
      setPreview(out.saved_image_url);
    }

    if (out.recent_images) {
      renderRecent(out.recent_images);
    } else {
      await loadRecentImages();
    }
  } catch (err) {
    errorBox.hidden = false;
    errorBox.textContent = err.message || String(err);
    clearResult();
  } finally {
    predictBtn.disabled = false;
  }
});

loadRecentImages();
