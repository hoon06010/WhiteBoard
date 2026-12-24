import katex from 'katex'

export function renderKatexHtml(latex: string, displayMode = true): string {
  const cleaned = latex.trim()
  if (!cleaned) return ''
  try {
    return katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    })
  } catch {
    return `<code class="font-mono-code text-xs">${escapeHtml(cleaned)}</code>`
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
