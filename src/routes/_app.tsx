import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { Shell } from "@/components/shell";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/_app")({ component: AppLayout });

function AppLayout() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <p className="text-sm font-semibold text-primary">Smart SMS Reader</p>
        <h1 className="mt-2 text-3xl font-semibold">Checking the operator session</h1>
        <div className="mt-6 grid gap-3">
          <div className="skel h-8 w-48" />
          <div className="skel h-24" />
        </div>
      </main>
    );
  }
  if (!user) return <Navigate to="/login" />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}
