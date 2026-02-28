import { useState } from 'react';
import './YouTubeDownload.css';

const API = process.env.REACT_APP_API_URL || '';

export default function YouTubeDownload() {
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const parseUrls = (text) => {
    return text
      .split(/[\n,;\s]+/)
      .map((u) => u.trim())
      .filter((u) => /youtube\.com\/watch|youtu\.be\//.test(u));
  };

  const runFetch = async () => {
    const urls = parseUrls(urlInput);
    if (!urls.length) {
      setError('Enter at least one YouTube video URL (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...). One per line.');
      return;
    }
    setError('');
    setResult(null);
    setLoading(true);
    setProgress({ current: 0, total: urls.length });
    try {
      const res = await fetch(`${API}/api/youtube/fetch-by-url/stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || data.message || res.statusText);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split(/\n\n+/);
        buffer = events.pop() || '';
        for (const event of events) {
          const dataLine = event.split('\n').find((l) => l.startsWith('data: '));
          if (dataLine) {
            try {
              const data = JSON.parse(dataLine.slice(6).trim());
              if (data.current != null && data.total != null)
                setProgress({ current: data.current, total: data.total });
              if (data.videos) setResult({ videos: data.videos });
              if (data.message && data.message.toLowerCase().includes('error')) setError(data.message);
            } catch (_) {}
          }
        }
      }
      if (buffer) {
        const dataLine = buffer.split('\n').find((l) => l.startsWith('data: '));
        if (dataLine) {
          try {
            const data = JSON.parse(dataLine.slice(6).trim());
            if (data.videos) setResult({ videos: data.videos });
            if (data.message) setError(data.message);
          } catch (_) {}
        }
      }
    } catch (err) {
      setError(err.message || 'Fetch failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type === 'text/plain' || file.name.endsWith('.txt'))) {
      const reader = new FileReader();
      reader.onload = () => {
        setUrlInput(String(reader.result));
      };
      reader.readAsText(file);
      return;
    }
    const text = e.dataTransfer.getData('text');
    if (text && /youtube\.com|youtu\.be/.test(text)) {
      setUrlInput((prev) => (prev ? `${prev}\n${text}` : text));
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const downloadJson = () => {
    if (!result?.videos) return;
    const blob = new Blob([JSON.stringify({ videos: result.videos }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'channel_videos.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="youtube-download">
      <h2 className="youtube-download-title">YouTube video data</h2>
      <p className="youtube-download-desc">
        Paste or drop YouTube video URL(s) below — one per line. No API key required. Data includes title, description, transcript (if available), duration, and stats.
      </p>
      <div className="youtube-download-form">
        <textarea
          placeholder={'https://www.youtube.com/watch?v=VIDEO_ID\nhttps://youtu.be/VIDEO_ID\n(or drop a .txt file with URLs)'}
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          disabled={loading}
          className="youtube-download-textarea"
          rows={5}
        />
        <div className="youtube-download-row">
          <button type="button" onClick={runFetch} disabled={loading} className="youtube-download-btn">
            {loading ? 'Fetching…' : 'Fetch video data'}
          </button>
        </div>
        {loading && (
          <div className="youtube-download-progress-wrap">
            <div className="youtube-download-progress-bar">
              <div
                className="youtube-download-progress-fill"
                style={{ width: `${progress.total ? (progress.current / progress.total) * 100 : 0}%` }}
              />
            </div>
            <span className="youtube-download-progress-text">
              {progress.current}/{progress.total} videos processed
            </span>
          </div>
        )}
        {error && <p className="youtube-download-error">{error}</p>}
        {result?.videos?.length > 0 && (
          <div className="youtube-download-result">
            <p className="youtube-download-result-text">Fetched {result.videos.length} video(s).</p>
            <button type="button" onClick={downloadJson} className="youtube-download-json-btn">
              Download JSON file
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
