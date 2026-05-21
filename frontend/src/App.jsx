// frontend/src/App.jsx
import { useState } from 'react';
import LlmSelector from './components/LlmSelector.jsx';
import SvgPreview from './components/SvgPreview.jsx';
import DownloadButton from './components/DownloadButton.jsx';

const EXAMPLES = [
  {
    label: 'AI DevOps Lifecycle',
    prompt: 'Create an AI-augmented DevOps lifecycle diagram showing 8 stages: Plan, Code, Build, Test, Release, Deploy, Operate, Monitor. For each stage show an AI Copilot assistance action on the left and an Autonomous Agent action on the right. Include a feedback loop from Monitor back to Plan.'
  },
  {
    label: 'Cloud Migration Strategy',
    prompt: 'Create an enterprise cloud migration strategy diagram showing 5 phases: Assess, Plan, Migrate, Optimise, Govern. Include workstream lanes for Infrastructure, Applications, Security, and People & Process.'
  },
  {
    label: 'AI Governance Framework',
    prompt: 'Create an AI governance framework infographic for a financial services organisation. Show layers: Data Foundation, Model Development, Risk & Compliance, Deployment, and Monitoring. Include human oversight gates at key control points.'
  }
];

export default function App() {
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState('claude');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);  // { ast, svg }
  const [error, setError] = useState('');
  const [log, setLog] = useState('');

  async function generate() {
    if (!prompt.trim()) return;
    setLoading(true);
    setError('');
    setResult(null);
    setLog(`Sending to ${provider}…`);

    try {
      const res = await fetch('/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), provider })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? 'Generation failed');

      setResult({ ast: data.ast, svg: data.svg });
      setLog(`Generated ${data.ast.elements.length} elements via ${data.provider}`);
    } catch (err) {
      setError(err.message);
      setLog('');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Enterprise Infographic Platform</h1>
        <p className="app-subtitle">
          AI → Semantic AST → Deterministic Renderer → Native Editable PPTX
        </p>
      </header>

      <main className="app-main">
        <section className="input-panel">
          <LlmSelector value={provider} onChange={setProvider} disabled={loading} />

          <div className="field">
            <label className="field-label">Business Intent</label>
            <textarea
              className="prompt-input"
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              placeholder="Describe the enterprise diagram you need…&#10;&#10;Example: Create an AI-augmented DevOps lifecycle diagram showing Plan, Code, Build, Test, Release, Deploy, Operate, Monitor stages with AI Copilot and Autonomous Agent actions at each step."
              rows={6}
            />
          </div>

          <div className="examples">
            <span className="field-label">Examples:</span>
            {EXAMPLES.map(ex => (
              <button
                key={ex.label}
                className="btn-example"
                onClick={() => setPrompt(ex.prompt)}
                disabled={loading}
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="actions">
            <button
              className="btn-generate"
              onClick={generate}
              disabled={loading || !prompt.trim()}
            >
              {loading ? (
                <><span className="spinner" /> Generating…</>
              ) : (
                '✦ Generate Diagram'
              )}
            </button>

            {result && (
              <DownloadButton ast={result.ast} disabled={loading} />
            )}
          </div>

          {log && <p className="log-text">{log}</p>}
          {error && <p className="error-text">⚠ {error}</p>}
        </section>

        {result && (
          <section className="output-panel">
            <SvgPreview svg={result.svg} />
          </section>
        )}
      </main>
    </div>
  );
}
