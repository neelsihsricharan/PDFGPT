import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  FileText,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  Plus,
  Settings,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { NavSection } from '../types';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'chat', label: 'Chat with Notes', icon: MessageSquare },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'documents', label: 'My Documents', icon: FileText },
  { id: 'upload', label: 'Upload Documents', icon: Upload },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'mind-maps', label: 'Mind Maps', icon: Network },
  { id: 'quiz', label: 'Practice Quiz', icon: ClipboardCheck },
  { id: 'exams', label: 'Exam Deadlines', icon: CalendarClock },
  { id: 'daily-learning', label: 'Everyday Learning', icon: CalendarCheck },
  { id: 'analytics', label: 'Learning Analytics', icon: BarChart3 },
  { id: 'history', label: 'Chat History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Layout({
  activeSection,
  onNavigate,
  onNewChat,
  children,
}: {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onNewChat?: () => void;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeItem = NAV_ITEMS.find((i) => i.id === activeSection) ?? NAV_ITEMS[0];
  const userInitial = (user?.name?.trim()?.[0] || user?.email?.trim()?.[0] || 'S').toUpperCase();

  function handleSelect(section: NavSection) {
    onNavigate(section);
    setMobileOpen(false);
  }

  function handleStartChat() {
    if (onNewChat) {
      onNewChat();
    } else {
      onNavigate('chat');
    }
    setMobileOpen(false);
  }

  return (
    <div className="min-h-screen flex bg-[#F1E5DA] text-[#171714]">
      {/* Desktop Warm Cream Editorial Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#E8D8CA] border-r border-[#D6C2B0]">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-[#D6C2B0]">
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
            alt="PDFGPT logo"
            className="w-8 h-8 rounded-xl object-cover border border-[#CBB5A1] shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <span className="font-playfair font-bold text-lg tracking-tight text-[#171714] block leading-none truncate">
              PDFGPT
            </span>
            <span className="font-cormorant italic text-xs font-semibold text-[#B84929] block mt-0.5 truncate">
              Editorial Study Studio
            </span>
          </div>
        </div>

        <div className="px-3.5 pt-4 pb-1.5">
          <button
            type="button"
            onClick={handleStartChat}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 editorial-btn-primary rounded-xl text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New Chat</span>
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-2.5 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-xl transition-all duration-150 whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#171714] font-semibold shadow-[0_2px_10px_rgba(23,23,20,0.06)] border border-[#DFCFC0]'
                    : 'text-[#5A544D] hover:bg-[#DFCEBE] hover:text-[#171714] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#D95732]' : 'text-[#817A72]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[#D6C2B0] space-y-2 bg-[#E3D1C0]/70">
          <div className="flex items-center gap-2.5 px-2 py-1 rounded-xl">
            <span
              className="w-8 h-8 rounded-full bg-[#171714] text-[#F1E5DA] text-xs font-semibold flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              {userInitial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[#171714] truncate leading-tight">{user?.name}</p>
              <p className="text-xs text-[#6B645C] truncate">{user?.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium text-[#5A544D] hover:text-[#B84929] hover:bg-[#D9C6B4]/70 rounded-xl transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#171714]/40 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#E8D8CA] h-full border-r border-[#D6C2B0] flex flex-col z-10 text-[#171714]">
            <div className="h-16 px-4 flex items-center justify-between border-b border-[#D6C2B0]">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                  alt="PDFGPT logo"
                  className="w-8 h-8 rounded-xl object-cover border border-[#CBB5A1] shrink-0"
                />
                <div>
                  <span className="font-playfair font-bold text-lg tracking-tight text-[#171714] block leading-none">
                    PDFGPT
                  </span>
                  <span className="font-cormorant italic text-xs font-semibold text-[#B84929] block">
                    Study Studio
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileOpen(false)}
                className="p-2 text-[#5A544D] hover:text-[#171714]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-3.5 pt-3.5 pb-1.5">
              <button
                type="button"
                onClick={handleStartChat}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 editorial-btn-primary rounded-xl text-sm font-medium"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>New Chat</span>
              </button>
            </div>

            <nav aria-label="Mobile navigation" className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-xl transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#171714] font-semibold border border-[#DFCFC0]'
                        : 'text-[#5A544D] hover:bg-[#DFCEBE] hover:text-[#171714]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#D95732]' : 'text-[#817A72]'}`}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-[#D6C2B0]">
              <button
                type="button"
                onClick={() => logout()}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#5A544D] hover:text-[#B84929] hover:bg-[#DFCEBE] rounded-xl"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 min-h-screen">
        <header className="h-16 editorial-topbar px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#5A544D] hover:text-[#171714] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2.5 text-sm min-w-0">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                alt=""
                aria-hidden="true"
                className="lg:hidden w-7 h-7 rounded-lg object-cover border border-[#CBB5A1] shrink-0"
              />
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#817A72] hidden sm:inline">
                PDFGPT
              </span>
              <span className="text-[#C8B5A3] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-playfair font-semibold text-lg text-[#171714] truncate">
                {activeItem.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSelect('upload')}
              className="px-4 py-2 editorial-btn-primary text-xs sm:text-sm font-medium rounded-xl whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload PDFs</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 lg:px-10 py-7 max-w-6xl w-full mx-auto animate-editorial-in">
          {children}
        </main>

        <footer className="px-4 sm:px-8 lg:px-10 py-5 max-w-6xl w-full mx-auto border-t border-[#DECDBF]/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#817A72]">
          <p className="font-cormorant italic text-sm text-[#635D56]">
            PDFGPT Studio — Citation-grounded reading, mind maps &amp; deliberate daily practice.
          </p>
          <p className="font-mono text-[11px] uppercase tracking-widest">
            Private Student Workspace
          </p>
        </footer>
      </div>
    </div>
  );
}
