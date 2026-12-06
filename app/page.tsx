import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/guard";
import { homePath } from "@/lib/auth/permissions";

export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  redirect(homePath(user.role));
}
