import {
  NOT_IN_PLAN,
  DEFAULT_SHEET,
  DESIGN_FIELDS,
  defaultDesign,
  designError,
  type CardDesign,
  type FieldLayout,
  type SessionUser,
} from "@/components/dashboard/rules";
import { readUser } from "./auth.server";
import { db } from "./db.server";
import type { SaveResult } from "./platform.types";
import { managerMay } from "./subscribers.server";

type Layout = Pick<CardDesign, "background" | "labels" | "currency" | "fields" | "sheet">;
type DesignRow = {
  id: number;
  manager_id: number;
  name: string;
  width_mm: number;
  height_mm: number;
  layout: Partial<Layout> | null;
  has_image: boolean;
  stamp: string;
  created_by: string;
  created_at: string;
};

export type DesignInput = Omit<CardDesign, "id" | "createdBy" | "createdAt"> & { id: number | null };

/** Where the browser fetches a design's picture; `stamp` changes with every save. */
const imageAddress = (id: number, stamp: string) => `/api/design-image/${id}?v=${stamp}`;

function toDesign(row: DesignRow): CardDesign {
  const base = defaultDesign(row.manager_id);
  const saved = row.layout ?? {};
  // A field added to the panel later than a saved design takes its starting place.
  const fields = { ...base.fields };
  for (const field of DESIGN_FIELDS) {
    const at: Partial<FieldLayout> | undefined = saved.fields?.[field];
    if (at) fields[field] = { ...base.fields[field], ...at };
  }
  return {
    id: row.id,
    managerId: row.manager_id,
    name: row.name,
    width: row.width_mm,
    height: row.height_mm,
    background: saved.background ?? base.background,
    image: row.has_image ? imageAddress(row.id, row.stamp) : "",
    labels: saved.labels ?? base.labels,
    currency: saved.currency ?? base.currency,
    fields,
    // A design saved before sheets could be arranged keeps the layout it printed with.
    sheet: { ...DEFAULT_SHEET, ...(saved.sheet ?? {}) },
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/** Designs the account may see: one network's for a manager. Pictures are not included. */
export async function loadDesigns(scope: number | null): Promise<CardDesign[]> {
  const rows = await db()<DesignRow[]>`
    select id::int as id, manager_id::int as manager_id, name, width_mm, height_mm, layout,
           image is not null as has_image, floor(extract(epoch from updated_at))::text as stamp,
           created_by, to_char(created_at, 'YYYY-MM-DD') as created_at
    from card_designs where ${scope}::bigint is null or manager_id = ${scope} order by id desc`;
  return rows.map(toDesign);
}

const SIGNED_OUT = "انتهت جلسة الدخول. سجّل الدخول من جديد.";
const NOT_YOURS = "هذا السجل ليس من شبكتك.";
const MISSING = "هذا التصميم غير موجود.";
const MAX_IMAGE_BYTES = 450_000;

const mayUse = (user: SessionUser, managerId: number) =>
  user.role === "admin" || user.managerId === managerId;

/** Runs one design change for the administration or for the network's own manager. */
async function change(
  action: string,
  run: (user: SessionUser) => Promise<string | { managerId: number }>,
): Promise<SaveResult> {
  const user = await readUser();
  if (!user) return { ok: false, error: SIGNED_OUT };
  try {
    if (!(await managerMay(user, "designs"))) return { ok: false, error: NOT_IN_PLAN };
    const done = await run(user);
    if (typeof done === "string") return { ok: false, error: done };
    await db()`insert into audit_log (actor, action, target)
               values (${user.username}, ${action}, ${String(done.managerId)})`;
    return { ok: true };
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      return { ok: false, error: "يوجد تصميم بهذا الاسم في الشبكة." };
    }
    console.error(error);
    return { ok: false, error: "تعذّر الحفظ في قاعدة البيانات. حاول مرة أخرى." };
  }
}

/** The bytes of a picture the browser sent as a data address, or null when it is not one. */
function decodeImage(address: string): { bytes: Buffer; type: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(address);
  const type = match?.[1];
  const body = match?.[2];
  if (!type || !body) return null;
  const bytes = Buffer.from(body, "base64");
  return bytes.length > 0 && bytes.length <= MAX_IMAGE_BYTES ? { bytes, type } : null;
}

export const saveDesign = (input: DesignInput) =>
  change("design_saved", async (user) => {
    if (!mayUse(user, input.managerId)) return NOT_YOURS;
    const problem = designError(input);
    if (problem) return problem;
    const fresh = input.image.startsWith("data:") ? decodeImage(input.image) : null;
    if (input.image.startsWith("data:") && !fresh) return "تعذّرت قراءة صورة الخلفية. اختر صورة أخرى.";
    const layout: Layout = {
      background: input.background,
      labels: input.labels,
      currency: input.currency,
      fields: input.fields,
      sheet: input.sheet,
    };
    const sql = db();
    const name = input.name.trim();
    let id = input.id;
    if (id === null) {
      const made = await sql<{ id: number }[]>`
        insert into card_designs (manager_id, name, width_mm, height_mm, layout, created_by)
        values (${input.managerId}, ${name}, ${input.width}, ${input.height}, ${sql.json(layout)},
                ${user.username})
        returning id::int as id`;
      id = made[0]?.id ?? 0;
    } else {
      const done = await sql`
        update card_designs
        set name = ${name}, width_mm = ${input.width}, height_mm = ${input.height},
            layout = ${sql.json(layout)}, updated_at = now()
        where id = ${id} and manager_id = ${input.managerId} returning id`;
      if (done.length === 0) return MISSING;
    }
    if (fresh) {
      await sql`update card_designs set image = ${fresh.bytes}, image_type = ${fresh.type}
                where id = ${id}`;
    } else if (input.image === "") {
      await sql`update card_designs set image = null, image_type = null where id = ${id}`;
    }
    return { managerId: input.managerId };
  });

export const deleteDesign = (id: number) =>
  change("design_deleted", async (user) => {
    const sql = db();
    const rows = await sql<{ manager_id: number }[]>`
      select manager_id::int as manager_id from card_designs where id = ${id}`;
    const owner = rows[0]?.manager_id;
    if (owner === undefined) return MISSING;
    if (!mayUse(user, owner)) return NOT_YOURS;
    await sql`delete from card_designs where id = ${id}`;
    return { managerId: owner };
  });

/** A design's picture, only for the administration or the manager of its network. */
export async function readDesignImage(id: number): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  const user = await readUser();
  if (!user) return null;
  const rows = await db()<{ manager_id: number; image: Buffer | null; image_type: string | null }[]>`
    select manager_id::int as manager_id, image, image_type from card_designs where id = ${id}`;
  const row = rows[0];
  if (!row?.image || !row.image_type || !mayUse(user, row.manager_id)) return null;
  const copy = new Uint8Array(row.image.length);
  copy.set(row.image);
  return { bytes: copy.buffer, type: row.image_type };
}
