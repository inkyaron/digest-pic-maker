import {
  DIGEST_PIC_MAKER_DEFAULTS,
  createDigestImage,
} from "./digest-pic-maker.js";

const EXAMPLE_VIDEO_URL = "https://i.imgur.com/Q4HKYFC.mp4";
const EXAMPLE_IMAGE_URL = "./assets/example-digest.png";

const elements = {
  urlInput: document.querySelector("#urlInput"),
  generateButton: document.querySelector("#generateButton"),
  resetButton: document.querySelector("#resetButton"),
  downloadButton: document.querySelector("#downloadButton"),
  copyButton: document.querySelector("#copyButton"),
  canvas: document.querySelector("#digestCanvas"),
  status: document.querySelector("#status"),
  colsInput: document.querySelector("#colsInput"),
  rowsInput: document.querySelector("#rowsInput"),
  timeSizeInput: document.querySelector("#timeSizeInput"),
  timeColorInput: document.querySelector("#timeColorInput"),
  mosaicInput: document.querySelector("#mosaicInput"),
  cellWidthInput: document.querySelector("#cellWidthInput"),
  settingsPanel: document.querySelector("#settingsPanel"),
};

const ctx = elements.canvas.getContext("2d", { willReadFrequently: true });

applyInitialDisplayMode();
drawEmptyCanvas();

document.querySelectorAll("input[name='presetMode']").forEach((input) => {
  input.addEventListener("change", () => {
    if (input.checked && input.value === "recommended") {
      applyRecommendedSettings();
    }
    updateSettingsVisibility();
  });
});

elements.generateButton.addEventListener("click", generateDigest);
elements.urlInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    generateDigest();
  }
});

elements.resetButton.addEventListener("click", () => {
  elements.urlInput.value = "";
  applyRecommendedSettings();
  applyInitialDisplayMode();
  drawEmptyCanvas();
  setStatus("動画URLを入力してください。");
  elements.downloadButton.disabled = true;
  elements.copyButton.disabled = true;
});

elements.downloadButton.addEventListener("click", () => {
  elements.canvas.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `digest-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, "image/png");
});

elements.copyButton.addEventListener("click", async () => {
  if (!navigator.clipboard || !window.ClipboardItem) {
    setStatus("このブラウザは画像コピーに対応していません。PNG保存を使ってください。", true);
    return;
  }
  try {
    const blob = await canvasToBlob(elements.canvas);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    setStatus("画像をクリップボードにコピーしました。");
  } catch (error) {
    setStatus(buildErrorMessage(error), true);
  }
});

function applyRecommendedSettings() {
  setNumber(elements.colsInput, DIGEST_PIC_MAKER_DEFAULTS.cols);
  setNumber(elements.rowsInput, DIGEST_PIC_MAKER_DEFAULTS.rows);
  setNumber(elements.timeSizeInput, DIGEST_PIC_MAKER_DEFAULTS.timeSize);
  elements.timeColorInput.value = DIGEST_PIC_MAKER_DEFAULTS.timeColor;
  elements.mosaicInput.checked = DIGEST_PIC_MAKER_DEFAULTS.mosaic;
  setNumber(elements.cellWidthInput, DIGEST_PIC_MAKER_DEFAULTS.cellWidth);
}

function updateSettingsVisibility() {
  const isCustom = document.querySelector("input[name='presetMode'][value='custom']").checked;
  elements.settingsPanel.classList.toggle("is-hidden", !isCustom);
}

function applyInitialDisplayMode() {
  const isDesktop = window.matchMedia("(min-width: 921px)").matches;
  const recommendedInput = document.querySelector("input[name='presetMode'][value='recommended']");
  const customInput = document.querySelector("input[name='presetMode'][value='custom']");
  recommendedInput.checked = !isDesktop;
  customInput.checked = isDesktop;
  updateSettingsVisibility();
}

async function generateDigest() {
  const rawUrl = elements.urlInput.value.trim() || EXAMPLE_VIDEO_URL;
  if (!elements.urlInput.value.trim()) {
    elements.urlInput.value = EXAMPLE_VIDEO_URL;
  }

  elements.generateButton.disabled = true;
  elements.downloadButton.disabled = true;
  elements.copyButton.disabled = true;

  try {
    await createDigestImage({
      url: rawUrl,
      canvas: elements.canvas,
      settings: readSettings(),
      onProgress: (progress) => {
        if (progress.message) {
          setStatus(progress.message);
        }
      },
    });

    elements.downloadButton.disabled = false;
    elements.copyButton.disabled = false;
    setStatus("生成完了。PNG保存または画像コピーができます。");
  } catch (error) {
    drawErrorCanvas(error);
    setStatus(buildErrorMessage(error), true);
  } finally {
    elements.generateButton.disabled = false;
  }
}

function readSettings() {
  return {
    cols: clampNumber(elements.colsInput.value, 1, 10, DIGEST_PIC_MAKER_DEFAULTS.cols),
    rows: clampNumber(elements.rowsInput.value, 1, 10, DIGEST_PIC_MAKER_DEFAULTS.rows),
    timeSize: clampNumber(elements.timeSizeInput.value, 12, 96, DIGEST_PIC_MAKER_DEFAULTS.timeSize),
    timeColor: elements.timeColorInput.value || DIGEST_PIC_MAKER_DEFAULTS.timeColor,
    mosaic: elements.mosaicInput.checked,
    cellWidth: clampNumber(elements.cellWidthInput.value, 120, 800, DIGEST_PIC_MAKER_DEFAULTS.cellWidth),
  };
}

function drawEmptyCanvas() {
  const image = new Image();
  image.onload = () => {
    elements.canvas.width = image.naturalWidth;
    elements.canvas.height = image.naturalHeight;
    ctx.drawImage(image, 0, 0);
    drawExampleHeader();
    drawExampleStamp();
  };
  image.onerror = () => {
    elements.canvas.width = 900;
    elements.canvas.height = 800;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, elements.canvas.width, elements.canvas.height);
    ctx.fillStyle = "#e7e7e7";
    ctx.font = "700 32px Arial, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillText("動画URLを入力して生成", elements.canvas.width / 2, elements.canvas.height / 2);
    drawExampleStamp();
  };
  image.src = EXAMPLE_IMAGE_URL;
}

function drawExampleHeader() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, elements.canvas.width, DIGEST_PIC_MAKER_DEFAULTS.headerHeight);
  ctx.fillStyle = "#e7e7e7";
  ctx.font = "700 16px Arial, 'Noto Sans JP', 'Yu Gothic', Meiryo, sans-serif";
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(`URL: ${EXAMPLE_VIDEO_URL}`, 10, 18);
  ctx.fillText("Duration: 0h 0m 25s", 10, 49);
  ctx.fillText(DIGEST_PIC_MAKER_DEFAULTS.serviceText, 10, 80);
}

function drawExampleStamp() {
  ctx.save();
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = "#ff0000";
  ctx.font = `700 ${Math.round(elements.canvas.width * 0.18)}px "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("（例）", elements.canvas.width / 2, elements.canvas.height / 2);
  ctx.restore();
  ctx.textAlign = "left";
}

function drawErrorCanvas(error) {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, elements.canvas.width, elements.canvas.height);
  ctx.fillStyle = "#f5d0c5";
  ctx.font = "700 26px Arial, sans-serif";
  ctx.textBaseline = "top";
  ctx.fillText("生成に失敗しました", 30, 30);
  ctx.font = "18px Arial, sans-serif";
  wrapText(error.message, 30, 78, elements.canvas.width - 60, 28);
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split("");
  let line = "";
  for (const char of words) {
    const nextLine = line + char;
    if (ctx.measureText(nextLine).width > maxWidth && line) {
      ctx.fillText(line, x, y);
      line = char;
      y += lineHeight;
    } else {
      line = nextLine;
    }
  }
  ctx.fillText(line, x, y);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

function setNumber(input, value) {
  input.value = String(value);
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", isError);
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("画像データを作成できませんでした。"));
      }
    }, "image/png");
  });
}

function buildErrorMessage(error) {
  return `${error.message} 完全クライアント側のため、配信元がCORSでcanvas描画を許可していない動画は生成できません。`;
}
