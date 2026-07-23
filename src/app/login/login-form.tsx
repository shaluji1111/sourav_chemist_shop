"use client";

import { useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to unlock.");
      router.replace("/inventory");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to unlock.");
      setPin("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="login-form">
      <label htmlFor="shop-pin">Shop PIN</label>
      <input
        id="shop-pin"
        name="pin"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="current-password"
        autoFocus
        minLength={4}
        maxLength={12}
        value={pin}
        onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))}
        placeholder="••••"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "pin-error" : undefined}
      />
      {error ? (
        <p className="form-error" id="pin-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="button button-primary button-wide" disabled={loading || pin.length < 4}>
        {loading ? <LoaderCircle className="spin" size={18} /> : <ArrowRight size={18} />}
        {loading ? "Unlocking…" : "Unlock inventory"}
      </button>
    </form>
  );
}
