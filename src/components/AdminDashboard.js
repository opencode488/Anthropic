'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  UserPlus,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Ban,
  CheckCircle2,
  CalendarPlus,
  ArrowLeft,
  LogOut,
  Database,
  Search,
  Smartphone,
  ShieldAlert,
  Megaphone,
} from 'lucide-react';
import AnthropicLogo from '@/components/AnthropicLogo';
import ThemeToggleButton from '@/components/ThemeToggleButton';

function formatDate(iso) {
  if (!iso) return 'Tanpa batas';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid';
  return d.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getRemainingLabel(expiresAt) {
  if (!expiresAt) return 'Lifetime';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  const days = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'Expired';
  return `${days} hari lagi`;
}

export default function AdminDashboard({
  initialUsers = [],
  initialConfig = null,
  supabaseConfigured = false,
  initialError = '',
}) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);
  const [name, setName] = useState('');
  const [durationDays, setDurationDays] = useState('30');
  const [dailyLimit, setDailyLimit] = useState('50');
  const [storageLimitMb, setStorageLimitMb] = useState('100');
  const [customDate, setCustomDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(initialError);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [mountNowMs] = useState(() => Date.now());

  const [broadcastActive, setBroadcastActive] = useState(
    Boolean(initialConfig?.broadcastActive)
  );
  const [broadcastMessage, setBroadcastMessage] = useState(
    initialConfig?.broadcastMessage || ''
  );
  const [broadcastType, setBroadcastType] = useState(
    initialConfig?.broadcastType || 'info'
  );
  const [adminContactUrl, setAdminContactUrl] = useState(
    initialConfig?.adminContactUrl || ''
  );
  const [adminContactLabel, setAdminContactLabel] = useState(
    initialConfig?.adminContactLabel || 'Hubungi Admin'
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState('');

  const [revealedToken, setRevealedToken] = useState(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [openingChat, setOpeningChat] = useState(false);

  const reloadUsers = async () => {
    try {
      const res = await fetch('/api/admin/users');
      if (res.ok) {
        const json = await res.json();
        setUsers(json.users || []);
      }
    } catch {
      // Ignore refresh failure
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    setError('');
    setRevealedToken(null);

    try {
      const payload = {
        name: name.trim(),
        dailyLimit: Number(dailyLimit) || 50,
        storageLimitMb: Number(storageLimitMb) || 100,
        durationDays:
          durationDays === 'lifetime' || durationDays === 'custom'
            ? null
            : Number(durationDays),
        expiresAt:
          durationDays === 'custom' && customDate
            ? new Date(`${customDate}T23:59:59`).toISOString()
            : null,
      };

      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Gagal membuat user');
        return;
      }

      setUsers((prev) => [json.user, ...prev]);
      setRevealedToken({ name: json.user.name, token: json.plainToken });
      setCopiedToken(false);
      setName('');
      setCustomDate('');
    } catch {
      setError('Gagal terhubung ke server');
    } finally {
      setCreating(false);
    }
  };

  const handlePatchUser = async (id, patch, labelForToken = '') => {
    const prevUsers = users;
    const isOptimisticPatch =
      typeof patch.is_active === 'boolean' ||
      typeof patch.single_session === 'boolean' ||
      patch.daily_limit !== undefined ||
      patch.storage_limit_mb !== undefined ||
      patch.resetDailyUsage === true;

    setError('');
    setNotice('');
    if (isOptimisticPatch) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === id
            ? {
                ...u,
                ...(typeof patch.is_active === 'boolean' ? { is_active: patch.is_active } : {}),
                ...(typeof patch.single_session === 'boolean'
                  ? { single_session: patch.single_session }
                  : {}),
                ...(patch.daily_limit !== undefined ? { daily_limit: patch.daily_limit } : {}),
                ...(patch.storage_limit_mb !== undefined
                  ? { storage_limit_mb: patch.storage_limit_mb }
                  : {}),
                ...(patch.resetDailyUsage === true ? { prompts_used: 0 } : {}),
              }
            : u
        )
      );
    } else {
      setBusyId(id);
    }

    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        if (isOptimisticPatch) setUsers(prevUsers);
        setError(json?.error || 'Gagal memperbarui user');
        return;
      }
      setUsers((prev) =>
        prev.map((u) => (u.id === id ? { ...u, ...json.user } : u))
      );
      if (json.plainToken) {
        setRevealedToken({ name: labelForToken || json.user.name, token: json.plainToken });
        setCopiedToken(false);
      } else if (patch.forceLogout) {
        setNotice(`Semua sesi aktif untuk "${json.user.name}" telah dikeluarkan paksa.`);
      }
    } catch {
      if (isOptimisticPatch) setUsers(prevUsers);
      setError('Gagal terhubung ke server');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteUser = async (id, userName) => {
    const prevUsers = users;
    setError('');
    setUsers((prev) => prev.filter((u) => u.id !== id));
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setUsers(prevUsers);
        setError(json?.error || `Gagal menghapus ${userName}`);
      }
    } catch {
      setUsers(prevUsers);
      setError(`Gagal menghapus ${userName}`);
    }
  };

  const handleCopyToken = async () => {
    if (!revealedToken?.token) return;
    try {
      const text = `Username: ${revealedToken.name}\nPassword: ${revealedToken.token}`;
      await navigator.clipboard.writeText(text);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth', { method: 'DELETE' });
    router.push('/');
    router.refresh();
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigMsg('');
    setError('');
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          broadcastActive,
          broadcastMessage,
          broadcastType,
          adminContactUrl,
          adminContactLabel,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setConfigMsg(json?.error || 'Gagal menyimpan pengaturan');
      } else {
        setAdminContactUrl(json.config?.adminContactUrl || '');
        setConfigMsg('Pengaturan broadcast & kontak admin tersimpan.');
      }
    } catch {
      setConfigMsg('Gagal terhubung ke server');
    } finally {
      setSavingConfig(false);
    }
  };

  const isExpiringSoon = (user) => {
    if (!user.is_active || user.is_expired || !user.expires_at) return false;
    const ms = new Date(user.expires_at).getTime();
    if (Number.isNaN(ms)) return false;
    const days = Math.ceil((ms - mountNowMs) / (24 * 60 * 60 * 1000));
    return days >= 0 && days <= 3;
  };

  const activeCount = users.filter((u) => u.is_active && !u.is_expired).length;
  const expiringSoonCount = users.filter(isExpiringSoon).length;
  const totalPromptsToday = users.reduce((sum, u) => sum + (Number(u.prompts_used) || 0), 0);
  const totalChats = users.reduce((sum, u) => sum + (Number(u.chat_count) || 0), 0);
  const filteredUsers = users.filter((u) => {
    if (!(u.name || '').toLowerCase().includes(search.trim().toLowerCase())) {
      return false;
    }
    if (statusFilter === 'active') return u.is_active && !u.is_expired;
    if (statusFilter === 'expiring') return isExpiringSoon(u);
    if (statusFilter === 'expired') return Boolean(u.is_expired);
    if (statusFilter === 'suspended') return !u.is_active;
    return true;
  });

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-brand">
          <AnthropicLogo size={20} />
          <div>
            <div className="admin-title">Anthropic Admin</div>
            <div className="admin-subtitle">Kelola token penyewa &amp; masa sewa</div>
          </div>
        </div>

        <div className="admin-header-actions">
          <ThemeToggleButton className="admin-nav-btn" />
          <Link
            href="/"
            className="admin-nav-btn"
            onClick={() => setOpeningChat(true)}
          >
            <ArrowLeft size={14} />
            <span>{openingChat ? 'Opening...' : 'Open Chat'}</span>
          </Link>
          <button type="button" className="admin-nav-btn" onClick={handleLogout}>
            <LogOut size={14} />
            <span>Logout</span>
          </button>
        </div>
      </header>

      <main className="admin-content">
        {!supabaseConfigured && (
          <div className="admin-alert-box">
            <Database size={16} style={{ color: 'var(--accent-coral)', flexShrink: 0 }} />
            <div>
              <strong>Supabase belum terhubung.</strong> Isi <code>SUPABASE_URL</code> dan{' '}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> di <code>.env.local</code>, lalu jalankan{' '}
              <code>supabase/schema.sql</code> di Supabase SQL Editor.
            </div>
          </div>
        )}

        <div className="admin-stats-grid">
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total Penyewa</span>
            <span className="admin-stat-value">{users.length}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Token Aktif</span>
            <span className="admin-stat-value success">{activeCount}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Hampir Habis (≤3h)</span>
            <span className="admin-stat-value">{expiringSoonCount}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Prompt Hari Ini</span>
            <span className="admin-stat-value">{totalPromptsToday}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total Chat</span>
            <span className="admin-stat-value muted">{totalChats}</span>
          </div>
        </div>

        <section className="admin-card">
          <div className="admin-card-title">
            <Megaphone size={15} style={{ color: 'var(--accent-coral)' }} />
            <span>Broadcast Pengumuman &amp; Kontak Perpanjangan</span>
          </div>
          <form className="admin-config-form" onSubmit={handleSaveConfig}>
            <div className="admin-config-row">
              <label className="admin-checkbox-label">
                <input
                  type="checkbox"
                  checked={broadcastActive}
                  onChange={(e) => setBroadcastActive(e.target.checked)}
                />
                <span>Tampilkan Banner Pengumuman</span>
              </label>

              <select
                className="setting-select"
                value={broadcastType}
                onChange={(e) => setBroadcastType(e.target.value)}
                aria-label="Tipe pengumuman"
              >
                <option value="info">Info</option>
                <option value="warning">Peringatan</option>
              </select>
            </div>

            <input
              type="text"
              className="memory-input"
              value={broadcastMessage}
              onChange={(e) => setBroadcastMessage(e.target.value)}
              placeholder="Contoh: Update model terbaru telah tersedia! Hubungi admin jika butuh upgrade kuota."
              maxLength={400}
            />

            <div className="admin-config-row">
              <input
                type="text"
                className="memory-input"
                value={adminContactUrl}
                onChange={(e) => setAdminContactUrl(e.target.value)}
                placeholder="No. WhatsApp (mis. 081234567890) atau link https://..."
                maxLength={300}
              />
              <input
                type="text"
                className="memory-input"
                value={adminContactLabel}
                onChange={(e) => setAdminContactLabel(e.target.value)}
                placeholder="Label tombol (mis. Perpanjang via WA)"
                maxLength={40}
              />
              <button
                type="submit"
                className="primary-box-btn"
                disabled={savingConfig}
              >
                <span>{savingConfig ? 'Menyimpan...' : 'Simpan'}</span>
              </button>
            </div>

            {configMsg && <div className="admin-notice-hint">{configMsg}</div>}
          </form>
        </section>

        <section className="admin-card">
          <div className="admin-card-title">
            <UserPlus size={15} style={{ color: 'var(--accent-coral)' }} />
            <span>Tambah User / Buat Token Baru</span>
          </div>

          <form className="admin-create-form" onSubmit={handleCreateUser}>
            <input
              type="text"
              className="memory-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Username penyewa (mis. budi)"
              disabled={!supabaseConfigured || creating}
            />

            <select
              className="setting-select"
              value={durationDays}
              onChange={(e) => setDurationDays(e.target.value)}
              disabled={!supabaseConfigured || creating}
            >
              <option value="7">7 Hari</option>
              <option value="30">30 Hari (1 Bulan)</option>
              <option value="90">90 Hari (3 Bulan)</option>
              <option value="365">365 Hari (1 Tahun)</option>
              <option value="lifetime">Tanpa Batas</option>
              <option value="custom">Pilih Tanggal...</option>
            </select>

            <input
              type="number"
              min="1"
              max="1000"
              className="memory-input"
              style={{ maxWidth: '130px', minWidth: '110px', flex: '0 0 auto' }}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              title="Batas prompt per hari"
              placeholder="50 / hari"
              disabled={!supabaseConfigured || creating}
            />

            <select
              className="setting-select"
              value={storageLimitMb}
              onChange={(e) => setStorageLimitMb(e.target.value)}
              title="Kapasitas Cache Storage (MB)"
              aria-label="Kapasitas Cache Storage"
              disabled={!supabaseConfigured || creating}
            >
              <option value="25">Cache 25 MB</option>
              <option value="50">Cache 50 MB</option>
              <option value="100">Cache 100 MB</option>
              <option value="250">Cache 250 MB</option>
              <option value="500">Cache 500 MB</option>
              <option value="1024">Cache 1 GB</option>
            </select>

            {durationDays === 'custom' && (
              <input
                type="date"
                className="memory-input"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                disabled={!supabaseConfigured || creating}
              />
            )}

            <button
              type="submit"
              className="primary-box-btn"
              disabled={!supabaseConfigured || !name.trim() || creating}
            >
              <UserPlus size={14} />
              <span>{creating ? 'Membuat...' : 'Buat Token'}</span>
            </button>
          </form>

          {error && (
            <div className="upload-error-hint" style={{ paddingTop: '10px', paddingBottom: 0 }}>
              {error}
            </div>
          )}
          {notice && (
            <div className="admin-notice-hint" style={{ paddingTop: '10px', paddingBottom: 0 }}>
              {notice}
            </div>
          )}

          {revealedToken && (
            <div className="admin-token-reveal">
              <div className="admin-token-reveal-head">
                <span>
                  Akun siap dipakai (salin sekarang, password token tidak ditampilkan lagi):
                </span>
              </div>
              <div className="admin-token-reveal-row">
                <code>
                  Username: {revealedToken.name} | Password: {revealedToken.token}
                </code>
                <button type="button" className="primary-box-btn" onClick={handleCopyToken}>
                  {copiedToken ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedToken ? 'Copied' : 'Copy Login'}</span>
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-list-header">
            <div className="admin-card-title" style={{ marginBottom: 0 }}>
              <span>Daftar Penyewa ({filteredUsers.length})</span>
            </div>
            <div className="admin-list-controls">
              <div className="admin-filter-pills" role="group" aria-label="Filter status penyewa">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'active', label: 'Active' },
                  { id: 'expiring', label: '≤3 Hari' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'suspended', label: 'Suspended' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`admin-filter-pill ${statusFilter === f.id ? 'active' : ''}`}
                    onClick={() => setStatusFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="sidebar-search-box" style={{ minWidth: '180px' }}>
                <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama..."
                />
              </div>
              <button
                type="button"
                className="admin-nav-btn"
                onClick={reloadUsers}
                disabled={!supabaseConfigured}
                title="Refresh users"
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="history-empty">
              {supabaseConfigured
                ? 'Belum ada penyewa. Buat token baru di atas.'
                : 'Menunggu konfigurasi Supabase.'}
            </div>
          ) : (
            <div className="admin-user-list">
              {filteredUsers.map((user) => {
                const status = !user.is_active
                  ? 'suspended'
                  : user.is_expired
                    ? 'expired'
                    : 'active';
                const isBusy = busyId === user.id;

                return (
                  <div key={user.id} className="admin-user-row">
                    <div className="admin-user-info">
                      <div className="admin-user-name-line">
                        <span className="admin-user-name">{user.name}</span>
                        <span className={`admin-status-badge ${status}`}>
                          {status === 'active'
                            ? 'Active'
                            : status === 'expired'
                              ? 'Expired'
                              : 'Suspended'}
                        </span>
                      </div>
                      <div className="admin-user-meta">
                        <code>{user.token_preview}</code>
                        <span>Exp: {formatDate(user.expires_at)} ({getRemainingLabel(user.expires_at)})</span>
                        <span>Hari ini: {user.prompts_used || 0}/{user.daily_limit || 50}</span>
                        <span>Cache: {user.storage_limit_mb || 100} MB</span>
                        <span>{user.chat_count || 0} chats</span>
                      </div>
                    </div>

                    <div className="admin-user-actions">
                      <select
                        className="admin-row-btn"
                        aria-label={`Daily prompt limit for ${user.name}`}
                        disabled={isBusy}
                        value={user.daily_limit || 50}
                        onChange={(e) =>
                          handlePatchUser(user.id, { daily_limit: Number(e.target.value) })
                        }
                        title="Ubah limit prompt harian"
                      >
                        <option value={30}>30/hari</option>
                        <option value={50}>50/hari</option>
                        <option value={100}>100/hari</option>
                        <option value={200}>200/hari</option>
                      </select>

                      <select
                        className="admin-row-btn"
                        aria-label={`Cache storage limit for ${user.name}`}
                        disabled={isBusy}
                        value={user.storage_limit_mb || 100}
                        onChange={(e) =>
                          handlePatchUser(user.id, {
                            storage_limit_mb: Number(e.target.value),
                          })
                        }
                        title="Ubah batas Cache Storage member"
                      >
                        <option value={25}>Cache 25 MB</option>
                        <option value={50}>Cache 50 MB</option>
                        <option value={100}>Cache 100 MB</option>
                        <option value={250}>Cache 250 MB</option>
                        <option value={500}>Cache 500 MB</option>
                        <option value={1024}>Cache 1 GB</option>
                      </select>
                      <button
                        type="button"
                        className="admin-row-btn"
                        disabled={isBusy}
                        onClick={() => handlePatchUser(user.id, { resetDailyUsage: true })}
                        title="Reset kuota prompt hari ini jadi 0"
                      >
                        <RefreshCw size={13} />
                        <span>Reset Kuota</span>
                      </button>

                      <button
                        type="button"
                        className="admin-row-btn"
                        disabled={isBusy}
                        onClick={() => handlePatchUser(user.id, { extendDays: 30 })}
                        title="Perpanjang 30 hari"
                      >
                        <CalendarPlus size={13} />
                        <span>+30d</span>
                      </button>

                      <button
                        type="button"
                        className="admin-row-btn"
                        disabled={isBusy}
                        onClick={() =>
                          handlePatchUser(user.id, { is_active: !user.is_active })
                        }
                        title={user.is_active ? 'Nonaktifkan sementara' : 'Aktifkan kembali'}
                      >
                        {user.is_active ? <Ban size={13} /> : <CheckCircle2 size={13} />}
                        <span>{user.is_active ? 'Suspend' : 'Activate'}</span>
                      </button>

                      <button
                        type="button"
                        className={`admin-row-btn ${user.single_session !== false ? 'active' : ''}`}
                        disabled={isBusy}
                        onClick={() =>
                          handlePatchUser(user.id, {
                            single_session: !(user.single_session !== false),
                          })
                        }
                        title={
                          user.single_session !== false
                            ? 'Anti-sharing aktif: hanya 1 perangkat aktif bersamaan (klik untuk multi device)'
                            : 'Multi device aktif (klik untuk kunci ke 1 device)'
                        }
                      >
                        <Smartphone size={13} />
                        <span>{user.single_session !== false ? '1 Device' : 'Multi Device'}</span>
                      </button>

                      <button
                        type="button"
                        className="admin-row-btn"
                        disabled={isBusy}
                        onClick={() => handlePatchUser(user.id, { forceLogout: true })}
                        title="Keluarkan paksa semua perangkat yang sedang login"
                      >
                        <ShieldAlert size={13} />
                        <span>Logout Paksa</span>
                      </button>

                      <button
                        type="button"
                        className="admin-row-btn"
                        disabled={isBusy}
                        onClick={() =>
                          handlePatchUser(user.id, { regenerateToken: true }, user.name)
                        }
                        title="Reset token baru"
                      >
                        <RefreshCw size={13} />
                        <span>Reset Token</span>
                      </button>

                      <button
                        type="button"
                        className="admin-row-btn danger"
                        disabled={isBusy}
                        onClick={() => handleDeleteUser(user.id, user.name)}
                        title="Hapus user"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
