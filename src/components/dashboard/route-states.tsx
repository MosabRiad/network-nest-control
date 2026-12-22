import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

export function RouteError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="usage-page" dir="rtl">
      <section className="panel usage-card">
        <h1 style={{ fontSize: 21 }}>تعذّر فتح الصفحة</h1>
        <p style={{ margin: "10px 0 18px" }}>حدث خطأ أثناء التحميل. حاول مرة أخرى.</p>
        <button
          className="primary-button"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          إعادة المحاولة
        </button>
      </section>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="usage-page" dir="rtl">
      <section className="panel usage-card">
        <h1 style={{ fontSize: 21 }}>الصفحة غير موجودة</h1>
        <Link to="/login" className="text-link" style={{ marginTop: 16 }}>
          العودة إلى تسجيل الدخول
        </Link>
      </section>
    </div>
  );
}
