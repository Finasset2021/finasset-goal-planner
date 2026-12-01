"use client";
import { useActionState } from "react";
import { addAdvisor, changePassword } from "../../actions";

export function AddAdvisorForm() {
  const [state, action, pending] = useActionState(addAdvisor, {});
  return (
    <section className="box">
      <h2>Add a team member</h2>
      <form action={action} className="aform" style={{ display: "grid", gap: 4 }}>
        <div className="fld"><label htmlFor="n">Name</label><input id="n" name="name" required /></div>
        <div className="fld"><label htmlFor="e">Email</label><input id="e" name="email" type="email" required /></div>
        <div className="fld"><label htmlFor="p">Temporary password</label><input id="p" name="password" type="text" minLength={10} required autoComplete="new-password" /></div>
        <div className="fld"><label htmlFor="r">Role</label><select id="r" name="role" defaultValue="ADVISOR"><option value="ADVISOR">Advisor: clients and meeting plans</option><option value="ADMIN">Admin: also settings and team</option></select></div>
        {state?.error && <p className="msg-err" role="alert">{state.error}</p>}
        {state?.ok && <p className="msg-ok" role="status">{state.ok}. Share the password privately and ask them to change it.</p>}
        <button className="btn" type="submit" disabled={pending}>Create account</button>
      </form>
    </section>
  );
}

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <section className="box">
      <h2>Change my password</h2>
      <form action={action} className="aform" style={{ display: "grid", gap: 4 }}>
        <div className="fld"><label htmlFor="c">Current password</label><input id="c" name="current" type="password" required autoComplete="current-password" /></div>
        <div className="fld"><label htmlFor="nx">New password</label><input id="nx" name="next" type="password" minLength={10} required autoComplete="new-password" /></div>
        {state?.error && <p className="msg-err" role="alert">{state.error}</p>}
        {state?.ok && <p className="msg-ok" role="status">{state.ok}</p>}
        <button className="btn" type="submit" disabled={pending}>Change password</button>
      </form>
    </section>
  );
}
