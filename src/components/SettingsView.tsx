import { useState } from 'react';
import { LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EditorialSectionHeader, OrganicTerracottaShape } from './EditorialArt';

export function SettingsView() {
  const { user, logout } = useAuth();
  const [defaultScope, setDefaultScope] = useState<'all' | 'document'>('all');
  const [savedNotice, setSavedNotice] = useState(false);

  function handleSavePreference() {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  }

  return (
    <div className="space-y-7 max-w-5xl">
      <EditorialSectionHeader
        index="10"
        kicker="Studio Preferences"
        title="Profile &"
        italicWord="settings"
        subtitle="Manage your private student credentials, preferred PDF retrieval scope, and active session."
      />

      {/* Asymmetrical 7/5 Profile & Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 relative overflow-hidden editorial-card rounded-3xl p-6 sm:p-7 flex flex-col justify-between h-full">
          <OrganicTerracottaShape
            variant="corner"
            className="w-40 absolute -bottom-14 -right-14 opacity-15"
          />
          <div className="relative z-10">
            <div className="flex items-center gap-2.5 pb-4 border-b border-[#E4D4C6]">
              <span className="editorial-tile p-2 rounded-xl text-[#D95732]">
                <UserIcon className="w-4 h-4" aria-hidden="true" />
              </span>
              <h3 className="font-playfair text-xl font-bold text-[#171714]">Student Profile</h3>
            </div>

            <dl className="mt-5 space-y-4 text-sm">
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 pb-3 border-b border-[#F1E5DA]">
                <dt className="text-[#817A72]">Full Name</dt>
                <dd className="font-semibold text-[#171714]">{user?.name}</dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 pb-3 border-b border-[#F1E5DA]">
                <dt className="text-[#817A72]">Email Address</dt>
                <dd className="font-medium text-[#171714]">{user?.email}</dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                <dt className="text-[#817A72]">Account Created</dt>
                <dd className="font-mono tabular-nums text-[#171714]">
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#E8D8CA] border border-[#D7C4B4] rounded-3xl p-6 sm:p-7 flex flex-col justify-between space-y-5 h-full">
          <div className="space-y-4">
            <h3 className="font-playfair text-xl font-bold text-[#171714] pb-3.5 border-b border-[#D7C4B4]">
              Study Workspace Preferences
            </h3>

            <div>
              <label
                htmlFor="default-scope-select"
                className="block text-sm font-medium text-[#171714] mb-1.5"
              >
                Preferred Retrieval Scope
              </label>
              <select
                id="default-scope-select"
                value={defaultScope}
                onChange={(e) => setDefaultScope(e.target.value as 'all' | 'document')}
                className="w-full px-3.5 py-2.5 text-sm editorial-input rounded-xl text-[#171714]"
              >
                <option value="all">All Notes (Search across all uploaded PDFs)</option>
                <option value="document">Selected Document (Restrict search to one PDF)</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleSavePreference}
              className="px-5 py-2.5 text-sm font-medium editorial-btn-primary rounded-xl"
            >
              Save Preferences
            </button>
            {savedNotice && <span className="text-xs text-emerald-800 font-semibold">Preferences saved</span>}
          </div>
        </section>
      </div>

      <section className="editorial-card rounded-3xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-playfair text-lg font-bold text-[#171714]">Session Management</h3>
          <p className="text-xs text-[#635D56] mt-0.5">
            Sign out of your active study session on this browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => logout()}
          className="px-4 py-2.5 text-sm font-medium text-red-700 bg-white border border-[#DECDBF] hover:bg-red-50 rounded-xl transition-colors flex items-center gap-2 whitespace-nowrap self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </section>
    </div>
  );
}
