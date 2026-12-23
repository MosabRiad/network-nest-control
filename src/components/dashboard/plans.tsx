import { useState } from "react";
import { Layers, Pencil, Plus, Server, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { PERMISSION_LABEL, PLAN_PERMISSIONS, type Plan } from "./rules";
import { DashboardShell, PageHeading } from "./shell";
import { useDemo } from "./store";
import { NumberInput } from "./ui";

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
              permissions: {},
            });
          }}
        >
          <Plus size={17} />
          إضافة خطة
        </button>
      </PageHeading>
      <div className="pricing-grid">
        {plans.map((p) => (
          <section className="plan-box" key={p.id}>
            <header className="plan-box-head">
              <span className="plan-box-icon">
                <Layers size={22} />
              </span>
              <div>
                <h2>{p.name}</h2>
                <p>
                  <b dir="ltr">{managers.filter((m) => m.planId === p.id).length}</b> مدير على هذه
                  الخطة
                </p>
              </div>
            </header>
            <div className="plan-box-figures">
              <div>
                <Users size={18} />
                <strong dir="ltr">{shown(p.maxActiveSubscribers)}</strong>
                <span>مشترك نشط كحد أقصى</span>
              </div>
              <div>
                <Server size={18} />
                <strong dir="ltr">{shown(p.maxServers)}</strong>
                <span>سيرفر</span>
              </div>
            </div>
            <ul className="plan-limits">
              <li>
                عند بلوغ الحد <b>{p.blockNewAtLimit ? "منع مشتركين جدد" : "لا إجراء"}</b>
              </li>
              <li>
                صلاحيات مدير الشبكة{" "}
                <b data-testid={`plan-permissions-${p.id}`}>
                  {PLAN_PERMISSIONS.filter((key) => p.permissions?.[key] !== false).length} من{" "}
                  {PLAN_PERMISSIONS.length}
                </b>
              </li>
            </ul>
            <div className="permission-chips">
              {PLAN_PERMISSIONS.map((key) => (
                <span key={key} className={p.permissions?.[key] === false ? "off" : ""}>
                  {PERMISSION_LABEL[key].name}
                </span>
              ))}
            </div>
            <button
              className="secondary-button"
              aria-label={`تعديل خطة ${p.name}`}
              onClick={() => {
                setIsNew(false);
                setDraft(p);
              }}
            >
              <Pencil size={15} />
              تعديل الحدود والصلاحيات
            </button>
          </section>
        ))}
      </div>
      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent dir="rtl" className="wide-dialog">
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
                  <NumberInput
                    required
                    min={0}
                    step={1}
                    dir="ltr"
                    value={draft.maxActiveSubscribers}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        maxActiveSubscribers: v,
                      })
                    }
                  />
                </label>
                <label>
                  عدد السيرفرات
                  <NumberInput
                    required
                    min={0}
                    step={1}
                    dir="ltr"
                    value={draft.maxServers}
                    onChange={(v) =>
                      setDraft({
                        ...draft,
                        maxServers: v,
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
              <fieldset className="form-section">
                <legend>ما يستطيعه مدير الشبكة في لوحته</legend>
                {PLAN_PERMISSIONS.map((key) => (
                  <div className="switch-row" key={key}>
                    <span id={`permission-${key}`}>
                      {PERMISSION_LABEL[key].name}
                      <small>{PERMISSION_LABEL[key].detail}</small>
                    </span>
                    <Switch
                      dir="ltr"
                      aria-labelledby={`permission-${key}`}
                      checked={draft.permissions?.[key] !== false}
                      onCheckedChange={(allowed) =>
                        setDraft({ ...draft, permissions: { ...draft.permissions, [key]: allowed } })
                      }
                    />
                  </div>
                ))}
              </fieldset>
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
