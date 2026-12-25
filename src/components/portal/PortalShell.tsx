"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  FileText,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  User,
  X,
} from "lucide-react";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { EmailVerificationBanner } from "@/components/auth/EmailVerificationBanner";
import { signOutAction } from "@/app/actions/auth";

const PORTAL_NAV_ITEMS = [
  { label: "Mis expedientes", href: "/portal", icon: Briefcase },
  { label: "Documentos", href: "/portal/documentos", icon: FileText },
  { label: "Hablar con mi abogado", href: "/portal/mensajes", icon: MessageSquare },
  { label: "Mi perfil", href: "/portal/perfil", icon: User },
];

interface PortalShellProps {
  clientName: string;
  firmName: string;
  userEmail: string;
  avatarUrl?: string;
  emailVerified?: boolean;
  children: ReactNode;
}

function getPortalSectionTitle(pathname: string): string {
  if (pathname === "/portal") return "Portal del cliente";
  if (pathname.startsWith("/portal/expedientes")) return "Detalle del asunto";
  if (pathname.startsWith("/portal/documentos")) return "Documentos compartidos";
  if (pathname.startsWith("/portal/mensajes")) return "Hablar con mi abogado";
  if (pathname.startsWith("/portal/perfil")) return "Mi perfil";
  return "Portal del cliente";
}

export function PortalShell({
  clientName,
  firmName,
  userEmail,
  avatarUrl = "",
  emailVerified = true,
  children,
}: PortalShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();

  useEffect(() => {
    if (!logoutModalOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !signingOut) {
        setLogoutModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [logoutModalOpen, signingOut]);

  function handleConfirmSignOut() {
    startSignOut(async () => {
      await signOutAction();
    });
  }

  const initials = (clientName || userEmail || "C")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const renderAvatar = () => (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={clientName}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );

  const renderNav = (onNavigate?: () => void) => (
    <nav
      aria-label="Navegación del portal"
      className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
    >
      <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
        Tu área de cliente
      </p>
      {PORTAL_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/portal"
            ? pathname === "/portal" || pathname.startsWith("/portal/expedientes")
            : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-[var(--dd-radius-md)] px-3 py-2.5 text-sm font-medium transition-colors min-h-[42px] ${
              active
                ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                : "border border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
            }`}
          >
            <Icon
              className={`h-4 w-4 shrink-0 ${
                active
                  ? "text-[var(--dd-primary)]"
                  : "text-[var(--dd-text-muted)] group-hover:text-[var(--dd-text-primary)]"
              }`}
              aria-hidden="true"
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-[var(--dd-sidebar-width)] lg:shrink-0 lg:flex-col border-r border-[var(--dd-border)] bg-[var(--dd-surface)] sticky top-0 h-dvh">
        <div className="flex h-[var(--dd-topbar-height)] items-center justify-between gap-2 border-b border-[var(--dd-border-subtle)] px-4">
          <Link href="/portal" aria-label="Inicio del portal de cliente">
            <LexoraLogo />
          </Link>
          <span className="rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--dd-primary-text-on-soft)]">
            Cliente
          </span>
        </div>

        <div className="border-b border-[var(--dd-border-subtle)] px-4 py-3">
          <p className="text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            Despacho asignado
          </p>
          <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
            {firmName}
          </p>
        </div>

        {renderNav()}

        <div className="border-t border-[var(--dd-border-subtle)] p-3">
          <Link
            href="/portal/perfil"
            className="group flex items-center gap-3 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)] p-2.5 transition-colors hover:bg-[var(--dd-surface-hover)]"
          >
            {renderAvatar()}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                {clientName}
              </p>
              <p className="truncate text-xs text-[var(--dd-text-muted)]">
                Portal de cliente
              </p>
            </div>
            <Settings
              className="h-4 w-4 shrink-0 text-[var(--dd-text-muted)] group-hover:text-[var(--dd-text-primary)]"
              aria-hidden="true"
            />
          </Link>
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setLogoutModalOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2 text-xs font-medium text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[38px]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Drawer móvil */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[var(--dd-z-sidebar)] lg:hidden">
          <div
            className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 flex w-[276px] max-w-[85vw] flex-col border-r border-[var(--dd-border)] bg-[var(--dd-surface)] shadow-[var(--dd-shadow-modal)]">
            <div className="flex h-[var(--dd-topbar-height)] items-center justify-between border-b border-[var(--dd-border-subtle)] px-4">
              <LexoraLogo />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="flex h-10 w-10 items-center justify-center rounded-[var(--dd-radius-md)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNav(() => setMobileMenuOpen(false))}
            <div className="border-t border-[var(--dd-border-subtle)] p-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setLogoutModalOpen(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-3 py-2.5 text-sm font-medium text-[var(--dd-text-primary)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Columna principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[var(--dd-z-topbar)] flex h-[var(--dd-topbar-height)] items-center justify-between gap-3 border-b border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú"
              className="flex h-10 w-10 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                {getPortalSectionTitle(pathname)}
              </p>
              <p className="hidden truncate text-xs text-[var(--dd-text-muted)] sm:block">
                {firmName}
              </p>
            </div>
          </div>

          <ThemeToggle />
        </header>

        {!emailVerified && userEmail && (
          <EmailVerificationBanner email={userEmail} />
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[var(--dd-content-max-width)]">
            {children}
          </div>
        </main>
      </div>

      {/* Confirmación de cierre de sesión */}
      {logoutModalOpen && (
        <div
          className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="portal-logout-title"
        >
          <div
            className="fixed inset-0 bg-[var(--dd-surface-overlay)]"
            onClick={() => {
              if (!signingOut) setLogoutModalOpen(false);
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-[420px] rounded-[var(--dd-radius-xl)] border border-[var(--dd-border)] bg-[var(--dd-surface)] p-6 shadow-[var(--dd-shadow-modal)] space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] text-[var(--dd-danger)]">
                <LogOut className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2
                  id="portal-logout-title"
                  className="text-base font-semibold text-[var(--dd-text-primary)]"
                >
                  ¿Seguro que quieres cerrar sesión?
                </h2>
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  Tendrás que volver a introducir tus credenciales para entrar a
                  tu portal.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => setLogoutModalOpen(false)}
                className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2 text-sm font-medium text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={signingOut}
                onClick={handleConfirmSignOut}
                className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-2 text-sm font-semibold text-[var(--dd-danger)] hover:bg-[var(--dd-danger)] hover:text-white min-h-[40px]"
              >
                {signingOut ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Cerrando sesión...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="h-4 w-4" />
                    <span>Sí, cerrar sesión</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
