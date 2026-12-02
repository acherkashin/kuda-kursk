import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { extname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { writeAtomically } from "./vkPublicWall.mjs";

const imageTypes = new Map([
  [".jpg", "jpeg"], [".jpeg", "jpeg"], [".png", "png"], [".webp", "webp"],
]);
const width = 1080;
const height = 1350;
const padding = 72;
const usage = "node tools/renderEventCover.mjs --image <фото> --output <обложка.png> --title <название> --date <дата> --venue <площадка> --address <адрес>";

function escapeXml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function estimatedWidth(text) {
  return [...text].reduce((sum, character) => sum + (
    /[ШЩМЮЖW%]/u.test(character) ? 1 :
      /[.,:; !'()ijl1]/u.test(character) ? 0.36 :
        0.73
  ), 0);
}

function fit(text, preferredSize, minSize, maxLines, maxWidth) {
  const words = text.split(/\s+/u);
  for (let fontSize = preferredSize; fontSize >= minSize; fontSize -= 2) {
    const lines = [""];
    for (const word of words) {
      const current = lines.at(-1);
      const combined = current ? current + " " + word : word;
      if (current && estimatedWidth(combined) * fontSize > maxWidth) lines.push(word);
      else lines[lines.length - 1] = combined;
    }
    if (lines.length <= maxLines && lines.every((line) => estimatedWidth(line) * fontSize <= maxWidth)) {
      return { lines, fontSize, lineHeight: Math.round(fontSize * 1.14) };
    }
  }
  throw new Error("Сократите текст для обложки: " + text);
}

function label({ lines, fontSize, lineHeight }, y, x = padding) {
  return `<text font-size="${fontSize}">${lines.map((line, index) =>
    `<tspan x="${x}" y="${y + index * lineHeight}">${escapeXml(line)}</tspan>`).join("")}</text>`;
}

function poster(photo, { title, date, venue, address }) {
  const contentWidth = width - padding * 2;
  const titleText = fit(title, 82, 44, 2, contentWidth);
  const dateText = fit(date, 44, 32, 1, contentWidth);
  const venueText = fit(venue, 37, 29, 1, contentWidth - 44);
  const addressText = fit(address, 32, 26, 2, contentWidth - 44);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
       width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="top" x2="0" y2="1">
      <stop stop-color="#fdfaf6"/><stop offset="1" stop-color="#fdfaf6" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="bottom" x2="0" y2="1">
      <stop stop-color="#fdfaf6" stop-opacity="0"/><stop offset="1" stop-color="#fdfaf6"/>
    </linearGradient>
    <clipPath id="photo"><rect y="226" width="1080" height="892"/></clipPath>
  </defs>
  <rect width="1080" height="1350" fill="#fdfaf6"/>
  <image y="226" width="1080" height="892" preserveAspectRatio="xMidYMid slice" clip-path="url(#photo)" xlink:href="${photo}"/>
  <rect y="226" width="1080" height="100" fill="url(#top)"/>
  <rect y="1006" width="1080" height="112" fill="url(#bottom)"/>
  <g fill="#1a1410" font-family="Georgia, serif" font-weight="700">${label(titleText, 125)}</g>
  <g fill="#a5410b" font-family="Arial, sans-serif" font-weight="700">${label(dateText, 1146)}</g>
  <g fill="#1a1410" font-family="Arial, sans-serif">
    <g font-weight="700">${label(venueText, 1207, padding + 44)}</g>
    ${label(addressText, 1250, padding + 44)}
  </g>
  <path d="M92 1192a12 12 0 1 0-23 0c0 8 11.5 22 11.5 22s11.5-14 11.5-22Z"
        fill="none" stroke="#a5410b" stroke-width="3"/><circle cx="80.5" cy="1190" r="3" fill="#a5410b"/>
</svg>`;
}

async function main() {
  const keys = ["image", "output", "title", "date", "venue", "address"];
  const { values } = parseArgs({
    options: { ...Object.fromEntries(keys.map((key) => [key, { type: "string" }])), help: { type: "boolean", short: "h" } },
  });
  if (values.help) return console.log(usage);
  for (const key of keys) {
    values[key] = values[key]?.trim();
    if (!values[key]) throw new Error(`Укажите --${key}.\n${usage}`);
  }
  const type = imageTypes.get(extname(values.image).toLowerCase());
  if (!type || extname(values.output).toLowerCase() !== ".png") {
    throw new Error("Укажите исходное фото JPEG, PNG или WebP и выходной файл PNG.");
  }
  const photo = await readFile(values.image);
  const svg = poster(`data:image/${type};base64,${photo.toString("base64")}`, values);
  const result = spawnSync("rsvg-convert", [], { input: svg, maxBuffer: 16 * 1024 * 1024 });
  if (result.error?.code === "ENOENT") throw new Error("Для рендера требуется rsvg-convert из librsvg.");
  if (result.status !== 0 || !result.stdout?.length) throw new Error("Не удалось отрисовать обложку: " + (result.stderr?.toString().trim() || result.error?.message));
  const output = resolve(values.output);
  await writeAtomically(output, result.stdout);
  console.log(output);
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
