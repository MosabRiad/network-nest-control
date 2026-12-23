import { picturesPdf } from "./pdf";
import {
  DESIGN_CAPTION,
  DESIGN_FIELDS,
  sheetLayout,
  sheetPages,
  sheetSize,
  type CardDesign,
  type CardFace,
  type DesignField,
} from "./rules";

/** Dots per inch of the drawn sheets: sharp on paper, light enough for a thousand cards. */
const DPI = 150;
const PX = DPI / 25.4;
const FONT = '"IBM Plex Sans Arabic", sans-serif';
const BOLD: DesignField[] = ["network", "username", "password"];
const ARABIC = /[\u0600-\u06FF]/;

async function loadPicture(address: string): Promise<HTMLImageElement> {
  const picture = new Image();
  picture.src = address;
  await picture.decode();
  return picture;
}

/** One card, drawn the way `DesignCard` shows it on screen. */
function drawCard(
  pen: CanvasRenderingContext2D,
  design: CardDesign,
  face: CardFace,
  picture: HTMLImageElement | null,
  box: { x: number; y: number; width: number; height: number },
) {
  pen.save();
  pen.beginPath();
  pen.rect(box.x, box.y, box.width, box.height);
  pen.clip();
  pen.fillStyle = design.background;
  pen.fillRect(box.x, box.y, box.width, box.height);
  if (picture) {
    // Fill the card and crop what does not fit, like the screen does.
    const scale = Math.max(box.width / picture.width, box.height / picture.height);
    const width = picture.width * scale;
    const height = picture.height * scale;
    pen.drawImage(
      picture,
      box.x + (box.width - width) / 2,
      box.y + (box.height - height) / 2,
      width,
      height,
    );
  }
  pen.textBaseline = "middle";
  pen.textAlign = "right";
  for (const field of DESIGN_FIELDS) {
    const at = design.fields[field];
    const value = face[field];
    if (!at.show || !value) continue;
    const size = (at.size / 100) * box.height;
    const caption = design.labels ? DESIGN_CAPTION[field] : undefined;
    const captionText = caption ? `${caption}: ` : "";
    const captionFont = `400 ${size}px ${FONT}`;
    const valueFont = `${BOLD.includes(field) ? 700 : 500} ${size}px ${FONT}`;
    pen.font = captionFont;
    pen.direction = "rtl";
    const captionWidth = captionText ? pen.measureText(captionText).width : 0;
    pen.font = valueFont;
    pen.direction = ARABIC.test(value) ? "rtl" : "ltr";
    const valueWidth = pen.measureText(value).width;
    // The card reads right to left: the caption sits right of its value.
    const right = box.x + (at.x / 100) * box.width + (captionWidth + valueWidth) / 2;
    const middle = box.y + (at.y / 100) * box.height;
    pen.fillStyle = at.color;
    pen.fillText(value, right - captionWidth, middle);
    if (captionText) {
      pen.font = captionFont;
      pen.direction = "rtl";
      pen.globalAlpha = 0.85;
      pen.fillText(captionText, right, middle);
      pen.globalAlpha = 1;
    }
  }
  pen.restore();
}

/**
 * The cards as a printable PDF: A4 sheets laid out exactly as the design says, one card per
 * face. Runs in the browser only.
 */
export async function cardsPdf(
  design: CardDesign,
  faces: CardFace[],
  onSheet?: (done: number, total: number) => void,
): Promise<Blob> {
  const sheet = design.sheet;
  const page = sheetSize(sheet);
  const { columns, perPage } = sheetLayout(design);
  const pages = sheetPages(faces, perPage);
  if (pages.length === 0) throw new Error("مقاس الكرت أكبر من الورقة.");
  await Promise.all(
    [400, 500, 700].map((weight) => document.fonts.load(`${weight} 24px ${FONT}`, "كرت Aa 123")),
  ).catch(() => undefined);
  const picture = design.image
    ? await loadPicture(design.image).catch(() => {
        throw new Error("تعذّر تحميل صورة خلفية التصميم.");
      })
    : null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(page.width * PX);
  canvas.height = Math.round(page.height * PX);
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("المتصفح لا يدعم رسم الملف.");
  const width = design.width * PX;
  const height = design.height * PX;
  const gap = sheet.gap * PX;
  // The grid sits in the middle of the sheet's width and starts at its top margin.
  const left = (canvas.width - (columns * width + (columns - 1) * gap)) / 2;
  const top = sheet.margin * PX;
  const pictures: Uint8Array[] = [];
  for (const [index, cards] of pages.entries()) {
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    cards.forEach((face, i) => {
      const box = {
        x: left + (i % columns) * (width + gap),
        y: top + Math.floor(i / columns) * (height + gap),
        width,
        height,
      };
      drawCard(pen, design, face, picture, box);
      if (sheet.cutLines) {
        pen.save();
        pen.strokeStyle = "#b5b5b5";
        pen.lineWidth = Math.max(1, 0.2 * PX);
        pen.setLineDash([1.2 * PX, 1.2 * PX]);
        pen.strokeRect(box.x, box.y, box.width, box.height);
        pen.restore();
      }
    });
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("تعذّر رسم ورقة الكروت.");
    pictures.push(new Uint8Array(await blob.arrayBuffer()));
    onSheet?.(index + 1, pages.length);
  }
  const bytes = picturesPdf(pictures, {
    widthPt: (page.width / 25.4) * 72,
    heightPt: (page.height / 25.4) * 72,
    widthPx: canvas.width,
    heightPx: canvas.height,
  });
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: "application/pdf" });
}
