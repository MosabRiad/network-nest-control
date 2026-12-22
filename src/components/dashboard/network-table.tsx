import { useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Network as NetworkIcon,
  Plus,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { networks, type Network } from "./data";
import { SearchField, Status } from "./shell";
export function NetworkTable({ full = false }: { full?: boolean }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [rows, setRows] = useState(networks);
  const [detail, setDetail] = useState<Network | null>(null);
  const [add, setAdd] = useState(false);
  const filtered = rows.filter(
    (n) => (n.name + " " + n.owner).includes(q) && (filter === "all" || n.status === filter),
  );
  return (
    <section className="panel network-panel">
      <div className="panel-header">
        <div>
          <h2>
            {full ? "إدارة الشبكات" : "الشبكات الأخيرة"}
            <span className="count-badge">{full ? rows.length : 24} شبكة</span>
          </h2>
          <p>{full ? "جميع شبكاتك وعملائك في مكان واحد" : "تابع حالة الشبكات المشتركة في منصتك"}</p>
        </div>
        {full ? (
          <button className="primary-button" onClick={() => setAdd(true)}>
            <Plus size={17} />
            إضافة شبكة
          </button>
        ) : (
          <Link to="/networks" className="text-link">
            عرض كل الشبكات
            <ArrowLeft size={15} />
          </Link>
        )}
      </div>
      <div className="table-toolbar">
        <SearchField value={q} onChange={setQ} />
        <Select value={filter} onValueChange={setFilter} dir="rtl">
          <SelectTrigger className="filter-select" aria-label="تصفية حالة الشبكة">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">جميع الحالات</SelectItem>
            <SelectItem value="نشطة">نشطة</SelectItem>
            <SelectItem value="تنتهي قريباً">تنتهي قريباً</SelectItem>
            <SelectItem value="موقوفة">موقوفة</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>اسم الشبكة</th>
              <th>صاحب الشبكة</th>
              <th>المشتركون</th>
              <th>الباقة</th>
              <th>الحالة</th>
              <th>تاريخ التجديد</th>
              <th aria-label="الإجراءات" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((n) => (
              <tr key={n.id}>
                <td>
                  <div className="network-cell">
                    <span className={`network-avatar ${n.color}`}>
                      <NetworkIcon size={17} />
                    </span>
                    <div>
                      <strong>{n.name}</strong>
                      <small dir="ltr">NET-{String(n.id).padStart(4, "0")}</small>
                    </div>
                  </div>
                </td>
                <td>
                  <div className="owner-cell">
                    <strong>{n.owner}</strong>
                    <small>{n.email}</small>
                  </div>
                </td>
                <td>
                  <span className="subscriber-count">{n.subscribers.toLocaleString("en-US")}</span>
                </td>
                <td>
                  <span className={`plan-badge ${n.plan === "أعمال" ? "violet" : ""}`}>
                    {n.plan}
                  </span>
                </td>
                <td>
                  <Status value={n.status} />
                </td>
                <td className="date-cell">{n.date}</td>
                <td>
                  <button
                    className="icon-button"
                    aria-label={`تفاصيل ${n.name}`}
                    onClick={() => setDetail(n)}
                  >
                    <Ellipsis size={20} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && <div className="empty-state">لا توجد شبكات تطابق بحثك.</div>}
      </div>
      <div className="table-footer">
        <span>
          عرض {filtered.length} من {full ? rows.length : 24} شبكة{!full && " · عينة تجريبية"}
        </span>
        <div className="pagination">
          <button aria-label="الصفحة السابقة" disabled>
            <ChevronRight size={16} />
          </button>
          <span className="current-page">1</span>
          <button aria-label="الصفحة التالية" disabled>
            <ChevronLeft size={16} />
          </button>
        </div>
      </div>
      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent dir="rtl">
          <DialogTitle>{detail?.name}</DialogTitle>
          <DialogDescription>تفاصيل شبكة تجريبية، غير متصلة بخادم حقيقي.</DialogDescription>
          {detail && (
            <>
              <dl className="detail-grid">
                <dt>صاحب الشبكة</dt>
                <dd>{detail.owner}</dd>
                <dt>عدد المشتركين</dt>
                <dd>{detail.subscribers}</dd>
                <dt>الباقة</dt>
                <dd>{detail.plan}</dd>
                <dt>الحالة</dt>
                <dd>
                  <Status value={detail.status} />
                </dd>
                <dt>التجديد القادم</dt>
                <dd>{detail.date}</dd>
              </dl>
              <Link to="/customers" className="primary-button" onClick={() => setDetail(null)}>
                معاينة لوحة صاحب الشبكة
                <ArrowLeft size={16} />
              </Link>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={add} onOpenChange={setAdd}>
        <DialogContent dir="rtl">
          <DialogTitle>إضافة شبكة تجريبية</DialogTitle>
          <DialogDescription>
            تُضاف إلى المعاينة الحالية فقط، ولا تُحفظ بعد تحديث الصفحة.
          </DialogDescription>
          <form
            className="edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              const name = String(form.get("name") ?? "").trim();
              const owner = String(form.get("owner") ?? "").trim();
              if (!name || !owner) return;
              setRows((prev) => [
                ...prev,
                {
                  id: prev.length + 1,
                  name,
                  owner,
                  initials: "",
                  email: String(form.get("email") ?? ""),
                  subscribers: 0,
                  plan: "أساسية",
                  status: "نشطة",
                  date: "غير محدد",
                  color: "teal",
                },
              ]);
              setAdd(false);
            }}
          >
            <label>
              اسم الشبكة
              <input name="name" required maxLength={80} />
            </label>
            <label>
              صاحب الشبكة
              <input name="owner" required maxLength={80} />
            </label>
            <label>
              البريد الإلكتروني
              <input name="email" type="email" required dir="ltr" />
            </label>
            <button type="submit" className="primary-button">
              إضافة للمعاينة
              <Plus size={17} />
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
