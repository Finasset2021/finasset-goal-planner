"use client";
import { useState, useTransition } from "react";
import type { PlannerInputs } from "@/lib/engine/config";
import { CONSENT_TEXT } from "@/lib/consent";
import { saveMeetingProfile } from "@/app/advisor/actions";

type Errors = Record<string, string>;

function ContactFields({ errors, values, onChange }: { errors: Errors; values: Record<string, string>; onChange: (k: string, v: string) => void }) {
  const f = (k: string, label: string, type: string, auto: string, required = false) => (
    <div className="fld">
      <label htmlFor={`lead_${k}`}>{label}{required ? "" : " (optional)"}</label>
      <input id={`lead_${k}`} type={type} autoComplete={auto} value={values[k] ?? ""} onChange={(e) => onChange(k, e.target.value)} aria-invalid={!!errors[k]} />
      {errors[k] && <span className="err">{errors[k]}</span>}
    </div>
  );
  return (
    <div className="row">
      {f("name", "Your name", "text", "name", true)}
      {f("phone", "Mobile number", "tel", "tel", true)}
      {f("email", "Email", "email", "email")}
      {f("city", "City", "text", "address-level2")}
    </div>
  );
}

/** Public form: the client chooses to share the plan with Finasset. */
export function LeadForm({ inputs, investorType }: { inputs: PlannerInputs; investorType: string }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [msg, setMsg] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({}); setMsg("");
    if (!consent) { setErrors({ consent: "Please tick the box so we can contact you" }); return; }
    setState("sending");
    try {
      const res = await fetch("/api/leads", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contact: { name: v.name ?? "", phone: v.phone ?? "", email: v.email ?? "", city: v.city ?? "" }, consent: true, inputs, website: v.website ?? "" }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) { setState("sent"); return; }
      setErrors(j.fields ?? {}); setMsg(j.error ?? "Something went wrong. Please try again."); setState("idle");
    } catch {
      setMsg("No connection. Please check your internet and try again."); setState("idle");
    }
  }

  if (state === "sent")
    return (
      <div className="lead"><p className="ok">Thank you{v.name ? `, ${v.name.split(" ")[0]}` : ""}. Your {investorType} plan is with Finasset, and someone from our team will get in touch soon. You can also call 0674-2542670.</p></div>
    );

  return (
    <form className="lead" onSubmit={submit} noValidate>
      <h3>Get this plan reviewed by Finasset</h3>
      <p className="split">Share your details and a Finasset team member will go through the plan with you and suggest specific schemes.</p>
      <ContactFields errors={errors} values={v} onChange={(k, x) => setV((s) => ({ ...s, [k]: x }))} />
      <div className="hp" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={v.website ?? ""} onChange={(e) => setV((s) => ({ ...s, website: e.target.value }))} /></label></div>
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>{CONSENT_TEXT}</span></label>
      {errors.consent && <span className="err" style={{ marginTop: -8, marginBottom: 8 }}>{errors.consent}</span>}
      {msg && <p className="err" role="alert">{msg}</p>}
      <button className="btn" type="submit" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send my plan to Finasset"}</button>
    </form>
  );
}

/** Advisor form: save a profile built during a meeting. */
export function MeetingSaveForm({ inputs, disabled }: { inputs: PlannerInputs; disabled?: boolean }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [msg, setMsg] = useState("");
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({}); setMsg("");
    if (!consent) { setErrors({ consent: "Confirm the client agreed before saving" }); return; }
    start(async () => {
      const res = await saveMeetingProfile({ contact: { name: v.name ?? "", phone: v.phone ?? "", email: v.email ?? "", city: v.city ?? "" }, inputs });
      if (res.ok) window.location.href = `/advisor/leads/${res.id}`;
      else { setErrors(res.fields ?? {}); setMsg(res.error); }
    });
  }

  return (
    <form className="lead" onSubmit={submit} noValidate>
      <h3>Save as client profile</h3>
      <ContactFields errors={errors} values={v} onChange={(k, x) => setV((s) => ({ ...s, [k]: x }))} />
      <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>The client agreed that Finasset may store these answers and contact details and follow up about this plan.</span></label>
      {errors.consent && <span className="err">{errors.consent}</span>}
      {msg && <p className="err" role="alert">{msg}</p>}
      <button className="btn" type="submit" disabled={pending || disabled}>{pending ? "Saving…" : disabled ? "Choose a goal first" : "Save profile"}</button>
    </form>
  );
}
