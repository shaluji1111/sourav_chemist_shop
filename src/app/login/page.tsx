import { redirect } from "next/navigation";
import { LockKeyhole, Pill } from "lucide-react";
import { hasPageSession } from "@/lib/auth";
import LoginForm from "./login-form";

export const metadata = { title: "Unlock shop" };

export default async function LoginPage() {
  if (await hasPageSession()) redirect("/inventory");

  return (
    <main className="login-page">
      <section className="login-shell">
        <div className="login-brand" aria-hidden="true">
          <Pill size={28} strokeWidth={2.5} />
        </div>
        <p className="eyebrow">Private shop inventory</p>
        <h1>Welcome to MediStock</h1>
        <p className="login-copy">
          Unlock your medicine inventory and supplier bill prices.
        </p>
        <div className="login-security">
          <LockKeyhole size={15} />
          <span>Protected with your shared shop PIN</span>
        </div>
        <LoginForm />
        <p className="login-footnote">
          The database token stays on the server and is never sent to this device.
        </p>
      </section>
    </main>
  );
}
