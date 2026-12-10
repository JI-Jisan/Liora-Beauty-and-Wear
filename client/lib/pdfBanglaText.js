// Renders Unicode Bangla (and mixed Bangla + English + ৳) text crisply into jsPDF
// using the browser's native HarfBuzz/DirectWrite text shaper via offscreen Canvas.
// Pure ASCII strings fall back to native jsPDF doc.text() with zero overhead.

const BANGLA_FONT_STACK =
  '"Noto Sans Bengali", "Hind Siliguri", "Nirmala UI", "Vrinda", "SolaimanLipi", "Kalpurush", "Bangla Sangam MN", Arial, sans-serif';

const PX_PER_MM = 11; // ~280 DPI equivalent for razor-sharp PDF text & zoom clarity
const PT_TO_MM = 25.4 / 72;

let fontPromise = null;

export function hasNonAscii(str) {
  return /[^\x20-\x7E]/.test(String(str || ""));
}

export async function ensurePdfBanglaFontLoaded() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  if (!fontPromise) {
    fontPromise = (async () => {
      try {
        const linkId = "liora-noto-sans-bengali-pdf";
        if (!document.getElementById(linkId)) {
          const link = document.createElement("link");
          link.id = linkId;
          link.rel = "stylesheet";
          link.href =
            "https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;600;700&display=swap";
          document.head.appendChild(link);
        }
        if (document.fonts && typeof document.fonts.load === "function") {
          await Promise.race([
            Promise.all([
              document.fonts.load('400 16px "Noto Sans Bengali"'),
              document.fonts.load('700 16px "Noto Sans Bengali"'),
            ]),
            new Promise((resolve) => setTimeout(resolve, 1400)),
          ]);
        }
      } catch {
        // Safe fallback to OS Bangla font (Nirmala UI / Vrinda / Noto Sans Bengali)
      }
    })();
  }

  return fontPromise;
}

function toCssColor(color, fallback = "#0f172a") {
  if (Array.isArray(color) && color.length >= 3) {
    return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
  }
  if (typeof color === "string" && color.trim()) {
    return color.trim();
  }
  return fallback;
}

function getMeasureContext(fontSizePt, fontStyle = "normal") {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const fontSizeMm = fontSizePt * PT_TO_MM;
  const fontPx = Math.max(8, fontSizeMm * PX_PER_MM);
  const weight = String(fontStyle).toLowerCase().includes("bold") ? "700" : "400";
  ctx.font = `${weight} ${fontPx}px ${BANGLA_FONT_STACK}`;
  return { ctx, fontPx };
}

function wrapTextCanvas(ctx, text, maxWidthPx) {
  const raw = String(text || "");
  if (!raw) return [""];
  if (!maxWidthPx || maxWidthPx <= 0) {
    return raw.split(/\r?\n/);
  }

  const segmenter =
    typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("bn", { granularity: "grapheme" })
      : null;

  const splitGraphemes = (word) => {
    if (segmenter) {
      return Array.from(segmenter.segment(word), (s) => s.segment);
    }
    return Array.from(word);
  };

  const lines = [];
  const paragraphs = raw.split(/\r?\n/);

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }

    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidthPx) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          current = "";
        }
        if (ctx.measureText(word).width <= maxWidthPx) {
          current = word;
        } else {
          // Break single oversized token safely on grapheme boundaries
          let chunk = "";
          for (const g of splitGraphemes(word)) {
            if (ctx.measureText(chunk + g).width <= maxWidthPx) {
              chunk += g;
            } else {
              if (chunk) lines.push(chunk);
              chunk = g;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

export function getSmartTextWidth(doc, text, opts = {}) {
  const str = String(text || "");
  if (!str) return 0;
  if (!hasNonAscii(str) || typeof document === "undefined") {
    return doc.getTextWidth(str);
  }
  const fontSizePt = opts.fontSizePt ?? doc.getFontSize();
  const fontStyle = opts.fontStyle ?? doc.getFont()?.fontStyle ?? "normal";
  const measured = getMeasureContext(fontSizePt, fontStyle);
  if (!measured) return doc.getTextWidth(str);
  return measured.ctx.measureText(str).width / PX_PER_MM;
}

export function splitSmartText(doc, text, maxWidthMm, opts = {}) {
  const str = String(text || "");
  if (!str) return [""];
  if (!hasNonAscii(str) || typeof document === "undefined") {
    return doc.splitTextToSize(str, maxWidthMm);
  }
  const fontSizePt = opts.fontSizePt ?? doc.getFontSize();
  const fontStyle = opts.fontStyle ?? doc.getFont()?.fontStyle ?? "normal";
  const measured = getMeasureContext(fontSizePt, fontStyle);
  if (!measured) return doc.splitTextToSize(str, maxWidthMm);
  return wrapTextCanvas(measured.ctx, str, maxWidthMm * PX_PER_MM);
}

/**
 * Draws either ASCII (native vector text) or Unicode/Bangla (high-DPI shaped canvas PNG)
 * at the exact baseline (xMm, yMm).
 * Returns { lineCount, lineStepMm, totalHeightMm }.
 */
export function drawSmartText(doc, text, xMm, yMm, opts = {}) {
  const str = String(text ?? "");
  const align = opts.align || "left";
  const fontSizePt = opts.fontSizePt ?? doc.getFontSize();
  const fontStyle = opts.fontStyle ?? doc.getFont()?.fontStyle ?? "normal";
  const lineHeightFactor = opts.lineHeightFactor || 1.28;
  const maxWidthMm = opts.maxWidthMm || null;
  const lineStepMm = fontSizePt * PT_TO_MM * lineHeightFactor;

  if (!str) {
    return { lineCount: 1, lineStepMm, totalHeightMm: lineStepMm };
  }

  // Fast native vector path for pure ASCII
  if (!hasNonAscii(str) || typeof document === "undefined") {
    const lines = maxWidthMm ? doc.splitTextToSize(str, maxWidthMm) : [str];
    doc.text(lines, xMm, yMm, align !== "left" ? { align } : undefined);
    const count = Array.isArray(lines) ? lines.length : 1;
    return { lineCount: count, lineStepMm, totalHeightMm: count * lineStepMm };
  }

  // High-DPI HarfBuzz/DirectWrite shaped Canvas path for Bangla / Unicode
  const setup = getMeasureContext(fontSizePt, fontStyle);
  if (!setup) {
    doc.text(str, xMm, yMm, align !== "left" ? { align } : undefined);
    return { lineCount: 1, lineStepMm, totalHeightMm: lineStepMm };
  }

  const { ctx, fontPx } = setup;
  const lines = wrapTextCanvas(
    ctx,
    str,
    maxWidthMm ? maxWidthMm * PX_PER_MM : null
  );

  const lineStepPx = fontPx * lineHeightFactor;
  const ascentPx = fontPx * 1.12;
  const descentPx = fontPx * 0.48;

  let maxLineWidthPx = 4;
  for (const line of lines) {
    const w = ctx.measureText(line).width;
    if (w > maxLineWidthPx) maxLineWidthPx = w;
  }

  const padX = 4;
  const canvasW = Math.max(4, Math.ceil(maxLineWidthPx + padX * 2));
  const canvasH = Math.max(
    4,
    Math.ceil(ascentPx + descentPx + (lines.length - 1) * lineStepPx)
  );

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const drawCtx = canvas.getContext("2d");

  const weight = String(fontStyle).toLowerCase().includes("bold") ? "700" : "400";
  drawCtx.font = `${weight} ${fontPx}px ${BANGLA_FONT_STACK}`;
  drawCtx.fillStyle = toCssColor(opts.color ?? doc.getTextColor?.());
  drawCtx.textBaseline = "alphabetic";
  drawCtx.textAlign = align === "right" ? "right" : align === "center" ? "center" : "left";

  const drawX =
    align === "right" ? canvasW - padX : align === "center" ? canvasW / 2 : padX;

  lines.forEach((line, idx) => {
    drawCtx.fillText(line, drawX, ascentPx + idx * lineStepPx);
  });

  const imgWidthMm = canvasW / PX_PER_MM;
  const imgHeightMm = canvasH / PX_PER_MM;
  const padMm = padX / PX_PER_MM;

  let imgX = xMm - padMm;
  if (align === "right") {
    imgX = xMm + padMm - imgWidthMm;
  } else if (align === "center") {
    imgX = xMm - imgWidthMm / 2;
  }

  const imgY = yMm - ascentPx / PX_PER_MM;
  doc.addImage(canvas.toDataURL("image/png"), "PNG", imgX, imgY, imgWidthMm, imgHeightMm);

  return {
    lineCount: lines.length,
    lineStepMm,
    totalHeightMm: lines.length * lineStepMm,
  };
}
