import { redirect } from "next/navigation";
import { hasPageSession } from "@/lib/auth";

export default async function HomePage() {
  redirect((await hasPageSession()) ? "/inventory" : "/login");
}
