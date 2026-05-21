// frontend/src/components/DownloadButton.jsx
import { useState } from 'react';

export default function DownloadButton({ ast, disabled }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleDownload() {
    if (!ast) return;
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ast })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Export failed');

      // Decode base64 → Blob → download
      const binary = atob(data.pptx);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${ast.canvas?.title?.replace(/\s+/g, '-') ?? 'infographic'}.pptx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        className="btn-primary"
        onClick={handleDownload}
        disabled={disabled || !ast || loading}
      >
        {loading ? 'Generating PPTX…' : '⬇ Download Editable PPTX'}
      </button>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
