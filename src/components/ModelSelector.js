'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronDown, Check, Search, AlertTriangle } from 'lucide-react';
import { formatModelDisplayName } from '@/lib/modelSelection';

/**
 * Top-bar model selector controlled by parent selection state, with clean display names and search filter.
 */
export default function ModelSelector({
  initialData = null,
  selectedProvider,
  selectedModel,
  onSelectionChange,
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const wrapperRef = useRef(null);
  const selectedProviderRef = useRef(selectedProvider);
  const selectedModelRef = useRef(selectedModel);
  const onSelectionChangeRef = useRef(onSelectionChange);

  useEffect(() => {
    selectedProviderRef.current = selectedProvider;
    selectedModelRef.current = selectedModel;
  }, [selectedProvider, selectedModel]);

  useEffect(() => {
    onSelectionChangeRef.current = onSelectionChange;
  }, [onSelectionChange]);

  const applyModelsResponse = useCallback((json) => {
    setData(json);

    const providers = Object.keys(json.providers || {}).filter(
      (k) => json.providers[k].available
    );

    if (providers.length === 0) {
      onSelectionChangeRef.current?.({ provider: '', model: '' });
      return;
    }

    let currentProv = selectedProviderRef.current;
    if (!currentProv || !providers.includes(currentProv)) {
      currentProv = providers[0];
    }

    const availableModels = json.providers[currentProv]?.models || [];
    if (availableModels.length > 0) {
      const currentModel = selectedModelRef.current;
      const modelExists = availableModels.some((m) => m.id === currentModel);
      const nextModel = modelExists ? currentModel : availableModels[0].id;
      onSelectionChangeRef.current?.({ provider: currentProv, model: nextModel });
    } else {
      onSelectionChangeRef.current?.({ provider: currentProv, model: '' });
    }
  }, []);

  useEffect(() => {
    if (initialData) {
      return;
    }

    let cancelled = false;

    async function loadInitialModels() {
      try {
        const res = await fetch('/api/models', {
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) throw new Error('Model service temporarily unavailable');
        const json = await res.json();
        if (!cancelled) {
          applyModelsResponse(json);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.name === 'TimeoutError'
              ? 'Model service timed out'
              : 'Model service temporarily unavailable'
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadInitialModels();
    return () => {
      cancelled = true;
    };
  }, [initialData, applyModelsResponse]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const handleProviderSelect = (newProv) => {
    const models = data?.providers?.[newProv]?.models || [];
    const nextModel = models.length > 0 ? models[0].id : '';
    onSelectionChangeRef.current?.({ provider: newProv, model: nextModel });
  };

  const handleModelSelect = (newModel) => {
    setIsOpen(false);
    setSearchQuery('');
    onSelectionChangeRef.current?.({ provider: selectedProvider, model: newModel });
  };

  const availableProviders = data
    ? Object.entries(data.providers || {}).filter(([, info]) => info.available)
    : [];
  const currentProviderInfo =
    data && selectedProvider ? data.providers[selectedProvider] : null;
  const currentModelList = currentProviderInfo?.models || [];
  const selectedModelInfo = currentModelList.find((m) => m.id === selectedModel);
  const selectedLabel =
    selectedModelInfo?.name || formatModelDisplayName(selectedModel);

  const filteredModels = currentModelList.filter((m) =>
    (m.name || formatModelDisplayName(m.id))
      .toLowerCase()
      .includes(searchQuery.trim().toLowerCase())
  );

  const displayError = error || currentProviderInfo?.error;
  const hasModels = availableProviders.length > 0 && currentModelList.length > 0;

  return (
    <div className="model-selector-wrapper" ref={wrapperRef}>
      <button
        type="button"
        className="model-pill-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label="Select AI model"
      >
        <span className={`status-dot ${displayError || (!loading && !hasModels) ? 'error' : ''}`} />
        <span className="model-pill-label">
          {loading
            ? 'Loading models...'
            : selectedLabel || 'No models available'}
        </span>
        <ChevronDown size={14} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
      </button>

      {isOpen && (
        <div className="model-dropdown" role="listbox">
          {availableProviders.length > 1 && (
            <div className="model-dropdown-providers">
              {availableProviders.map(([key]) => (
                <button
                  key={key}
                  type="button"
                  className={`provider-tab ${selectedProvider === key ? 'active' : ''}`}
                  onClick={() => handleProviderSelect(key)}
                >
                  {key === 'openai' ? 'Standard' : key === 'anthropic' ? 'Anthropic' : key}
                </button>
              ))}
            </div>
          )}

          <div className="model-dropdown-search">
            <Search size={14} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter models..."
            />
          </div>

          <div className="model-dropdown-list">
            {loading ? (
              <div style={{ padding: '14px 10px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Loading models...
              </div>
            ) : filteredModels.length > 0 ? (
              filteredModels.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={`model-option-btn ${selectedModel === m.id ? 'active' : ''}`}
                  onClick={() => handleModelSelect(m.id)}
                >
                  <span className="model-option-name">
                    {m.name || formatModelDisplayName(m.id)}
                  </span>
                  {selectedModel === m.id && <Check size={14} style={{ flexShrink: 0 }} />}
                </button>
              ))
            ) : (
              <div style={{ padding: '14px 10px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {availableProviders.length === 0
                  ? 'No models currently available'
                  : 'No matching models'}
              </div>
            )}
          </div>

          <div className="model-dropdown-footer">
            <span>{currentModelList.length} models available</span>
          </div>
        </div>
      )}

      {displayError && !isOpen && (
        <div className="top-error-banner">
          <AlertTriangle size={13} />
          <span>{displayError}</span>
        </div>
      )}
    </div>
  );
}
