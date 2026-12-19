import { Link, useRouterState } from "@tanstack/react-router";
import { BookOpen, Inbox, LayoutDashboard, Moon, Scale, ShieldCheck, Smartphone, Sun, ScrollText, Radio, Braces } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { UserButton } from "@/lib/auth/gates";

const links = [
  { to: "/", label: "Home", icon: LayoutDashboard, exact: true },
  { to: "/inbox", label: "Inbox", icon: Inbox, exact: false },
  { to: "/payments", label: "Match", icon: Scale, exact: false },
  { to: "/review", label: "Review", icon: ShieldCheck, exact: false },
  { to: "/templates", label: "Rules", icon: Braces, exact: false },
  { to: "/firebase", label: "Firebase", icon: Radio, exact: false },
  { to: "/devices", label: "Devices", icon: Smartphone, exact: false },
  { to: "/logs", label: "Logs", icon: ScrollText, exact: false },
  { to: "/docs", label: "Setup", icon: BookOpen, exact: false },
] as const;

function NavLink({
  to,
  label,
  icon: Icon,
  exact,
  onClick,
}: {
  to: (typeof links)[number]["to"];
  label: string;
  icon: (typeof links)[number]["icon"];
  exact: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      to={to}
      activeOptions={{ exact }}
      onClick={onClick}
      activeProps={{ className: "nav-link is-active" }}
      inactiveProps={{ className: "nav-link" }}
    >
      <Icon size={18} />
      {label}
    </Link>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [dark, setDark] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    setMore(false);
  }, [path]);

  function toggleTheme() {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("sms-theme", next ? "dark" : "light");
    setDark(next);
  }

  return (
    <div className="shell">
      <aside className="side min-h-screen flex-col border-r border-line bg-surface px-3 py-5">
        <Brand />
        <nav className="mt-6 grid gap-1">
          {links.map((item) => (
            <NavLink key={item.to} {...item} />
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3">
          <div className="md:hidden">
            <Brand compact />
          </div>
          <p className="hidden text-sm text-muted md:block">Evidence console. SMS never credits a wallet by itself.</p>
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-ghost min-h-10 px-3" onClick={toggleTheme} aria-label="Toggle color theme">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <UserButton />
          </div>
        </header>
        <main className="main-pad mx-auto w-full max-w-6xl px-4 py-5">{children}</main>
      </div>
      <nav className="bottom-nav" aria-label="Primary">
        {links.slice(0, 4).map((item) => (
          <NavLink key={item.to} {...item} />
        ))}
        <button type="button" className={more ? "is-active" : ""} onClick={() => setMore((v) => !v)}>
          <BookOpen size={18} />
          More
        </button>
      </nav>
      {more ? (
        <div className="fixed inset-x-0 bottom-20 z-30 px-3 md:hidden">
          <div className="card grid gap-1 p-2">
            {links.slice(4).map((item) => (
              <NavLink key={item.to} {...item} onClick={() => setMore(false)} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 px-2">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary text-primary-ink">
        <span className="block h-2 w-4 rounded-sm bg-accent" />
      </span>
      {compact ? null : (
        <div>
          <p className="text-sm font-semibold leading-tight">Smart SMS</p>
          <p className="text-xs text-muted">Reader</p>
        </div>
      )}
    </div>
  );
}
