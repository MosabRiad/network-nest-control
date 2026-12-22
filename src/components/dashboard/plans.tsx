import { useState } from "react";
import { Layers, Pencil, Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import type { Plan } from "./rules";
import { DashboardShell, DemoNote, PageHeading } from "./shell";
import { useDemo } from "./store";

const shown = (limit: number) => (limit > 0 ? limit.toLocaleString("en-US") : "بلا حد");

export function PlansPage() {
  const { plans, managers, savePlan } = useDemo();
  const [draft, setDraft] = useState<Plan | null>(null);
  const [isNew, setIsNew] = useState(false);
  return (
    <DashboardShell title="الخطط وحدود المشتركين">
      <PageHeading
        title="الخطط وحدود المشتركين"
        description="حدّد لكل خطة أقصى عدد للمشتركين النشطين وعدد السيرفرات."
      >
        <button
          className="primary-button"
          onClick={() => {
            setIsNew(true);
            setDraft({
              id: `plan-${plans.length + 1}-${plans.reduce((sum, p) => sum + p.name.length, 0)}`,
              name: "",
              maxActiveSubscribers: 500,
              maxServers: 3,
              blockNewAtLimit: true,
            });
          }}
        >
          <Plus size={17} />
          إضافة خطة
        </button>
      </PageHeading>
      <DemoNote>
        عند وصول شبكة لحد خطتها: مشتركوها الحاليون يكملون، ولا يُقبل مشترك جديد لهذه الشبكة فقط.
        الأسعار مؤجلة مع الفواتير.
      </DemoNote>
      <div className="pricing-grid">
        {plans.map((p) => (
          <section className="panel pricing-card" key={p.id}>
            <span className="icon-tile teal">
              <Layers size={22} />
            </span>
            <h2>{p.name}</h2>
            <p>{managers.filter((m) => m.planId === p.id).length} مدير على هذه الخطة</p>
            <ul className="plan-limits">
              <li>
                حد المشتركين النشطين <b>{shown(p.maxActiveSubscribers)}</b>
              </li>
              <li>
                عدد السيرفرات <b>{shown(p.maxServers)}</b>
              </li>
              <li>
                عند بلوغ الحد <b>{p.blockNewAtLimit ? "منع مشتركين جدد" : "لا إجراء"}</b>
              </li>
            </ul>
            <button
              className="secondary-button"
              aria-label={`تعديل خطة ${p.name}`}
              onClick={() => {
                setIsNew(false);
                setDraft(p);
              }}
            >
              <Pencil size={15} />
              تعديل الحدود
            </button>
          </section>
        ))}
      </div>
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>{isNew ? "إضافة خطة" : `تعديل خطة ${draft?.name ?? ""}`}</DialogTitle>
          <DialogDescription>اكتب 0 ليكون الحد مفتوحاً بلا عدد.</DialogDescription>
          {draft && (
            <form
              className="edit-form"
              onSubmit={(e) => {
                e.preventDefault();
                savePlan({ ...draft, name: draft.name.trim() });
                setDraft(null);
              }}
            >
              <label>
                اسم الخطة
                <input
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="form-grid">
                <label>
                  حد المشتركين النشطين
                  <input
                    required
                    type="number"
                    min={0}
                    step={1}
                    dir="ltr"
                    value={draft.maxActiveSubscribers}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        maxActiveSubscribers: Math.max(0, Math.floor(Number(e.target.value))),
                      })
                    }
                  />
                </label>
                <label>
                  عدد السيرفرات
                  <input
                    required
                    type="number"
                    min={0}
                    step={1}
                    dir="ltr"
                    value={draft.maxServers}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        maxServers: Math.max(0, Math.floor(Number(e.target.value))),
                      })
                    }
                  />
                </label>
              </div>
              <div className="switch-row">
                <span id="block-new-label">
                  منع مشتركين جدد عند بلوغ الحد
                  <small>المشتركون الحاليون يكملون، وباقي الشبكات لا تتأثر.</small>
                </span>
                <Switch
                  dir="ltr"
                  aria-labelledby="block-new-label"
                  checked={draft.blockNewAtLimit}
                  onCheckedChange={(blockNewAtLimit) => setDraft({ ...draft, blockNewAtLimit })}
                />
              </div>
              <button className="primary-button" type="submit">
                حفظ الخطة
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </DashboardShell>
  );
}
