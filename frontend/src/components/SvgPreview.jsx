// frontend/src/components/SvgPreview.jsx
export default function SvgPreview({ svg }) {
  if (!svg) return null;

  return (
    <div className="svg-preview">
      <div className="preview-header">
        <span className="preview-label">Live Preview</span>
        <button
          className="btn-sm"
          onClick={() => {
            const blob = new Blob([svg], { type: 'image/svg+xml' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'infographic.svg';
            a.click();
            URL.revokeObjectURL(url);
          }}
        >
          Download SVG
        </button>
      </div>
      <div
        className="svg-container"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
}
