const DEFAULTS = {
  cols: 4,
  rows: 4,
  timeSize: 36,
  timeColor: "#ffffff",
  mosaic: false,
  cellWidth: 300,
  headerHeight: 125,
  serviceText: "Made in ダイジェスト画像メーカー https://inkyaron.github.io/digest-pic-maker/",
};

const SUPPORTED_HOSTS = [
  "i.imgur.com",
  "video.twimg.com",
];

const EXAMPLE_VIDEO_URL = "https://i.imgur.com/Q4HKYFC.mp4";
const EXAMPLE_IMAGE_URL = "./assets/example-digest.png";

const elements = {
  urlInput: document.querySelector("#urlInput"),
  generateButton: document.querySelector("#generateButton"),
  resetButton: document.querySelector("#resetButton"),
  downloadButton: document.querySelector("#downloadButton"),
  copyButton: document.querySelector("#copyButton"),
  sourceVideo: document.querySelector("#sourceVideo"),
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
let latestBlobUrl = "";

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
  setNumber(elements.colsInput, DEFAULTS.cols);
  setNumber(elements.rowsInput, DEFAULTS.rows);
  setNumber(elements.timeSizeInput, DEFAULTS.timeSize);
  elements.timeColorInput.value = DEFAULTS.timeColor;
  elements.mosaicInput.checked = DEFAULTS.mosaic;
  setNumber(elements.cellWidthInput, DEFAULTS.cellWidth);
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
  const videoUrl = normalizeVideoUrl(rawUrl);
  if (!videoUrl) {
    setStatus("対応動画URLを入力してください。", true);
    return;
  }

  const settings = readSettings();
  const frameCount = settings.cols * settings.rows;
  elements.generateButton.disabled = true;
  elements.downloadButton.disabled = true;
  elements.copyButton.disabled = true;
  setStatus("動画を読み込んでいます...");

  try {
    const video = elements.sourceVideo;
    await loadVideo(video, videoUrl);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (!duration || duration <= 0) {
      throw new Error("動画の長さを取得できませんでした。");
    }

    prepareCanvas(video, settings);
    drawHeader(videoUrl, duration, settings);

    for (let index = 0; index < frameCount; index += 1) {
      const timestamp = Math.min(Math.floor((duration * index) / frameCount), Math.max(0, duration - 0.05));
      setStatus(`キャプチャ中 ${index + 1}/${frameCount} (${formatTime(timestamp)})`);
      await seekVideo(video, timestamp);
      drawFrame(video, index, timestamp, settings);
      await waitForPaint();
    }

    elements.downloadButton.disabled = false;
    elements.copyButton.disabled = false;
    setStatus("生成完了。PNG保存または画像コピーができます。");
  } catch (error) {
    drawErrorCanvas(error);
    setStatus(buildErrorMessage(error), true);
  } finally {
    elements.generateButton.disabled = false;
    elements.sourceVideo.removeAttribute("src");
    elements.sourceVideo.load();
    if (latestBlobUrl) {
      URL.revokeObjectURL(latestBlobUrl);
      latestBlobUrl = "";
    }
  }
}

function normalizeVideoUrl(rawUrl) {
  if (!rawUrl) return "";
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "";
  }

  const host = parsed.hostname.toLowerCase();
  const isSupported = SUPPORTED_HOSTS.some((supportedHost) => host === supportedHost || host.endsWith(`.${supportedHost}`));
  const looksLikeMp4 = parsed.pathname.toLowerCase().endsWith(".mp4");
  if (!isSupported || !looksLikeMp4) {
    return "";
  }

  parsed.hash = "";
  if (host.includes("imgur.com") || host.includes("twimg.com")) {
    parsed.search = "";
  }
  return parsed.toString();
}

function readSettings() {
  return {
    cols: clampNumber(elements.colsInput.value, 1, 10, DEFAULTS.cols),
    rows: clampNumber(elements.rowsInput.value, 1, 10, DEFAULTS.rows),
    timeSize: clampNumber(elements.timeSizeInput.value, 12, 96, DEFAULTS.timeSize),
    timeColor: elements.timeColorInput.value || DEFAULTS.timeColor,
    mosaic: elements.mosaicInput.checked,
    cellWidth: clampNumber(elements.cellWidthInput.value, 120, 800, DEFAULTS.cellWidth),
    headerHeight: DEFAULTS.headerHeight,
    serviceText: DEFAULTS.serviceText,
  };
}

async function loadVideo(video, src) {
  try {
    await attachVideoSource(video, src);
  } catch {
    setStatus("直接読み込みに失敗しました。Blob経由で再試行しています...");
    const blob = await fetchVideoBlob(src);
    latestBlobUrl = URL.createObjectURL(blob);
    await attachVideoSource(video, latestBlobUrl);
  }
}

function attachVideoSource(video, src) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("動画の読み込みがタイムアウトしました。"));
    }, 30000);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
    };
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("動画を読み込めませんでした。URL、CORS、または配信元の制限を確認してください。"));
    };

    video.pause();
    video.crossOrigin = "anonymous";
    video.referrerPolicy = "no-referrer";
    video.preload = "auto";
    video.addEventListener("loadedmetadata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = src;
    video.load();
  });
}

async function fetchVideoBlob(src) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(src, {
      mode: "cors",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`動画取得に失敗しました。HTTP ${response.status}`);
    }
    return await response.blob();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("動画取得がタイムアウトしました。");
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function seekVideo(video, seconds) {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("指定時刻への移動がタイムアウトしました。"));
    }, 15000);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("指定時刻のキャプチャに失敗しました。"));
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = seconds;
  });
}

function prepareCanvas(video, settings) {
  const aspect = getVideoAspect(video);
  const cellWidth = settings.cellWidth;
  const cellHeight = Math.round(cellWidth / aspect);
  elements.canvas.width = cellWidth * settings.cols;
  elements.canvas.height = settings.headerHeight + cellHeight * settings.rows;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, elements.canvas.width, elements.canvas.height);
}

function drawHeader(videoUrl, duration, settings) {
  const lineHeight = 31;
  const fontSize = 16;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, elements.canvas.width, settings.headerHeight);
  ctx.fillStyle = "#e7e7e7";
  ctx.font = `700 ${fontSize}px Arial, "Noto Sans JP", "Yu Gothic", Meiryo, sans-serif`;
  ctx.textBaseline = "top";
  ctx.fillText(`URL: ${videoUrl}`, 10, 18);
  ctx.fillText(`Duration: ${formatDuration(duration)}`, 10, 18 + lineHeight);
  ctx.fillText(settings.serviceText, 10, 18 + lineHeight * 2);

  if (settings.mosaic) {
    const emojiSize = Math.min(86, Math.max(48, settings.headerHeight - 36));
    ctx.font = `${emojiSize}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText("😎", elements.canvas.width - 28, 18);
    ctx.textAlign = "left";
  }
}

function drawFrame(video, index, timestamp, settings) {
  const cellWidth = elements.canvas.width / settings.cols;
  const cellHeight = (elements.canvas.height - settings.headerHeight) / settings.rows;
  const col = index % settings.cols;
  const row = Math.floor(index / settings.cols);
  const x = Math.round(col * cellWidth);
  const y = Math.round(settings.headerHeight + row * cellHeight);

  ctx.fillStyle = "#000";
  ctx.fillRect(x, y, cellWidth, cellHeight);

  if (settings.mosaic) {
    drawMosaicVideo(video, x, y, cellWidth, cellHeight);
  } else {
    drawCoverVideo(video, x, y, cellWidth, cellHeight);
  }

  ctx.fillStyle = settings.timeColor;
  ctx.font = `700 ${settings.timeSize}px Arial, sans-serif`;
  ctx.textBaseline = "top";
  ctx.fillText(formatTime(timestamp), x + 5, y + 4);
}

function drawCoverVideo(video, x, y, width, height) {
  const videoAspect = getVideoAspect(video);
  const targetAspect = width / height;
  let sourceWidth = video.videoWidth;
  let sourceHeight = video.videoHeight;
  let sourceX = 0;
  let sourceY = 0;

  if (videoAspect > targetAspect) {
    sourceWidth = Math.round(sourceHeight * targetAspect);
    sourceX = Math.round((video.videoWidth - sourceWidth) / 2);
  } else if (videoAspect < targetAspect) {
    sourceHeight = Math.round(sourceWidth / targetAspect);
    sourceY = Math.round((video.videoHeight - sourceHeight) / 2);
  }

  ctx.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
}

function drawMosaicVideo(video, x, y, width, height) {
  const blockSize = Math.max(8, Math.round(Math.min(width, height) / 18));
  const smallWidth = Math.max(1, Math.ceil(width / blockSize));
  const smallHeight = Math.max(1, Math.ceil(height / blockSize));
  const scratch = document.createElement("canvas");
  scratch.width = smallWidth;
  scratch.height = smallHeight;
  const scratchCtx = scratch.getContext("2d");
  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = "low";
  drawCoverVideoToContext(scratchCtx, video, 0, 0, smallWidth, smallHeight);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, x, y, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}

function drawCoverVideoToContext(targetCtx, video, x, y, width, height) {
  const videoAspect = getVideoAspect(video);
  const targetAspect = width / height;
  let sourceWidth = video.videoWidth;
  let sourceHeight = video.videoHeight;
  let sourceX = 0;
  let sourceY = 0;

  if (videoAspect > targetAspect) {
    sourceWidth = Math.round(sourceHeight * targetAspect);
    sourceX = Math.round((video.videoWidth - sourceWidth) / 2);
  } else if (videoAspect < targetAspect) {
    sourceHeight = Math.round(sourceWidth / targetAspect);
    sourceY = Math.round((video.videoHeight - sourceHeight) / 2);
  }

  targetCtx.drawImage(video, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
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

function drawExampleHeader() {
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, elements.canvas.width, DEFAULTS.headerHeight);
  ctx.fillStyle = "#e7e7e7";
  ctx.font = "700 16px Arial, 'Noto Sans JP', 'Yu Gothic', Meiryo, sans-serif";
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(`URL: ${EXAMPLE_VIDEO_URL}`, 10, 18);
  ctx.fillText("Duration: 0h 0m 25s", 10, 49);
  ctx.fillText(DEFAULTS.serviceText, 10, 80);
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

function getVideoAspect(video) {
  if (video.videoWidth && video.videoHeight) {
    return video.videoWidth / video.videoHeight;
  }
  return 16 / 9;
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${hours}:${minutes}:${String(rest).padStart(2, "0")}`;
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${hours}h ${minutes}m ${rest}s`;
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

function waitForPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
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
