import { Sparkles, LogOut, BookOpen } from 'lucide-react';

// Top bar of the dashboard: branding, history toggle, user info + logout.
export default function DashboardHeader({ user, onToggleHistory, onLogout }) {
  return (
    <div className="px-6 py-5 border-b border-neutral-200/80 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-neutral-900 rounded-xl flex items-center justify-center shadow-sm">
          <Sparkles className="w-5 h-5 text-white" />
        </div>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-neutral-900">Email Agent</h1>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <p className="text-xs text-neutral-400">Personal edition</p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={onToggleHistory}
          className="p-2.5 bg-neutral-100 hover:bg-neutral-200 rounded-xl transition-all text-neutral-500 hover:text-neutral-900"
          title="View History"
        >
          <BookOpen size={18} />
        </button>
        <div className="text-right hidden sm:block">
          <p className="text-sm font-medium text-neutral-800 truncate max-w-[120px]">{user.displayName}</p>
          <button onClick={onLogout} className="text-xs text-neutral-400 hover:text-rose-500 font-medium transition-colors flex items-center gap-1 ml-auto">
            <LogOut size={11} /> Logout
          </button>
        </div>
        <img src={user.photoURL} alt="user" className="w-9 h-9 rounded-full border border-neutral-200" />
      </div>
    </div>
  );
}
