"use client";
import { useActionState } from "react";
import { login } from "../actions";

export default function Login() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <div className="login">
      <form action={action} className="aform">
        <img src="/finasset-logo.png" width={520} height={382} alt="Finasset" />
        <h1>Advisor sign in</h1>
        <div className="fld"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email} key={state?.email ?? "e"} /></div>
        <div className="fld"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required autoFocus={!!state?.error} /></div>
        {state?.error && <p className="msg-err" role="alert">{state.error}</p>}
        <button className="btn wide" type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      </form>
    </div>
  );
}
