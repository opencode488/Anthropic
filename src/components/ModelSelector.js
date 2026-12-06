'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronDown, Check, Search, AlertTriangle } from 'lucide-react';
import {
  formatModelDisplayName,
  groupModelsByEffort,
  getModelDescription,
  MEMBER_MODEL_NAME,
} from '@/lib/modelSelection';

/**
 * Top-bar model selector controlled by parent selection state, with clean display names and search filter.
 */
export default function ModelSelector({
  initialData = null,
  selectedProvider,
  selectedModel,
  onSelectionChange,
  isMember = false,
}) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedBaseId, setExpandedBaseId] = useState(null);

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
    if (initialData || isMember) {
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
  }, [initialData, applyModelsResponse, isMember]);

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

  const handleModelSelect = (newModel, closeDropdown = true) => {
    if (closeDropdown) {
      setIsOpen(false);
      setSearchQuery('');
      setExpandedBaseId(null);
    }
    onSelectionChangeRef.current?.({ provider: selectedProvider, model: newModel });
  };

  const handleGroupClick = (group) => {
    if (!group.hasMultipleEfforts) {
      handleModelSelect(group.defaultModelId, true);
      return;
    }

    const activeVariant = group.variants.find((v) => v.id === selectedModel);
    if (!activeVariant) {
      handleModelSelect(group.defaultModelId, false);
    }
    setExpandedBaseId((prev) =>
      prev === group.baseId && activeVariant ? null : group.baseId
    );
  };

  const availableProviders = data
    ? Object.entries(data.providers || {}).filter(([, info]) => info.available)
    : [];
  const currentProviderInfo =
    data && selectedProvider ? data.providers[selectedProvider] : null;
  const currentModelList = currentProviderInfo?.models || [];
  const groupedModels = groupModelsByEffort(currentModelList);
  const selectedModelInfo = currentModelList.find((m) => m.id === selectedModel);
  const selectedLabel =
    selectedModelInfo?.name || formatModelDisplayName(selectedModel);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredGroups = groupedModels.filter(
    (g) =>
      g.baseName.toLowerCase().includes(normalizedSearch) ||
      g.variants.some((v) =>
        `${v.name || ''} ${v.tierLabel}`.toLowerCase().includes(normalizedSearch)
      )
  );

  const displayError = error || currentProviderInfo?.error;
  const hasModels = availableProviders.length > 0 && currentModelList.length > 0;

  if (isMember) {
    return (
      <div className="model-selector-wrapper">
        <div
          className="model-pill-btn model-pill-static"
          aria-label={`Model aktif: ${MEMBER_MODEL_NAME}`}
        >
          <span className="status-dot" />
          <span className="model-pill-label">{MEMBER_MODEL_NAME}</span>
        </div>
      </div>
    );
  }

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
            ) : filteredGroups.length > 0 ? (
              filteredGroups.map((group) => {
                const activeVariant = group.variants.find((v) => v.id === selectedModel);
                const isGroupActive = Boolean(activeVariant);
                const showEfforts =
                  group.hasMultipleEfforts &&
                  (isGroupActive || expandedBaseId === group.baseId);

                return (
                  <div key={group.baseId} className="model-group-item">
                    <button
                      type="button"
                      className={`model-option-btn ${isGroupActive ? 'active' : ''}`}
                      onClick={() => handleGroupClick(group)}
                    >
                      <div className="model-option-text">
                        <span className="model-option-name">{group.baseName}</span>
                        <span className="model-option-desc">
                          {getModelDescription(group.baseId)}
                        </span>
                      </div>
                      <span className="model-option-meta">
                        {group.hasMultipleEfforts && (
                          <span className="model-effort-badge">
                            {activeVariant ? activeVariant.tierLabel : `${group.variants.length} level`}
                          </span>
                        )}
                        {isGroupActive && <Check size={14} style={{ flexShrink: 0 }} />}
                      </span>
                    </button>

                    {showEfforts && (
                      <div className="model-effort-row" role="group" aria-label={`${group.baseName} level`}>
                        {group.variants.map((variant) => (
                          <button
                            key={variant.id}
                            type="button"
                            className={`model-effort-chip ${
                              selectedModel === variant.id ? 'active' : ''
                            }`}
                            onClick={() => handleModelSelect(variant.id, true)}
                          >
                            {variant.tierLabel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div style={{ padding: '14px 10px', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {availableProviders.length === 0
                  ? 'No models currently available'
                  : 'No matching models'}
              </div>
            )}
          </div>

          <div className="model-dropdown-footer">
            <span>{groupedModels.length} models available</span>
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
