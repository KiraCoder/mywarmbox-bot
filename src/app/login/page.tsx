"use client";

import { useActionState } from "react";
import { login } from "./actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, {});
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6">
      <img src="/icons/icon-192.png" alt="" className="mb-6 h-16 w-16 rounded-2xl" />
      <h1 className="h1 mb-1">MyWarmBox CRM</h1>
      <p className="muted mb-6">Войдите, чтобы управлять заказами и ботом.</p>
      <form action={action} className="space-y-3">
        <input name="password" type="password" autoComplete="current-password" placeholder="Пароль" className="field" required />
        {state?.error && <p className="text-sm text-bad">{state.error}</p>}
        <button className="btn-primary w-full" disabled={pending}>{pending ? "Входим…" : "Войти"}</button>
      </form>
    </main>
  );
}
