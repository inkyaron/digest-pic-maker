export const DIGEST_PIC_MAKER_DEFAULTS = {
  cols: 4,
  rows: 4,
  timeSize: 36,
  timeColor: "#ffffff",
  mosaic: false,
  cellWidth: 300,
  headerHeight: 125,
  serviceText: "Made in ダイジェスト画像メーカー https://inkyaron.github.io/digest-pic-maker/",
  supportedHosts: ["i.imgur.com", "video.twimg.com"],
};

export function normalizeVideoUrl(rawUrl, options = {}) {
  if (!rawUrl) return "";

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "";
  }

  const supportedHosts = options.supportedHosts || DIGEST_PIC_MAKER_DEFAULTS.supportedHosts;
  const host = parsed.hostname.toLowerCase();
  const isSupported = supportedHosts.some((supportedHost) => host === supportedHost || host.endsWith(`.${supportedHost}`));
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

export async function createDigestImage(options) {
  const canvas = options?.canvas;
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new Error("canvas要素を指定してください。");
  }

  const videoUrl = normalizeVideoUrl(options.url, options);
  if (!videoUrl) {
    throw new Error("対応動画URLを指定してください。");
  }

  const settings = normalizeSettings(options.settings);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const video = options.video || document.createElement("video");
  let blobUrl = "";

  try {
    reportProgress(options.onProgress, { phase: "loading", message: "動画を読み込んでいます..." });
    await loadVideo(video, videoUrl, async () => {
      reportProgress(options.onProgress, { phase: "retrying", message: "直接読み込みに失敗しました。Blob経由で再試行しています..." });
      const blob = await fetchVideoBlob(videoUrl);
      blobUrl = URL.createObjectURL(blob);
      return blobUrl;
    });

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (!duration || duration <= 0) {
      throw new Error("動画の長さを取得できませんでした。");
    }

    prepareCanvas(canvas, ctx, video, settings);
    drawHeader(ctx, canvas, videoUrl, duration, settings);

    const frameCount = settings.cols * settings.rows;
    for (let index = 0; index < frameCount; index += 1) {
      const timestamp = Math.min(Math.floor((duration * index) / frameCount), Math.max(0, duration - 0.05));
      reportProgress(options.onProgress, {
        phase: "capturing",
        index,
        total: frameCount,
        timestamp,
        message: `キャプチャ中 ${index + 1}/${frameCount} (${formatTime(timestamp)})`,
      });
      await seekVideo(video, timestamp);
      drawFrame(ctx, canvas, video, index, timestamp, settings);
      await waitForPaint();
    }

    reportProgress(options.onProgress, { phase: "done", message: "生成完了。", duration });
    return {
      url: videoUrl,
      duration,
      width: canvas.width,
      height: canvas.height,
      settings,
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
    }
  }
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${hours}h ${minutes}m ${rest}s`;
}

function normalizeSettings(settings = {}) {
  return {
    cols: clampNumber(settings.cols, 1, 10, DIGEST_PIC_MAKER_DEFAULTS.cols),
    rows: clampNumber(settings.rows, 1, 10, DIGEST_PIC_MAKER_DEFAULTS.rows),
    timeSize: clampNumber(settings.timeSize, 12, 96, DIGEST_PIC_MAKER_DEFAULTS.timeSize),
    timeColor: settings.timeColor || DIGEST_PIC_MAKER_DEFAULTS.timeColor,
    mosaic: Boolean(settings.mosaic),
    cellWidth: clampNumber(settings.cellWidth, 120, 800, DIGEST_PIC_MAKER_DEFAULTS.cellWidth),
    headerHeight: clampNumber(settings.headerHeight, 80, 260, DIGEST_PIC_MAKER_DEFAULTS.headerHeight),
    serviceText: settings.serviceText || DIGEST_PIC_MAKER_DEFAULTS.serviceText,
  };
}

async function loadVideo(video, src, getFallbackSrc) {
  try {
    await attachVideoSource(video, src);
  } catch {
    const fallbackSrc = await getFallbackSrc();
    await attachVideoSource(video, fallbackSrc);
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
    video.muted = true;
    video.playsInline = true;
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

function prepareCanvas(canvas, ctx, video, settings) {
  const aspect = getVideoAspect(video);
  const cellHeight = Math.round(settings.cellWidth / aspect);
  canvas.width = settings.cellWidth * settings.cols;
  canvas.height = settings.headerHeight + cellHeight * settings.rows;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function drawHeader(ctx, canvas, videoUrl, duration, settings) {
  const lineHeight = 31;
  const fontSize = 16;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, settings.headerHeight);
  ctx.fillStyle = "#e7e7e7";
  ctx.font = `700 ${fontSize}px Arial, "Noto Sans JP", "Yu Gothic", Meiryo, sans-serif`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(`URL: ${videoUrl}`, 10, 18);
  ctx.fillText(`Duration: ${formatDuration(duration)}`, 10, 18 + lineHeight);
  ctx.fillText(settings.serviceText, 10, 18 + lineHeight * 2);

  if (settings.mosaic) {
    const emojiSize = Math.min(86, Math.max(48, settings.headerHeight - 36));
    ctx.font = `${emojiSize}px "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText("😎", canvas.width - 28, 18);
    ctx.textAlign = "left";
  }
}

function drawFrame(ctx, canvas, video, index, timestamp, settings) {
  const cellWidth = canvas.width / settings.cols;
  const cellHeight = (canvas.height - settings.headerHeight) / settings.rows;
  const col = index % settings.cols;
  const row = Math.floor(index / settings.cols);
  const x = Math.round(col * cellWidth);
  const y = Math.round(settings.headerHeight + row * cellHeight);

  ctx.fillStyle = "#000";
  ctx.fillRect(x, y, cellWidth, cellHeight);

  if (settings.mosaic) {
    drawMosaicVideo(ctx, video, x, y, cellWidth, cellHeight);
  } else {
    drawCoverVideo(ctx, video, x, y, cellWidth, cellHeight);
  }

  ctx.fillStyle = settings.timeColor;
  ctx.font = `700 ${settings.timeSize}px Arial, sans-serif`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(formatTime(timestamp), x + 5, y + 4);
}

function drawCoverVideo(ctx, video, x, y, width, height) {
  const source = getCoverSourceRect(video, width, height);
  ctx.drawImage(video, source.x, source.y, source.width, source.height, x, y, width, height);
}

function drawMosaicVideo(ctx, video, x, y, width, height) {
  const blockSize = Math.max(8, Math.round(Math.min(width, height) / 18));
  const smallWidth = Math.max(1, Math.ceil(width / blockSize));
  const smallHeight = Math.max(1, Math.ceil(height / blockSize));
  const scratch = document.createElement("canvas");
  scratch.width = smallWidth;
  scratch.height = smallHeight;
  const scratchCtx = scratch.getContext("2d");
  scratchCtx.imageSmoothingEnabled = true;
  scratchCtx.imageSmoothingQuality = "low";
  drawCoverVideo(scratchCtx, video, 0, 0, smallWidth, smallHeight);

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(scratch, x, y, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
}

function getCoverSourceRect(video, width, height) {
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

  return { x: sourceX, y: sourceY, width: sourceWidth, height: sourceHeight };
}

function getVideoAspect(video) {
  if (video.videoWidth && video.videoHeight) {
    return video.videoWidth / video.videoHeight;
  }
  return 16 / 9;
}

function reportProgress(callback, payload) {
  if (typeof callback === "function") {
    callback(payload);
  }
}

function waitForPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}
