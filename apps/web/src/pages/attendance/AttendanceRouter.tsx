import { useLocation } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import { hasModule } from "@/lib/permissions";
import AdminAttendancePage from "@/pages/attendance/AdminAttendancePage";
import MyAttendancePage from "@/pages/attendance/MyAttendancePage";

/**
 * Mounted at both /attendance (admin) and /my-attendance (staff) — see
 * roleConfig.ts, where the two paths are separate NAV_ITEMS entries gated by
 * roles:["admin"]/roles:["staff"] respectively. Branching here too (rather
 * than trusting the route alone) means the wrong page can never end up wired
 * under the wrong path, mirroring DashboardRouter.tsx's exact pattern.
 */
export default function AttendanceRouter() {
  const user = useAuthStore((s) => s.user);
  const { pathname } = useLocation();
  // /my-attendance is always the personal page. /attendance is the whole-team
  // view for an admin, or for a staff account granted the attendance module.
  const teamView = pathname.startsWith("/attendance") && hasModule(user, "attendance");
  return teamView ? <AdminAttendancePage /> : <MyAttendancePage />;
}
