import { useEffect, useRef, useState } from "react";
import { ShieldCheck, LoaderCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

const EVENT = "karty-confirm-action";
type Request = { title: string; description: string; run: () => unknown | Promise<unknown> };

/** Called only from an event handler; no action runs until the user confirms. */
export function confirmAction(title: string, description: string, run: Request["run"]) {
  window.dispatchEvent(new CustomEvent<Request>(EVENT, { detail: { title, description, run } }));
}

export function ActionConfirmation() {
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  useEffect(() => {
    const ask = (event: Event) => {
      if (running.current) return;
      setError("");
      setRequest((event as CustomEvent<Request>).detail);
    };
    window.addEventListener(EVENT, ask);
    return () => window.removeEventListener(EVENT, ask);
  }, []);
  const close = () => { if (!running.current) setRequest(null); };
  return (
    <Dialog open={request !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent dir="rtl" className="confirmation-dialog" closeDisabled={busy} onEscapeKeyDown={(e) => busy && e.preventDefault()}>
        <div className="confirmation-heading"><span className="confirmation-icon"><ShieldCheck size={30} /></span><span className="confirmation-eyebrow">تأكيد الإجراء</span></div>
        <DialogTitle>{request?.title}</DialogTitle>
        <DialogDescription>{request?.description}</DialogDescription>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="button-row form-actions">
          <button className="primary-button" disabled={busy} onClick={async () => {
            if (!request || running.current) return;
            running.current = true;
            setBusy(true);
            try {
              await request.run();
              setRequest(null);
            } catch {
              setError("تعذّر تنفيذ الإجراء. حاول مرة أخرى.");
            } finally {
              running.current = false;
              setBusy(false);
            }
          }}>
            {busy && <LoaderCircle className="action-spinner" size={17} />}
            {busy ? "جارٍ التنفيذ…" : "تأكيد"}
          </button>
          <button className="secondary-button" disabled={busy} onClick={close}>إلغاء</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
