'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import AnthropicLogo from '@/components/AnthropicLogo';
import ThemeToggleButton from '@/components/ThemeToggleButton';

export default function LoginGate({ redirectPath = null }) {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = Boolean(username.trim() && password.trim());

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password: password.trim(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error || 'Username atau password salah');
        return;
      }

      if (redirectPath) {
        router.push(redirectPath);
        router.refresh();
      } else if (json?.role === 'admin') {
        router.push('/admin');
        router.refresh();
      } else {
        router.refresh();
      }
    } catch {
      setError('Failed to connect to server');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-shell">
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-brand-head" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <AnthropicLogo size={24} />
            <span className="sidebar-brand-name">Anthropic</span>
          </div>
          <ThemeToggleButton />
        </div>

        <p className="login-subtitle">
          Masuk menggunakan username dan password / token akses Anda.
        </p>

        <div className="setting-group">
          <label className="setting-label" htmlFor="login-username">
            Username
          </label>
          <input
            id="login-username"
            type="text"
            className="memory-input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Masukkan username..."
            autoComplete="username"
          />
        </div>

        <div className="setting-group">
          <label className="setting-label" htmlFor="login-password">
            Password / Token
          </label>
          <input
            id="login-password"
            type="password"
            className="memory-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan password atau token..."
            autoComplete="current-password"
          />
        </div>

        {error && (
          <div className="upload-error-hint" style={{ padding: 0 }}>
            {error}
          </div>
        )}

        <button
          type="submit"
          className="primary-box-btn"
          style={{ width: '100%', justifyContent: 'center', marginTop: '4px' }}
          disabled={!canSubmit || submitting}
        >
          {submitting ? 'Memeriksa...' : 'Login'}
        </button>
      </form>
    </div>
  );
}
