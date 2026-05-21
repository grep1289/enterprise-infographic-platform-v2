// frontend/src/components/LlmSelector.jsx
export default function LlmSelector({ value, onChange, disabled }) {
  const providers = [
    { id: 'claude',  label: 'Claude (Anthropic)', recommended: true },
    { id: 'openai',  label: 'GPT-4o (OpenAI)' },
    { id: 'azure',   label: 'Azure OpenAI' },
    { id: 'ollama',  label: 'Ollama (Local)' }
  ];

  return (
    <div className="llm-selector">
      <label className="field-label">LLM Provider</label>
      <div className="provider-grid">
        {providers.map(p => (
          <button
            key={p.id}
            className={`provider-btn ${value === p.id ? 'active' : ''}`}
            onClick={() => onChange(p.id)}
            disabled={disabled}
          >
            {p.label}
            {p.recommended && <span className="badge">Recommended</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
