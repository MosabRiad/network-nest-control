import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import {
  DESIGN_CAPTION,
  DESIGN_FIELDS,
  DESIGN_FIELD_LABEL,
  MAX_DESIGN_IMAGE_CHARS,
  type CardDesign,
  type CardFace,
  type DesignField,
} from "./rules";

type Look = Pick<
  CardDesign,
  "width" | "height" | "background" | "image" | "labels" | "fields"
>;

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 2) / 2));
const STEP: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * One card as it prints. It fills the width it is given and keeps the design's shape, so the
 * same drawing serves the list, the editor and the printed sheet. With `edit`, each value can
 * be dragged, or moved with the arrow keys.
 */
export function DesignCard({
  design,
  face,
  edit,
}: {
  design: Look;
  face: CardFace;
  edit?: {
    picked: DesignField;
    onPick: (field: DesignField) => void;
    onMove: (field: DesignField, x: number, y: number) => void;
  };
}) {
  const box = useRef<HTMLDivElement>(null);
  const held = useRef<DesignField | null>(null);
  const follow = (field: DesignField, e: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || !edit) return;
    edit.onMove(
      field,
      clamp(((e.clientX - rect.left) / rect.width) * 100),
      clamp(((e.clientY - rect.top) / rect.height) * 100),
    );
  };
  return (
    <div
      ref={box}
      className="design-card"
      dir="rtl"
      style={{ aspectRatio: `${design.width} / ${design.height}`, background: design.background }}
    >
      {design.image && <img src={design.image} alt="" draggable={false} />}
      {DESIGN_FIELDS.map((field) => {
        const at = design.fields[field];
        if (!at.show) return null;
        const caption = design.labels ? DESIGN_CAPTION[field] : undefined;
        const style: CSSProperties = {
          left: `${at.x}%`,
          top: `${at.y}%`,
          fontSize: `${at.size}cqh`,
          color: at.color,
        };
        const words = (
          <>
            {caption && <span className="design-caption">{caption}: </span>}
            <bdi>{face[field]}</bdi>
          </>
        );
        if (!edit) {
          return (
            <span key={field} className={`design-field field-${field}`} style={style}>
              {words}
            </span>
          );
        }
        return (
          <button
            key={field}
            type="button"
            className={`design-field field-${field} is-editable ${edit.picked === field ? "is-picked" : ""}`}
            style={style}
            aria-label={`تحريك ${DESIGN_FIELD_LABEL[field]}`}
            aria-pressed={edit.picked === field}
            onPointerDown={(e) => {
              held.current = field;
              e.currentTarget.setPointerCapture(e.pointerId);
              edit.onPick(field);
            }}
            onPointerMove={(e) => {
              if (held.current === field) follow(field, e);
            }}
            onPointerUp={() => {
              held.current = null;
            }}
            onPointerCancel={() => {
              held.current = null;
            }}
            onFocus={() => edit.onPick(field)}
            onKeyDown={(e: KeyboardEvent) => {
              const step = STEP[e.key];
              if (!step) return;
              e.preventDefault();
              edit.onMove(field, clamp(at.x + step[0]), clamp(at.y + step[1]));
            }}
          >
            {words}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Shrinks a chosen picture in the browser so it is quick to save and print.
 * Returns its data address, or null when the file is not a picture or stays too large.
 */
export async function shrinkImage(file: File): Promise<string | null> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) return null;
  const attempts: [width: number, quality: number][] = [
    [1200, 0.86],
    [900, 0.76],
    [700, 0.62],
  ];
  for (const [maxWidth, quality] of attempts) {
    const scale = Math.min(1, maxWidth / picture.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const pen = canvas.getContext("2d");
    if (!pen) return null;
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const address = canvas.toDataURL("image/jpeg", quality);
    if (address.length <= MAX_DESIGN_IMAGE_CHARS) return address;
  }
  return null;
}
