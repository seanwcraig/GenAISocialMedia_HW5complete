import { useState, useRef } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

export default function MetricVsTimeChart({ data = [], metric = 'view_count' }) {
  const [enlarged, setEnlarged] = useState(false);
  const containerRef = useRef(null);

  if (!data?.length) return null;

  const chart = (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 24 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
        <XAxis
          dataKey="date"
          tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 11 }}
          axisLine={{ stroke: 'rgba(255,255,255,0.12)' }}
          tickLine={false}
          tickFormatter={(v) => (v && v.length > 10 ? v.slice(0, 10) : v)}
        />
        <YAxis
          tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          width={55}
        />
        <Tooltip
          contentStyle={{
            background: 'rgba(15,15,35,0.92)',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10,
            color: '#e2e8f0',
          }}
          formatter={(val) => [val?.toLocale?.() ?? val, metric]}
        />
        <Line type="monotone" dataKey={metric} stroke="rgba(129,140,248,0.9)" strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </ResponsiveContainer>
  );

  const handleDownload = () => {
    const el = containerRef.current?.querySelector('svg');
    if (el) {
      const svg = el.outerHTML;
      const blob = new Blob([svg], { type: 'image/svg+xml' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `metric_vs_time_${metric}.svg`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="metric-vs-time-chart-wrap">
      <p className="metric-vs-time-label">{metric} vs time</p>
      <div className="metric-vs-time-chart" ref={containerRef}>
        {chart}
      </div>
      <div className="metric-vs-time-actions">
        <button type="button" className="chart-enlarge-btn" onClick={() => setEnlarged(true)}>
          Enlarge
        </button>
        <button type="button" className="chart-download-btn" onClick={handleDownload}>
          Download SVG
        </button>
      </div>
      {enlarged && (
        <div className="chart-modal-overlay" onClick={() => setEnlarged(false)} role="presentation">
          <div className="chart-modal" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="chart-modal-close" onClick={() => setEnlarged(false)}>
              ×
            </button>
            <div style={{ width: '90vw', maxWidth: 800, height: 400 }}>{chart}</div>
            <button type="button" className="chart-download-btn" onClick={handleDownload}>
              Download SVG
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
