import { requirePageSession } from "@/lib/auth";
import InventoryApp from "./inventory-app";

export const metadata = { title: "Inventory" };
export const dynamic = "force-dynamic";

export default async function InventoryPage() {
  await requirePageSession();
  return <InventoryApp />;
}
