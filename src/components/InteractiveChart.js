'use client';

import React, { useState, useMemo, useRef } from 'react';
import { BarChart3, LineChart as LineIcon, PieChart as PieIcon, Download, PanelRightOpen } from 'lucide-react';

const PALETTE = ['#d97757', '#4f7cac', '#2f9e73', '#d9a441', '#8b5cf6', '#e05a6d'];

function parseNumericValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? '')
    .replace(/Rp\.?\s*/gi, '')
    .replace(/%/g, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return null;
  // Handle Indonesian thousand separators like 1.500.000
  const normalized =
    /^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)
      ? cleaned.replace(/\./g, '').replace(',', '.')
      : /^-?\d+(?:,\d{1,2})$/.test(cleaned)
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,/g, '');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function formatCompact(val) {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val) >= 1_000_000_000) return `${(val / 1_000_000_000).toFixed(1)}B`;
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

/**
 * Parse Markdown table into InteractiveChart spec when at least 1 numeric column exists.
 */
export function tableToChartSpec(headers = [], rows = [], title = 'Visualisasi Tabel') {
  if (!Array.isArray(headers) || headers.length < 2 || !Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  const numericColIndices = [];
  for (let col = 1; col < headers.length; col += 1) {
    const validCount = rows.filter((r) => parseNumericValue(r[col]) !== null).length;
    if (validCount >= Math.max(1, Math.floor(rows.length * 0.5))) {
      numericColIndices.push(col);
    }
  }
  if (numericColIndices.length === 0) return null;

  const limitedRows = rows.slice(0, 24);
  const labels = limitedRows.map((r, idx) => String(r[0] || `Item ${idx + 1}`).slice(0, 28));
  const datasets = numericColIndices.slice(0, 4).map((colIdx) => ({
    label: String(headers[colIdx] || `Series ${colIdx}`),
    data: limitedRows.map((r) => parseNumericValue(r[colIdx]) ?? 0),
  }));

  return {
    type: 'bar',
    title,
    labels,
    datasets,
  };
}

export function parseChartJsonSpec(raw) {
  try {
    const parsed = JSON.parse(String(raw || '').trim());
    if (!parsed || typeof parsed !== 'object') return null;
    const type = ['bar', 'line', 'pie'].includes(String(parsed.type).toLowerCase())
      ? String(parsed.type).toLowerCase()
      : 'bar';

    if (Array.isArray(parsed.labels) && Array.isArray(parsed.datasets)) {
      return {
        type,
        title: String(parsed.title || 'Grafik Data'),
        labels: parsed.labels.map((l) => String(l ?? '')),
        datasets: parsed.datasets
          .filter((ds) => Array.isArray(ds?.data))
          .map((ds, i) => ({
            label: String(ds.label || `Data ${i + 1}`),
            data: ds.data.map((v) => parseNumericValue(v) ?? 0),
          })),
      };
    }

    if (Array.isArray(parsed.data)) {
      return {
        type,
        title: String(parsed.title || 'Grafik Data'),
        labels: parsed.data.map((d, i) => String(d?.label || d?.name || `Item ${i + 1}`)),
        datasets: [
          {
            label: String(parsed.seriesLabel || 'Nilai'),
            data: parsed.data.map((d) => parseNumericValue(d?.value ?? d?.y ?? d) ?? 0),
          },
        ],
      };
    }
    return null;
  } catch {
    return null;
  }
}

export default function InteractiveChart({
  spec,
  compact = false,
  onOpenWorkspace = null,
}) {
  const [chartType, setChartType] = useState(spec?.type || 'bar');
  const [hoverInfo, setHoverInfo] = useState('');
  const svgRef = useRef(null);

  const normalized = useMemo(() => {
    const labels = spec?.labels || [];
    const datasets = (spec?.datasets || []).filter((d) => d.data?.length > 0);
    const maxVal = Math.max(
      1,
      ...datasets.flatMap((ds) => ds.data.map((v) => Math.max(0, Number(v) || 0)))
    );
    return {
      title: spec?.title || 'Grafik Data',
      labels,
      datasets,
      maxVal,
    };
  }, [spec]);

  if (!normalized.labels.length || !normalized.datasets.length) {
    return null;
  }

  const handleDownloadPng = () => {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 600;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${(normalized.title || 'chart').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    img.src = url;
  };

  const W = 640;
  const H = compact ? 250 : 290;
  const padL = 52;
  const padR = 20;
  const padT = 22;
  const padB = 56;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const count = normalized.labels.length;
  const gridTicks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="md-chart-card">
      <div className="md-chart-header">
        <div className="md-chart-title-wrap">
          <span className="md-chart-title">{normalized.title}</span>
          {hoverInfo && <span className="md-chart-hover">{hoverInfo}</span>}
        </div>
        <div className="md-chart-controls">
          <button
            type="button"
            className={`md-chart-type-btn ${chartType === 'bar' ? 'active' : ''}`}
            onClick={() => setChartType('bar')}
            title="Grafik Batang"
          >
            <BarChart3 size={13} />
          </button>
          <button
            type="button"
            className={`md-chart-type-btn ${chartType === 'line' ? 'active' : ''}`}
            onClick={() => setChartType('line')}
            title="Grafik Garis"
          >
            <LineIcon size={13} />
          </button>
          <button
            type="button"
            className={`md-chart-type-btn ${chartType === 'pie' ? 'active' : ''}`}
            onClick={() => setChartType('pie')}
            title="Diagram Lingkaran"
          >
            <PieIcon size={13} />
          </button>
          <button
            type="button"
            className="md-chart-type-btn"
            onClick={handleDownloadPng}
            title="Simpan grafik sebagai PNG"
          >
            <Download size={13} />
          </button>
          {onOpenWorkspace && (
            <button
              type="button"
              className="md-chart-type-btn"
              onClick={onOpenWorkspace}
              title="Buka grafik di Ruang Kerja"
            >
              <PanelRightOpen size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="md-chart-svg-wrap">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="md-chart-svg"
          role="img"
          aria-label={normalized.title}
        >
          {chartType === 'pie' ? (
            (() => {
              const firstDs = normalized.datasets[0];
              const values = firstDs.data.map((v) => Math.max(0, Number(v) || 0));
              const total = values.reduce((a, b) => a + b, 0) || 1;
              const cx = 180;
              const cy = H / 2;
              const r = Math.min(95, H / 2 - 20);
              let angle = -Math.PI / 2;

              return (
                <g>
                  {values.map((val, idx) => {
                    const sliceAngle = (val / total) * Math.PI * 2;
                    const x1 = cx + r * Math.cos(angle);
                    const y1 = cy + r * Math.sin(angle);
                    const endAngle = angle + sliceAngle;
                    const x2 = cx + r * Math.cos(endAngle);
                    const y2 = cy + r * Math.sin(endAngle);
                    const largeArc = sliceAngle > Math.PI ? 1 : 0;
                    const d =
                      values.length === 1 || val === total
                        ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                        : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                    angle = endAngle;
                    const pct = ((val / total) * 100).toFixed(1);
                    const label = normalized.labels[idx] || `#${idx + 1}`;
                    return (
                      <path
                        key={idx}
                        d={d}
                        fill={PALETTE[idx % PALETTE.length]}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                        onMouseEnter={() => setHoverInfo(`${label}: ${val.toLocaleString('id-ID')} (${pct}%)`)}
                        onMouseLeave={() => setHoverInfo('')}
                      />
                    );
                  })}
                  <circle cx={cx} cy={cy} r={r * 0.44} fill="var(--bg-surface, #ffffff)" />
                  <g transform={`translate(320, ${padT + 8})`}>
                    {normalized.labels.slice(0, 8).map((label, idx) => {
                      const val = values[idx] || 0;
                      const pct = ((val / total) * 100).toFixed(1);
                      return (
                        <g key={idx} transform={`translate(0, ${idx * 24})`}>
                          <rect
                            width="11"
                            height="11"
                            rx="3"
                            fill={PALETTE[idx % PALETTE.length]}
                          />
                          <text
                            x="18"
                            y="10"
                            fontSize="11.5"
                            fill="currentColor"
                          >
                            {label.slice(0, 22)} · {formatCompact(val)} ({pct}%)
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </g>
              );
            })()
          ) : (
            <g>
              {gridTicks.map((ratio) => {
                const y = padT + plotH * (1 - ratio);
                const val = normalized.maxVal * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="currentColor"
                      strokeOpacity="0.12"
                      strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10.5"
                      fill="currentColor"
                      opacity="0.65"
                    >
                      {formatCompact(val)}
                    </text>
                  </g>
                );
              })}

              {chartType === 'bar' &&
                normalized.labels.map((label, idx) => {
                  const groupW = plotW / Math.max(1, count);
                  const dsCount = normalized.datasets.length;
                  const barW = Math.max(6, Math.min(34, (groupW * 0.7) / dsCount));
                  const groupLeft = padL + idx * groupW + (groupW - barW * dsCount) / 2;

                  return (
                    <g key={idx}>
                      {normalized.datasets.map((ds, dsi) => {
                        const val = Math.max(0, Number(ds.data[idx]) || 0);
                        const h = (val / normalized.maxVal) * plotH;
                        const x = groupLeft + dsi * barW;
                        const y = padT + plotH - h;
                        return (
                          <rect
                            key={dsi}
                            x={x}
                            y={y}
                            width={Math.max(4, barW - 2)}
                            height={Math.max(1, h)}
                            rx="3"
                            fill={PALETTE[dsi % PALETTE.length]}
                            onMouseEnter={() =>
                              setHoverInfo(`${label} · ${ds.label}: ${val.toLocaleString('id-ID')}`)
                            }
                            onMouseLeave={() => setHoverInfo('')}
                          />
                        );
                      })}
                      {(count <= 12 || idx % Math.ceil(count / 8) === 0) && (
                        <text
                          x={padL + idx * groupW + groupW / 2}
                          y={padT + plotH + 18}
                          textAnchor="middle"
                          fontSize="10.5"
                          fill="currentColor"
                          opacity="0.72"
                        >
                          {label.slice(0, count > 8 ? 8 : 14)}
                        </text>
                      )}
                    </g>
                  );
                })}

              {chartType === 'line' &&
                normalized.datasets.map((ds, dsi) => {
                  const stepX = count > 1 ? plotW / (count - 1) : 0;
                  const pts = normalized.labels.map((_, idx) => {
                    const val = Math.max(0, Number(ds.data[idx]) || 0);
                    const x = count > 1 ? padL + idx * stepX : padL + plotW / 2;
                    const y = padT + plotH - (val / normalized.maxVal) * plotH;
                    return { x, y, val, label: normalized.labels[idx] };
                  });
                  const pathD = pts
                    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                    .join(' ');
                  const color = PALETTE[dsi % PALETTE.length];

                  return (
                    <g key={dsi}>
                      <path
                        d={pathD}
                        fill="none"
                        stroke={color}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {pts.map((p, i) => (
                        <g key={i}>
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r="4"
                            fill={color}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                            onMouseEnter={() =>
                              setHoverInfo(
                                `${p.label} · ${ds.label}: ${p.val.toLocaleString('id-ID')}`
                              )
                            }
                            onMouseLeave={() => setHoverInfo('')}
                          />
                          {dsi === 0 && (count <= 12 || i % Math.ceil(count / 8) === 0) && (
                            <text
                              x={p.x}
                              y={padT + plotH + 18}
                              textAnchor="middle"
                              fontSize="10.5"
                              fill="currentColor"
                              opacity="0.72"
                            >
                              {p.label.slice(0, count > 8 ? 8 : 14)}
                            </text>
                          )}
                        </g>
                      ))}
                    </g>
                  );
                })}
            </g>
          )}
        </svg>
      </div>

      {chartType !== 'pie' && normalized.datasets.length > 1 && (
        <div className="md-chart-legend">
          {normalized.datasets.map((ds, i) => (
            <span key={i} className="md-chart-legend-item">
              <span
                className="md-chart-legend-dot"
                style={{ backgroundColor: PALETTE[i % PALETTE.length] }}
              />
              {ds.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

