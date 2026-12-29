/**
 * Draws a finished roadmap as a picture to keep or share.
 */
import type { StepLink } from "./roadmap";

interface FinishImage {
  title: string;
  summary: string;
  concepts: string[];
  links: StepLink[];
}

const WIDTH = 1200;
const MARGIN = 90;
const RAIL_X = 330;
const ROW = 72;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const line = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(line).width <= maxWidth) lines[lines.length - 1] = line;
    else lines.push(word);
  }
  return lines;
}

function shorten(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) end--;
  return `${text.slice(0, end).trimEnd()}…`;
}

export async function saveFinishImage({ title, summary, concepts, links }: FinishImage): Promise<void> {
  await document.fonts.ready;
  const root = getComputedStyle(document.documentElement);
  const display = root.getPropertyValue("--font-display") || "Georgia";
  const body = root.getPropertyValue("--font-body") || "sans-serif";

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Can't draw here");

  const titleFont = `700 60px ${display}`;
  ctx.font = titleFont;
  const titleLines = wrap(ctx, title, WIDTH - MARGIN * 2);
  const summaryFont = `400 30px ${body}`;
  ctx.font = summaryFont;
  const summaryLines = wrap(ctx, summary, WIDTH - MARGIN * 2);
  const summaryTop = MARGIN + titleLines.length * 72 + 24;
  const listTop = summaryTop + summaryLines.length * 42 + 34;

  // Resizing clears the canvas, so everything is drawn after this
  canvas.width = WIDTH;
  canvas.height = listTop + concepts.length * ROW + 130;
  ctx.fillStyle = "#12302A";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textBaseline = "middle";

  ctx.font = titleFont;
  ctx.fillStyle = "#F1F4EA";
  titleLines.forEach((line, i) => ctx.fillText(line, MARGIN, MARGIN + 30 + i * 72));
  ctx.font = summaryFont;
  ctx.fillStyle = "#A9BFB5";
  summaryLines.forEach((line, i) => ctx.fillText(line, MARGIN, summaryTop + i * 42));

  const y = (i: number) => listTop + (i + 0.5) * ROW;
  const longest = Math.max(1, ...links.map((l) => Math.abs(l.to - l.from)));
  ctx.strokeStyle = "#F5D565";
  ctx.lineWidth = 3;
  for (const { from, to } of links) {
    const reach = (RAIL_X - MARGIN - 20) * (0.25 + (0.75 * Math.abs(to - from)) / longest);
    const bend = RAIL_X - reach / 0.75;
    ctx.beginPath();
    ctx.moveTo(RAIL_X, y(from));
    ctx.bezierCurveTo(bend, y(from), bend, y(to), RAIL_X, y(to));
    ctx.stroke();
  }

  concepts.forEach((concept, i) => {
    ctx.beginPath();
    ctx.arc(RAIL_X, y(i), 21, 0, Math.PI * 2);
    ctx.fillStyle = "#F5D565";
    ctx.fill();
    ctx.font = `700 21px ${body}`;
    ctx.fillStyle = "#0C2420";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), RAIL_X, y(i) + 1);
    ctx.textAlign = "left";
    ctx.font = `600 32px ${display}`;
    ctx.fillStyle = "#F1F4EA";
    ctx.fillText(shorten(ctx, concept, WIDTH - RAIL_X - 45 - MARGIN), RAIL_X + 45, y(i));
  });

  ctx.font = `700 28px ${display}`;
  ctx.fillText("VaultFlow.ai", MARGIN, canvas.height - 55);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The picture couldn't be made");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "finished-roadmap.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
