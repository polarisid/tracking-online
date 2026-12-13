import React, { useRef } from 'react';
import { Menu } from 'lucide-react';
import { navItems } from './Sidebar';
import LiquidPill from './ui/LiquidPill';

// Abas que cabem na barra inferior; o resto (Inteligência, Indicadores,
// Usuários, ações de dados) fica na gaveta aberta por "Mais".
const BAR_TABS = [0, 1, 2, 3];
const barItems = navItems.filter((item) => BAR_TABS.includes(item.tab));

/**
 * Navegação do celular: barra fixa embaixo (padrão de app) com as 4 áreas
 * principais + "Mais". Só aparece abaixo de md; no desktop vale a sidebar.
 */
export default function MobileNav({ activeTab, onTabChange, onOpenMenu }) {
  const moreActive = !BAR_TABS.includes(activeTab);
  const navRef = useRef(null);

  const itemClass = (active) =>
    `relative flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[10px] font-semibold transition-colors ${
      active ? 'text-white' : 'text-slate-400 active:text-white'
    }`;

  return (
    <nav
      ref={navRef}
      aria-label="Navegação principal"
      className="app-rail md:hidden fixed bottom-0 inset-x-0 z-30 flex bg-slate-900/95 backdrop-blur-xl border-t border-slate-800/70 pb-[env(safe-area-inset-bottom)]"
    >
      <LiquidPill
        containerRef={navRef}
        activeKey={activeTab}
        axis="x"
        className="top-1.5 h-11 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 shadow-[0_8px_22px_-8px_rgba(79,110,255,0.85)]"
      />
      {barItems.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.tab;
        return (
          <button key={item.id} data-pill={active ? 'active' : undefined} type="button" onClick={() => onTabChange(item.tab)} aria-current={active ? 'page' : undefined} className={itemClass(active)}>
            <Icon size={20} className="relative" />
            <span className="relative">{item.label}</span>
          </button>
        );
      })}
      <button type="button" data-pill={moreActive ? 'active' : undefined} onClick={onOpenMenu} className={itemClass(moreActive)} aria-haspopup="dialog">
        <Menu size={20} className="relative" />
        <span className="relative">Mais</span>
      </button>
    </nav>
  );
}
