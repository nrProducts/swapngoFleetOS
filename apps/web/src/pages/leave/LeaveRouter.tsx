import { useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { hasModule } from "@/lib/permissions";
import AdminLeavePage from "@/pages/leave/AdminLeavePage";
import MyLeavePage from "@/pages/leave/MyLeavePage";

/** Mounted at both /leave (admin) and /my-leave (staff) — see AttendanceRouter.tsx for the reasoning. */
export default function LeaveRouter() {
  const user = useAuthStore((s) => s.user);
  const { pathname } = useLocation();
  // /my-leave is always the personal page. /leave is the whole-team view for an
  // admin, or for a staff account granted the leave module.
  const teamView = pathname.startsWith("/leave") && hasModule(user, "leave");
  return teamView ? <AdminLeavePage /> : <MyLeavePage />;
}
