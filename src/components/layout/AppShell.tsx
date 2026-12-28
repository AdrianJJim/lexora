"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Briefcase,
  Clock,
  Contact2,
  FileCode2,
  FileSearch,
  FileText,
  Home,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Scale,
  ScanLine,
  Search,
  Settings,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { LexoraLogo } from "@/components/brand/LexoraLogo";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { LanguageToggle } from "@/components/i18n/LanguageToggle";
import { GlobalSearchModal } from "@/components/search/GlobalSearchModal";
import { EmailVerificationBanner } from "@/components/auth/EmailVerificationBanner";
import { FloatingAiAssistant } from "@/components/ai/FloatingAiAssistant";
import { LexorAvatar } from "@/components/ai/LexorAvatar";
import { signOutAction } from "@/app/actions/auth";
import { formatUnreadChatsBadge } from "@/lib/messages/unread";
import { useUnreadChatsCount } from "@/lib/messages/useUnreadChatsCount";

interface NavItem {
  label: string;
  href: string;
  icon: typeof Home;
  indent?: boolean;
  badgeKey?: "messages";
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Despacho",
    items: [
      { label: "Inicio", href: "/app", icon: Home },
      { label: "Clientes", href: "/app/clientes", icon: Users },
      { label: "Contactos", href: "/app/contactos", icon: Contact2, indent: true },
      {
        label: "Conflicto de intereses",
        href: "/app/conflictos",
        icon: Scale,
        indent: true,
      },
      { label: "Expedientes", href: "/app/expedientes", icon: Briefcase },
      {
        label: "Plantillas de escritos",
        href: "/app/plantillas",
        icon: FileCode2,
        indent: true,
      },
      { label: "Documentos", href: "/app/documentos", icon: FileText },
      { label: "Revisor de escritos", href: "/app/revisor", icon: FileSearch, indent: true },
      { label: "Escáner", href: "/app/escaner", icon: ScanLine, indent: true },
    ],
  },
  {
    title: "Seguimiento",
    items: [
      { label: "Plazos y tareas", href: "/app/plazos", icon: Clock },
      {
        label: "Mensajes de clientes",
        href: "/app/mensajes",
        icon: MessageSquare,
        badgeKey: "messages",
      },
    ],
  },
  {
    title: "Inteligencia Artificial",
    items: [{ label: "Lexor", href: "/app/asistente", icon: Sparkles }],
  },
];

interface AppShellProps {
  userName: string;
  firmName: string;
  userEmail: string;
  avatarUrl?: string;
  emailVerified?: boolean;
  unreadChatsCount?: number;
  children: ReactNode;
}

function getSectionTitle(pathname: string): string {
  if (pathname === "/app") return "Inicio";
  if (pathname.startsWith("/app/clientes")) return "Clientes";
  if (pathname.startsWith("/app/contactos")) return "Contactos";
  if (pathname.startsWith("/app/conflictos")) return "Conflicto de intereses";
  if (pathname.startsWith("/app/expedientes")) return "Expedientes";
  if (pathname.startsWith("/app/plantillas")) return "Plantillas de escritos";
  if (pathname.startsWith("/app/documentos")) return "Documentos";
  if (pathname.startsWith("/app/revisor")) return "Revisor de escritos";
  if (pathname.startsWith("/app/escaner")) return "Escáner";
  if (pathname.startsWith("/app/plazos")) return "Plazos y tareas";
  if (pathname.startsWith("/app/mensajes")) return "Mensajes de clientes";
  if (pathname.startsWith("/app/asistente")) return "Lexor";
  if (pathname.startsWith("/app/perfil")) return "Mi perfil";
  return "Despacho";
}

export function AppShell({
  userName,
  firmName,
  userEmail,
  avatarUrl = "",
  emailVerified = true,
  unreadChatsCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const liveUnreadChats = useUnreadChatsCount(unreadChatsCount, pathname);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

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

  const initials = (userName || userEmail || "L")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const isProfileActive = pathname.startsWith("/app/perfil");

  const renderAvatar = () => (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[var(--dd-radius-full)] border border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)] text-xs font-semibold text-[var(--dd-primary-text-on-soft)]">
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={userName}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );

  const renderNav = (onNavigate?: () => void) => (
    <nav
      aria-label="Navegación principal"
      className="flex-1 space-y-6 overflow-y-auto px-3 py-4"
    >
      {NAV_GROUPS.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--dd-text-muted)]">
            {group.title}
          </p>
          {group.items.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/app"
                ? pathname === "/app"
                : pathname.startsWith(item.href);
            const badgeCount =
              item.badgeKey === "messages" ? liveUnreadChats : 0;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={`group flex items-center justify-between gap-2 rounded-[var(--dd-radius-md)] py-2 text-sm font-medium transition-colors ${
                  item.indent ? "ml-4 pl-3 pr-3 text-xs min-h-[36px]" : "px-3 min-h-[42px]"
                } ${
                  active
                    ? "bg-[var(--dd-primary-soft)] text-[var(--dd-primary-text-on-soft)] border border-[var(--dd-primary-border)]"
                    : "border border-transparent text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)]"
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  {item.href === "/app/asistente" ? (
                    <LexorAvatar size="xs" />
                  ) : (
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active
                          ? "text-[var(--dd-primary)]"
                          : "text-[var(--dd-text-muted)] group-hover:text-[var(--dd-text-primary)]"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    aria-label={`${badgeCount} ${
                      badgeCount === 1 ? "chat sin leer" : "chats sin leer"
                    }`}
                    className="inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[var(--dd-primary)] px-1.5 text-[11px] font-bold leading-none text-[var(--dd-text-on-primary)] tabular-nums"
                  >
                    {formatUnreadChatsBadge(badgeCount)}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-[var(--dd-bg)] text-[var(--dd-text-primary)] flex">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-[var(--dd-sidebar-width)] lg:shrink-0 lg:flex-col border-r border-[var(--dd-border)] bg-[var(--dd-surface)] sticky top-0 h-dvh">
        <div className="flex h-[var(--dd-topbar-height)] items-center border-b border-[var(--dd-border-subtle)] px-4">
          <Link href="/app" aria-label="Ir al inicio de Lexora">
            <LexoraLogo />
          </Link>
        </div>

        {renderNav()}

        <div className="border-t border-[var(--dd-border-subtle)] p-3">
          <Link
            href="/app/perfil"
            title="Editar perfil, foto y contraseña"
            className={`group flex items-center gap-3 rounded-[var(--dd-radius-md)] border p-2.5 transition-colors ${
              isProfileActive
                ? "border-[var(--dd-primary-border)] bg-[var(--dd-primary-soft)]"
                : "border-transparent bg-[var(--dd-surface-raised)] hover:border-[var(--dd-border)] hover:bg-[var(--dd-surface-hover)]"
            }`}
          >
            {renderAvatar()}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                {userName || "Abogado/a"}
              </p>
              <p className="truncate text-xs text-[var(--dd-text-muted)]">
                {firmName}
              </p>
            </div>
            <Settings
              className={`h-4 w-4 shrink-0 transition-colors ${
                isProfileActive
                  ? "text-[var(--dd-primary)]"
                  : "text-[var(--dd-text-muted)] group-hover:text-[var(--dd-text-primary)]"
              }`}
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
              <Link
                href="/app/perfil"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 rounded-[var(--dd-radius-md)] bg-[var(--dd-surface-raised)] p-2.5"
              >
                {renderAvatar()}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--dd-text-primary)]">
                    {userName}
                  </p>
                  <p className="truncate text-xs text-[var(--dd-text-muted)]">
                    Editar perfil
                  </p>
                </div>
                <Settings className="h-4 w-4 text-[var(--dd-text-muted)]" aria-hidden="true" />
              </Link>
              <div className="mt-2.5">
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
            </div>
          </aside>
        </div>
      )}

      {/* Columna principal */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[var(--dd-z-topbar)] flex h-[64px] sm:h-[var(--dd-topbar-height)] items-center justify-between gap-2.5 sm:gap-3 border-b border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] text-[var(--dd-text-secondary)] hover:bg-[var(--dd-surface-hover)] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[15px] sm:text-sm font-semibold text-[var(--dd-text-primary)]">
                {getSectionTitle(pathname)}
              </p>
              <p className="hidden truncate text-xs text-[var(--dd-text-muted)] sm:block">
                {firmName}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Abrir buscador global (Ctrl+K)"
              className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface-raised)] px-2.5 sm:px-3 py-1.5 text-xs text-[var(--dd-text-secondary)] transition-colors hover:border-[var(--dd-border-strong)] hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[38px] min-w-[38px]"
            >
              <Search className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[var(--dd-primary)] shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">
                Buscar cliente, expediente o documento...
              </span>
              <span className="hidden sm:inline md:hidden">Buscar</span>
              <kbd className="hidden md:inline ml-2 rounded border border-[var(--dd-border)] bg-[var(--dd-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--dd-text-muted)]">
                Ctrl K
              </kbd>
            </button>
            <LanguageToggle compact />
            <ThemeToggle />
          </div>
        </header>

        {!emailVerified && userEmail && (
          <EmailVerificationBanner email={userEmail} />
        )}

        <main className="flex-1 overflow-x-clip px-4 pt-6 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-10">
          <div className="mx-auto w-full min-w-0 max-w-[var(--dd-content-max-width)]">
            {children}
          </div>
        </main>
      </div>

      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <FloatingAiAssistant />

      {/* Modal de confirmación de cierre de sesión */}
      {logoutModalOpen && (
        <div
          className="fixed inset-0 z-[var(--dd-z-modal)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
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
                  id="logout-confirm-title"
                  className="text-base font-semibold text-[var(--dd-text-primary)]"
                >
                  ¿Seguro que quieres cerrar sesión?
                </h2>
                <p className="text-sm text-[var(--dd-text-secondary)]">
                  Tendrás que volver a introducir tus credenciales para acceder a tu
                  despacho.
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={signingOut}
                onClick={() => setLogoutModalOpen(false)}
                className="inline-flex items-center justify-center rounded-[var(--dd-radius-md)] border border-[var(--dd-border)] bg-[var(--dd-surface)] px-4 py-2 text-sm font-medium text-[var(--dd-text-secondary)] transition-colors hover:bg-[var(--dd-surface-hover)] hover:text-[var(--dd-text-primary)] min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={signingOut}
                aria-busy={signingOut}
                onClick={handleConfirmSignOut}
                className="inline-flex items-center justify-center gap-2 rounded-[var(--dd-radius-md)] border border-[var(--dd-danger-border)] bg-[var(--dd-danger-soft)] px-4 py-2 text-sm font-semibold text-[var(--dd-danger)] transition-colors hover:bg-[var(--dd-danger)] hover:text-white min-h-[40px]"
              >
                {signingOut ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Cerrando sesión...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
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
