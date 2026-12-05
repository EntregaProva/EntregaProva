import { useCallback, useEffect, useRef, useState } from "react";
import type { AppRole } from "../auth/roleSession.ts";
import { VIEWS_BY_ROLE, type View } from "../views.ts";
import { followAppLink, routePath } from "../routing.ts";
import Icon, { type IconName } from "./Icon.tsx";

interface SidebarProps {
  view: View;
  role: AppRole;
  onNavigate: (view: View) => void;
}

const ITENS: { view: View; icon: IconName; label: string }[] = [
  { view: "visao", icon: "overview", label: "Visão geral" },
  { view: "entregas", icon: "deliveries", label: "Entregas" },
  { view: "importar", icon: "document", label: "Importar XML" },
  { view: "capturar", icon: "camera", label: "Capturar comprovante" },
  { view: "conferir", icon: "review", label: "Conferir comprovantes" },
  { view: "pendencias", icon: "clock", label: "Pendências" },
  { view: "pacotes", icon: "warehouse", label: "Pacotes de comprovação" },
  { view: "usuarios", icon: "users", label: "Cadastrar usuário" },
];

export default function Sidebar({ view, role, onNavigate }: SidebarProps) {
  const allowedViews: readonly View[] = VIEWS_BY_ROLE[role];
  const home = VIEWS_BY_ROLE[role][0];
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebar = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    toggle.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const mobile = window.matchMedia("(max-width: 700px)");

    function handleOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !sidebar.current?.contains(event.target)) closeMenu();
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeMenu();
    }

    function handleViewportChange(event: MediaQueryListEvent) {
      if (!event.matches) setMenuOpen(false);
    }

    document.addEventListener("click", handleOutsideClick, true);
    document.addEventListener("keydown", handleEscape);
    mobile.addEventListener?.("change", handleViewportChange);
    return () => {
      document.removeEventListener("click", handleOutsideClick, true);
      document.removeEventListener("keydown", handleEscape);
      mobile.removeEventListener?.("change", handleViewportChange);
    };
  }, [menuOpen, closeMenu]);

  function navigate(next: View) {
    const previousPath = window.location.pathname;
    onNavigate(next);
    if (toggle.current?.getClientRects().length) {
      closeMenu();
      if (previousPath !== window.location.pathname) window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  return (
    <aside className="sidebar" ref={sidebar}>
      <div className="sidebar-header">
        <a
          className="brand"
          href={routePath(home)}
          aria-label="EntregaProva - início"
          onClick={(event) => followAppLink(event, () => navigate(home))}
        >
          <img src="/logo-entregaprova.png" alt="EntregaProva" className="brand-logo" />
        </a>
        <button ref={toggle} type="button" className="button secondary sidebar-toggle"
          aria-expanded={menuOpen} aria-controls="app-navigation"
          onClick={() => setMenuOpen((open) => !open)}>
          <span aria-hidden="true">{menuOpen ? "×" : "☰"}</span> {menuOpen ? "Fechar menu" : "Menu"}
        </button>
      </div>
      <div className="nav-label">MENU PRINCIPAL</div>
      <nav id="app-navigation" className={menuOpen ? "is-open" : undefined} aria-label="Menu principal">
        {ITENS.filter((item) => allowedViews.includes(item.view)).map((item) => (
          <a
            key={item.view}
            href={routePath(item.view)}
            className={`nav-item${view === item.view ? " active" : ""}`}
            aria-current={view === item.view ? "page" : undefined}
            onClick={(event) => followAppLink(event, () => navigate(item.view))}
          >
            <span className="nav-icon"><Icon name={item.icon} size={19} /></span> <span className="nav-text">{item.label}</span>
          </a>
        ))}
      </nav>
    </aside>
  );
}
