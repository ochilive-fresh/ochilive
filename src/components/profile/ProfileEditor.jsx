import { useState } from 'react';
import { updateProfile, updateProfilePicture } from '../../api/dashboardApi';

const inputClass = 'mt-2 w-full rounded-[14px] border border-white/[0.1] bg-white/[0.04] px-4 py-3 text-[15px] text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--ochi-accent-light)]';
const labelClass = 'block text-[13px] font-semibold text-slate-300';

export default function ProfileEditor({ profile, onSaved, open: controlledOpen, onOpenChange }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = (value) => {
    if (onOpenChange) onOpenChange(value);
    else setInternalOpen(value);
  };
  const [form, setForm] = useState({
    name: profile.name || '',
    username: profile.username || '',
    bio: profile.bio || '',
  });
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const result = await updateProfile(form);
      onSaved(result);
      setMessage('Profile updated.');
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to update your profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePicture = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSaving(true);
    setMessage('');
    try {
      const result = await updateProfilePicture(file);
      onSaved(result);
      setMessage('Profile picture updated.');
    } catch (error) {
      setMessage(error?.response?.data?.message || 'Unable to update your profile picture.');
    } finally {
      setSaving(false);
      event.target.value = '';
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="min-h-[34px] shrink-0 whitespace-nowrap rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-sm font-semibold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-80)]">
        Edit profile
      </button>
    );
  }

  const initials = (profile.name || profile.username || 'O').split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'O';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="edit-profile-title">
      <form onSubmit={handleSubmit} className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/[0.08] bg-[var(--ochi-surface)] shadow-2xl sm:rounded-3xl">
        <header className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3 sm:px-5">
          <button type="button" onClick={() => setOpen(false)} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-slate-300 transition hover:bg-white/[0.06] hover:text-white">←</button>
          <h2 id="edit-profile-title" className="text-base font-bold text-white">Edit profile</h2>
          <button type="submit" disabled={saving} className="rounded-full bg-[var(--ochi-accent-strong)] px-4 py-2 text-sm font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-80)] disabled:opacity-60">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </header>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-5">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[20px] bg-[#3a3a3a]">
              {profile.profilePictureUrl ? (
                <img src={profile.profilePictureUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-2xl font-black text-white/80">{initials}</span>
              )}
            </div>
            <label className="cursor-pointer rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-white/[0.08]">
              Change photo
              <input type="file" accept="image/*" onChange={handlePicture} className="sr-only" />
            </label>
          </div>

          <label className={labelClass}>
            Name
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={inputClass} placeholder="Your name" />
          </label>
          <label className={labelClass}>
            Username
            <input value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} className={inputClass} placeholder="@username" />
          </label>
          <div>
            <label className={labelClass} htmlFor="edit-profile-bio">
              Bio
            </label>
            <textarea id="edit-profile-bio" value={form.bio} onChange={(event) => setForm({ ...form, bio: event.target.value })} maxLength={160} rows={4} className={`${inputClass} resize-none`} placeholder="Tell people about yourself" />
            <p className="mt-1.5 text-right text-xs text-slate-500">{form.bio.length}/160</p>
          </div>

          {message ? (
            <p role="status" className={`rounded-[14px] border px-4 py-2.5 text-sm ${message.includes('updated') ? 'border-emerald-400/20 bg-emerald-400/10 text-emerald-200' : 'border-red-400/20 bg-red-400/10 text-red-200'}`}>
              {message}
            </p>
          ) : null}
        </div>

        <footer className="border-t border-white/[0.07] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <button type="submit" disabled={saving} className="flex h-12 w-full items-center justify-center rounded-[14px] bg-[var(--ochi-accent-strong)] text-[15px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-80)] disabled:opacity-60">
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </footer>
      </form>
    </div>
  );
}
