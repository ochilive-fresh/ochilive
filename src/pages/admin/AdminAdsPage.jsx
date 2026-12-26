import { useCallback, useEffect, useRef, useState } from 'react';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../../utils/cloudinaryVideo';
import DashboardShell from '../../components/DashboardShell';
import AdminTabs from './AdminTabs';
import {
  getAdminAds, createAdminAd, updateAdminAd, setAdminAdStatus, deleteAdminAd, uploadAdminAdMedia,
} from '../../api/adminApi';

const EMPTY_FORM = {
  advertiserName: '',
  logoUrl: '',
  headline: '',
  description: '',
  ctaLabel: 'Explore',
  targetUrl: '',
  placements: { room: true, feed: true, story: false },
  room: 'all',
  mediaType: 'image',
  mediaUrl: '',
  posterUrl: '',
  startAt: '',
  endAt: '',
  priority: 0,
};

const STATUS_STYLES = {
  active: 'bg-emerald-400/15 text-emerald-300',
  paused: 'bg-amber-400/15 text-amber-300',
  ended: 'bg-white/[0.06] text-slate-400',
};

const toDateInput = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
};

const formFromAd = (ad) => {
  const placements = String(ad.placement || 'all').split(',').map((value) => value.trim());
  const all = placements.includes('all');
  return {
    advertiserName: ad.advertiserName || '',
    logoUrl: ad.logoUrl || '',
    headline: ad.headline || '',
    description: ad.description || '',
    ctaLabel: ad.ctaLabel || 'Explore',
    targetUrl: ad.targetUrl || '',
    placements: {
      room: all || placements.includes('room'),
      feed: all || placements.includes('feed'),
      story: all || placements.includes('story'),
    },
    room: ad.room || 'all',
    mediaType: ad.mediaType === 'video' ? 'video' : 'image',
    mediaUrl: ad.mediaUrl || '',
    posterUrl: ad.posterUrl || '',
    startAt: toDateInput(ad.startAt),
    endAt: toDateInput(ad.endAt),
    priority: Number(ad.priority || 0),
  };
};

const buildPayload = (form) => {
  const selected = Object.entries(form.placements).filter(([, on]) => on).map(([key]) => key);
  return {
    advertiserName: form.advertiserName.trim(),
    logoUrl: form.logoUrl,
    headline: form.headline.trim(),
    description: form.description.trim(),
    ctaLabel: form.ctaLabel.trim() || 'Explore',
    targetUrl: form.targetUrl.trim(),
    placement: selected.length === 3 ? 'all' : selected.join(','),
    room: form.room === 'all' ? null : form.room,
    mediaType: form.mediaType,
    mediaUrl: form.mediaUrl,
    posterUrl: form.posterUrl,
    startAt: form.startAt || null,
    endAt: form.endAt || null,
    priority: Number(form.priority) || 0,
  };
};

const StatCell = ({ label, stats }) => (
  <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2">
    <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
    <p className="mt-1 text-xs font-semibold text-slate-200">
      {stats.impressions} imp · {stats.clicks} clk · {stats.views} views · {stats.ctr}% CTR
    </p>
  </div>
);

function AdminAdsPage() {
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [uploading, setUploading] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const logoInputRef = useRef(null);
  const mediaInputRef = useRef(null);
  const posterInputRef = useRef(null);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError('');
    getAdminAds()
      .then((data) => setAds(Array.isArray(data?.ads) ? data.ads : []))
      .catch((error) => {
        setAds([]);
        setLoadError(error?.response?.data?.message || 'We could not load ads right now.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const startCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setActionError('');
    setNotice('');
  };

  const startEdit = (ad) => {
    setEditingId(ad.id);
    setForm(formFromAd(ad));
    setActionError('');
    setNotice('');
  };

  const updateField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const updatePlacement = (key, on) => setForm((current) => ({ ...current, placements: { ...current.placements, [key]: on } }));

  const handleUpload = async (kind, file) => {
    if (!file) return;
    setUploading(kind);
    setActionError('');
    try {
      const result = await uploadAdminAdMedia(file);
      const url = result?.url;
      if (!url) throw new Error('Upload did not return a URL.');
      if (kind === 'logo') updateField('logoUrl', url);
      if (kind === 'media') {
        updateField('mediaUrl', url);
        if (result?.duration) updateField('duration', result.duration);
        if (result?.resourceType === 'video') updateField('mediaType', 'video');
      }
      if (kind === 'poster') updateField('posterUrl', url);
      setNotice('File uploaded.');
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Upload failed. Check the file type and size.');
    } finally {
      setUploading('');
    }
  };

  const save = async () => {
    setSaving(true);
    setActionError('');
    setNotice('');
    const payload = buildPayload(form);
    try {
      if (editingId) {
        await updateAdminAd(editingId, payload);
        setNotice('Ad updated.');
      } else {
        await createAdminAd(payload);
        setNotice('Ad created.');
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      load();
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not save the ad.');
    } finally {
      setSaving(false);
    }
  };

  const changeStatus = async (ad, status) => {
    setBusyId(ad.id);
    setActionError('');
    try {
      await setAdminAdStatus(ad.id, status);
      setAds((current) => current.map((item) => (item.id === ad.id ? { ...item, status } : item)));
      setNotice(`Ad marked ${status}.`);
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not update the ad status.');
    } finally {
      setBusyId('');
    }
  };

  const removeAd = async (ad) => {
    setBusyId(ad.id);
    setActionError('');
    try {
      await deleteAdminAd(ad.id);
      setAds((current) => current.filter((item) => item.id !== ad.id));
      setConfirmDelete(null);
      if (editingId === ad.id) startCreate();
      setNotice('Ad deleted.');
    } catch (error) {
      setActionError(error?.response?.data?.message || 'Could not delete the ad.');
      setConfirmDelete(null);
    } finally {
      setBusyId('');
    }
  };

  const storySelected = form.placements.story;
  const canSave = form.advertiserName.trim() && form.targetUrl.trim() && Object.values(form.placements).some(Boolean);

  const inputClass = 'w-full rounded-xl border border-white/[0.09] bg-black/30 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-[var(--ochi-accent)]';
  const labelClass = 'mb-1 block text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500';

  return (
    <DashboardShell title="Admin" subtitle="Manage sponsored ads" showSearch={false} showBack backFallback="/admin">
      <div className="space-y-4">
        <AdminTabs />

        {notice ? <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p> : null}
        {actionError ? <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-200">{actionError}</p> : null}

        {/* Editor */}
        <section className="rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] p-5 shadow-[var(--ochi-shadow-card)]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-white">{editingId ? 'Edit ad' : 'New ad'}</h2>
            {editingId ? (
              <button type="button" onClick={startCreate} className="text-xs font-semibold text-slate-400 transition hover:text-white">+ New ad</button>
            ) : null}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClass}>Advertiser name *</span>
              <input className={inputClass} value={form.advertiserName} onChange={(event) => updateField('advertiserName', event.target.value)} placeholder="Bazaart" maxLength={120} />
            </label>
            <label className="block">
              <span className={labelClass}>Headline</span>
              <input className={inputClass} value={form.headline} onChange={(event) => updateField('headline', event.target.value)} placeholder="Create better moments" maxLength={120} />
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClass}>Description</span>
              <input className={inputClass} value={form.description} onChange={(event) => updateField('description', event.target.value)} placeholder="Short supporting line" maxLength={500} />
            </label>
            <label className="block">
              <span className={labelClass}>CTA label</span>
              <input className={inputClass} value={form.ctaLabel} onChange={(event) => updateField('ctaLabel', event.target.value)} placeholder="Explore" maxLength={120} />
            </label>
            <label className="block">
              <span className={labelClass}>Target URL (https only) *</span>
              <input className={inputClass} value={form.targetUrl} onChange={(event) => updateField('targetUrl', event.target.value)} placeholder="https://example.com" inputMode="url" />
            </label>

            <div>
              <span className={labelClass}>Placements</span>
              <div className="flex gap-2">
                {[
                  { key: 'room', label: 'Room' },
                  { key: 'feed', label: 'Feed' },
                  { key: 'story', label: 'Story' },
                ].map((placement) => (
                  <button
                    key={placement.key}
                    type="button"
                    onClick={() => updatePlacement(placement.key, !form.placements[placement.key])}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${form.placements[placement.key] ? 'border-[var(--ochi-accent)] bg-[var(--ochi-accent-15)] text-white' : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:bg-white/[0.07]'}`}
                  >
                    {placement.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={labelClass}>Room</span>
              <select className={inputClass} value={form.room} onChange={(event) => updateField('room', event.target.value)}>
                <option value="all">All rooms</option>
                <option value="dark_humor">Dark Humor</option>
                <option value="jokes">Jokes</option>
              </select>
            </label>

            <div>
              <span className={labelClass}>Media type</span>
              <div className="flex gap-2">
                {[
                  { key: 'image', label: 'Image' },
                  { key: 'video', label: 'Video' },
                ].map((type) => (
                  <button
                    key={type.key}
                    type="button"
                    onClick={() => updateField('mediaType', type.key)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${form.mediaType === type.key ? 'border-[var(--ochi-accent)] bg-[var(--ochi-accent-15)] text-white' : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:bg-white/[0.07]'}`}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className={labelClass}>Priority</span>
              <input className={inputClass} type="number" value={form.priority} onChange={(event) => updateField('priority', event.target.value)} />
            </label>

            <div className="sm:col-span-2">
              <span className={labelClass}>Logo {uploading === 'logo' ? '· uploading…' : ''}</span>
              <div className="flex items-center gap-3">
                {form.logoUrl ? <img src={form.logoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" /> : <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-xs text-slate-500">None</span>}
                <button type="button" onClick={() => logoInputRef.current?.click()} disabled={Boolean(uploading)} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50">
                  Upload logo
                </button>
                <input ref={logoInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { handleUpload('logo', event.target.files?.[0]); event.target.value = ''; }} />
              </div>
            </div>

            <div className="sm:col-span-2">
              <span className={labelClass}>
                {form.mediaType === 'video' ? 'Video' : 'Image'} media {uploading === 'media' ? '· uploading…' : ''}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {form.mediaUrl ? (
                  form.mediaType === 'video'
                    ? <video src={getCloudinaryVideoUrl(form.mediaUrl)} poster={getCloudinaryPosterUrl(form.posterUrl || form.mediaUrl) || undefined} muted playsInline className="h-20 w-14 rounded-xl bg-black object-contain" />
                    : <img src={form.mediaUrl} alt="" className="h-20 w-14 rounded-xl bg-black object-contain" />
                ) : <span className="flex h-20 w-14 items-center justify-center rounded-xl bg-white/[0.06] text-[10px] text-slate-500">None</span>}
                <button type="button" onClick={() => mediaInputRef.current?.click()} disabled={Boolean(uploading)} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50">
                  Upload {form.mediaType === 'video' ? 'video' : 'image'}
                </button>
                <input
                  ref={mediaInputRef}
                  type="file"
                  accept={form.mediaType === 'video' ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp'}
                  className="hidden"
                  onChange={(event) => { handleUpload('media', event.target.files?.[0]); event.target.value = ''; }}
                />
              </div>
              {form.mediaType === 'video' ? (
                <p className="mt-2 text-[11px] leading-5 text-slate-500">
                  Story ads must be video, vertical (9:16) is best, up to 15 seconds and 30 MB. Images up to 5 MB.
                </p>
              ) : null}
            </div>

            <div className="sm:col-span-2">
              <span className={labelClass}>Poster {form.mediaType === 'video' ? '(video ads)' : '(optional)'} {uploading === 'poster' ? '· uploading…' : ''}</span>
              <div className="flex items-center gap-3">
                {form.posterUrl ? <img src={form.posterUrl} alt="" className="h-16 w-24 rounded-xl bg-black object-cover" /> : <span className="flex h-16 w-24 items-center justify-center rounded-xl bg-white/[0.06] text-[10px] text-slate-500">None</span>}
                <button type="button" onClick={() => posterInputRef.current?.click()} disabled={Boolean(uploading)} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50">
                  Upload poster
                </button>
                <input ref={posterInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { handleUpload('poster', event.target.files?.[0]); event.target.value = ''; }} />
              </div>
            </div>

            <label className="block">
              <span className={labelClass}>Start date</span>
              <input className={inputClass} type="date" value={form.startAt} onChange={(event) => updateField('startAt', event.target.value)} />
            </label>
            <label className="block">
              <span className={labelClass}>End date</span>
              <input className={inputClass} type="date" value={form.endAt} onChange={(event) => updateField('endAt', event.target.value)} />
            </label>
          </div>

          {storySelected && form.mediaType !== 'video' ? (
            <p className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/10 px-4 py-2 text-xs text-amber-200">
              Story ads must be video — switch the media type to Video or uncheck Story.
            </p>
          ) : null}

          <div className="mt-5 flex items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={saving || !canSave || (storySelected && form.mediaType !== 'video')}
              className="rounded-full bg-[var(--ochi-accent-strong)] px-5 py-2 text-xs font-black text-[var(--ochi-on-accent-alt)] transition hover:brightness-110 disabled:opacity-50"
            >
              {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create ad'}
            </button>
            <span className="text-[11px] text-slate-500">Links must be https. Story ads: video only, 9:16 best, ≤15s.</span>
          </div>
        </section>

        {/* List */}
        <div className="overflow-hidden rounded-[26px] border border-white/[0.07] bg-[var(--ochi-surface)] shadow-[var(--ochi-shadow-card)]">
          {loading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((key) => <div key={key} className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />)}
            </div>
          ) : loadError ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-300">{loadError}</p>
              <button type="button" onClick={load} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10">Try again</button>
            </div>
          ) : ads.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-slate-500">No ads yet. Create your first one above.</p>
          ) : (
            <ul className="divide-y divide-white/[0.05]">
              {ads.map((ad) => (
                <li key={ad.id} className="px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-center gap-3">
                    {ad.logoUrl
                      ? <img src={ad.logoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" />
                      : <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">{(ad.advertiserName || 'A').charAt(0).toUpperCase()}</span>}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-white">{ad.advertiserName}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] ${STATUS_STYLES[ad.status] || STATUS_STYLES.ended}`}>{ad.status}</span>
                        <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">{ad.mediaType}</span>
                        <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">{String(ad.placement || 'all').split(',').join(' · ')}</span>
                        {ad.room ? <span className="rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-400">{ad.room === 'dark_humor' ? 'dark humor' : ad.room}</span> : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {ad.headline || '—'} · {ad.targetUrl}
                        {ad.endAt ? ` · ends ${new Date(ad.endAt).toLocaleDateString()}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button type="button" onClick={() => startEdit(ad)} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:bg-white/[0.08]">Edit</button>
                      {ad.status === 'active' ? (
                        <button type="button" onClick={() => changeStatus(ad, 'paused')} disabled={busyId === ad.id} className="rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1.5 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-300/20 disabled:opacity-50">Pause</button>
                      ) : ad.status === 'paused' ? (
                        <button type="button" onClick={() => changeStatus(ad, 'active')} disabled={busyId === ad.id} className="rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-300/20 disabled:opacity-50">Resume</button>
                      ) : null}
                      {ad.status !== 'ended' ? (
                        <button type="button" onClick={() => changeStatus(ad, 'ended')} disabled={busyId === ad.id} className="rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.08] disabled:opacity-50">End</button>
                      ) : null}
                      <button type="button" onClick={() => setConfirmDelete(ad)} disabled={busyId === ad.id} className="rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1.5 text-[11px] font-semibold text-red-200 transition hover:bg-red-400/20 disabled:opacity-50">Delete</button>
                    </div>
                  </div>
                  {ad.stats ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-3">
                      <StatCell label="Today" stats={ad.stats.today} />
                      <StatCell label="Last 7 days" stats={ad.stats.week} />
                      <StatCell label="All time" stats={ad.stats.all} />
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        {confirmDelete ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-6 shadow-2xl">
              <h2 className="text-base font-semibold text-white">Delete ad?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                This permanently removes <span className="font-semibold text-white">{confirmDelete.advertiserName}</span> and its stats. This cannot be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setConfirmDelete(null)} className="rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10">Cancel</button>
                <button type="button" onClick={() => removeAd(confirmDelete)} disabled={busyId === confirmDelete.id} className="rounded-full bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-50">
                  {busyId === confirmDelete.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </DashboardShell>
  );
}

export default AdminAdsPage;
