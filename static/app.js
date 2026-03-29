const form = document.getElementById("predictForm");
const imageInput = document.getElementById("imageInput");
const modelSelect = document.getElementById("modelSelect");
const selectedModelLabel = document.getElementById("selectedModelLabel");
const modelCards = document.querySelectorAll(".model-card");
const selectBtn = document.getElementById("selectBtn");
const predictBtn = document.getElementById("predictBtn");
const fileStatus = document.getElementById("fileStatus");

const previewImg = document.getElementById("previewImg");
const previewHint = document.getElementById("previewHint");

const predText = document.getElementById("predText");
const confText = document.getElementById("confText");
const probTable = document.getElementById("probTable");
const errorBox = document.getElementById("errorBox");
const metaText = document.getElementById("metaText");
const recentGrid = document.getElementById("recentGrid");

const UI_TEXT = {
  idleMeta: "โมเดลที่ใช้จะแสดงหลังเริ่มวิเคราะห์",
  idleResult: "ยังไม่มีผลการวิเคราะห์",
  idleFile: "ยังไม่ได้เลือกไฟล์",
  readyUpload: "พร้อมวิเคราะห์ภาพที่เลือก",
  readyRecent: "พร้อมวิเคราะห์ภาพจากรายการล่าสุด",
  loading: "กำลังวิเคราะห์...",
  predict: "เริ่มวิเคราะห์",
  predicting: "กำลังวิเคราะห์",
  emptyRecent: "ยังไม่มีภาพล่าสุด",
};

const classLabels = {
  cataract: { th: "ต้อกระจก", en: "Cataract" },
  diabetic_retinopathy: { th: "เบาหวานขึ้นจอประสาทตา", en: "Diabetic Retinopathy" },
  glaucoma: { th: "ต้อหิน", en: "Glaucoma" },
  normal: { th: "ปกติ", en: "Normal" },
};

let selectedRecentUrl = "";
let selectedRecentFilename = "";
let previewObjectUrl = "";

function formatClassLabel(className) {
  const entry = classLabels[className];
  if (!entry) return className;
  return `${entry.th} (${entry.en})`;
}

function translateErrorMessage(message) {
  const knownErrors = {
    "No image uploaded": "ไม่พบภาพที่อัปโหลด",
    "Empty file": "ไฟล์ภาพว่างหรืออ่านไม่ได้",
    "Unknown model": "ไม่พบโมเดลที่เลือก",
    "Prediction failed": "วิเคราะห์ภาพไม่สำเร็จ",
    "Cannot load recent images": "โหลดภาพล่าสุดไม่สำเร็จ",
    "Cannot delete image": "ลบภาพไม่สำเร็จ",
    "Invalid filename": "ชื่อไฟล์ไม่ถูกต้อง",
    "File not found": "ไม่พบไฟล์ภาพ",
  };

  return knownErrors[message] || message;
}

function getActiveModelCard() {
  return document.querySelector(".model-card.is-active");
}

function buildModelSummary(card) {
  if (!card) return UI_TEXT.idleMeta;
  const name = card.dataset.modelName || card.dataset.modelId || "-";
  const group = card.dataset.modelGroup || "";
  return `โมเดลที่เลือก: ${name}${group ? ` • ${group}` : ""}`;
}

function updateFileStatus(text) {
  if (fileStatus) {
    fileStatus.textContent = text;
  }
}

function setIdleResult() {
  metaText.textContent = UI_TEXT.idleMeta;
  predText.textContent = UI_TEXT.idleResult;
  confText.textContent = "";
  probTable.hidden = true;
  probTable.innerHTML = "";
}

function setReadyState(message) {
  metaText.textContent = buildModelSummary(getActiveModelCard());
  predText.textContent = message;
  confText.textContent = "";
  probTable.hidden = true;
  probTable.innerHTML = "";
}

function showError(message) {
  errorBox.hidden = false;
  errorBox.textContent = translateErrorMessage(message);
}

function hideError() {
  errorBox.hidden = true;
  errorBox.textContent = "";
}

function releasePreviewObjectUrl() {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = "";
  }
}

if (selectBtn && imageInput) {
  selectBtn.addEventListener("click", () => imageInput.click());
}

function updateSelectedModelLabel(card) {
  if (!selectedModelLabel || !card) return;
  const name = card.dataset.modelName || card.dataset.modelId || "-";
  const group = card.dataset.modelGroup || "";
  selectedModelLabel.textContent = `ค่าปัจจุบัน: ${name}${group ? ` • ${group}` : ""}`;
}

function setActiveModel(modelId) {
  let activeCard = null;

  modelCards.forEach((card) => {
    const isActive = card.dataset.modelId === modelId;
    card.classList.toggle("is-active", isActive);
    card.setAttribute("aria-pressed", isActive ? "true" : "false");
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

function highlightRecent(filename) {
  recentGrid.querySelectorAll(".recent-item").forEach((item) => {
    const isActive = item.dataset.filename === filename;
    item.classList.toggle("is-active", isActive);
    item.setAttribute("aria-pressed", isActive ? "true" : "false");
  });
}

function renderRecent(images) {
  recentGrid.innerHTML = "";

  if (!images || images.length === 0) {
    const empty = document.createElement("div");
    empty.className = "recent-empty";
    empty.textContent = UI_TEXT.emptyRecent;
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
    btn.setAttribute("aria-pressed", "false");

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
    deleteBtn.textContent = "ลบ";
    deleteBtn.title = `ลบ ${name}`;
    deleteBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!window.confirm(`ลบภาพ "${name}" ออกจากรายการล่าสุด?`)) return;
      await deleteRecentImage(filename);
    });
    btn.appendChild(deleteBtn);

    btn.addEventListener("click", () => {
      hideError();
      releasePreviewObjectUrl();
      selectedRecentUrl = url;
      selectedRecentFilename = filename;
      imageInput.value = "";
      setPreview(url);
      updateFileStatus(`เลือกจากภาพล่าสุด: ${name}`);
      predictBtn.disabled = false;
      setReadyState(UI_TEXT.readyRecent);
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
  hideError();

  const file = imageInput.files?.[0];
  if (!file) {
    if (!selectedRecentUrl) {
      predictBtn.disabled = true;
      releasePreviewObjectUrl();
      resetPreview();
      updateFileStatus(UI_TEXT.idleFile);
      setIdleResult();
    }
    return;
  }

  selectedRecentUrl = "";
  selectedRecentFilename = "";
  highlightRecent("");
  releasePreviewObjectUrl();

  previewObjectUrl = URL.createObjectURL(file);
  setPreview(previewObjectUrl);

  updateFileStatus(`ไฟล์ที่เลือก: ${file.name}`);
  predictBtn.disabled = false;
  setReadyState(UI_TEXT.readyUpload);
});

function renderProbs(probs) {
  probTable.innerHTML = "";
  Object.entries(probs)
    .sort((a, b) => b[1] - a[1])
    .forEach(([labelKey, value]) => {
      const row = document.createElement("div");
      row.className = "prob-row";

      const name = document.createElement("div");
      name.className = "prob-name";
      name.textContent = formatClassLabel(labelKey);

      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("div");
      fill.style.width = `${Math.round(value * 100)}%`;
      bar.appendChild(fill);

      const pct = document.createElement("div");
      pct.className = "prob-pct";
      pct.textContent = `${(value * 100).toFixed(2)}%`;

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
        updateFileStatus(UI_TEXT.idleFile);
        setIdleResult();
      }
    }

    renderRecent(out.images || []);
  } catch (err) {
    showError(err.message || String(err));
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideError();

  const data = await buildPredictPayload();
  if (!data) return;

  predictBtn.disabled = true;
  predictBtn.textContent = UI_TEXT.predicting;
  metaText.textContent = buildModelSummary(getActiveModelCard());
  predText.textContent = UI_TEXT.loading;
  confText.textContent = "";
  probTable.hidden = true;

  try {
    const res = await fetch("/predict", { method: "POST", body: data });
    const out = await res.json();

    if (!out.ok) throw new Error(out.error || "Prediction failed");

    metaText.textContent = `โมเดลที่ใช้: ${out.model} • ${out.model_group}`;
    predText.textContent = `ผลคัดกรอง: ${formatClassLabel(out.pred_class)}`;
    confText.textContent = `ความมั่นใจ: ${(out.confidence * 100).toFixed(2)}%`;
    renderProbs(out.probs);

    if (out.model_id) {
      setActiveModel(out.model_id);
    }

    if (out.saved_image_url) {
      releasePreviewObjectUrl();
      selectedRecentUrl = out.saved_image_url;
      selectedRecentFilename = out.saved_image_filename || "";
      setPreview(out.saved_image_url);
      if (imageInput.files?.[0]) {
        updateFileStatus(`ไฟล์ที่เลือก: ${imageInput.files[0].name}`);
      }
    }

    if (out.recent_images) {
      renderRecent(out.recent_images);
    } else {
      await loadRecentImages();
    }
  } catch (err) {
    showError(err.message || String(err));
    setIdleResult();
  } finally {
    predictBtn.disabled = false;
    predictBtn.textContent = UI_TEXT.predict;
  }
});

updateFileStatus(UI_TEXT.idleFile);
setIdleResult();
loadRecentImages();
