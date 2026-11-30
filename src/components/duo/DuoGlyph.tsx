/**
 * Identidad de Duo Mode: une los glifos neutrales de Duovra para cada agente (el indicador «›» de
 * Claude Code y la llave «}» de Codex) con un enlace en el color de acento. No usa logotipos de
 * Anthropic ni de OpenAI (ver AgentGlyph y THIRD_PARTY_NOTICES.md).
 */
export function DuoGlyph({ size = 16, active = false, className = '' }: { size?: number; active?: boolean; className?: string }) {
  return (
    <svg className={`duo-glyph ${className}`} data-active={active || undefined} viewBox="0 0 24 24" width={size} height={size}
      fill="none" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path className="duo-glyph-claude" d="M3.5 7.5 7.6 12l-4.1 4.5" />
      <path className="duo-glyph-codex" d="M16.6 5.2c1.9 0 2.4.9 2.4 2.4v1.9c0 1.2.6 1.9 1.8 2.5-1.2.6-1.8 1.3-1.8 2.5v1.9c0 1.5-.5 2.4-2.4 2.4" />
      <path className="duo-glyph-link" d="M10.4 12h3.4" />
      <circle className="duo-glyph-node" cx="12.1" cy="12" r="1.25" />
    </svg>
  );
}
