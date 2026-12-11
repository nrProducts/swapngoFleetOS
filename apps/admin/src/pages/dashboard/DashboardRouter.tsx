import AdminDashboardPage from "@/pages/dashboard/AdminDashboardPage";

/**
 * One dashboard for every signed-in account. AdminDashboardPage shows each
 * section only when the account holds the matching permission — admin holds
 * them all, a staff account sees what it has been granted in Settings → Staff
 * Access. (This used to hand staff a separate, much smaller dashboard, so
 * granting a staff member every permission still left most of the dashboard
 * empty.)
 */
export default function DashboardRouter() {
  return <AdminDashboardPage />;
}
