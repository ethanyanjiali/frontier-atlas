// Best effort for pasted credentials. Never use this to authorize a source.
export function redact(text){
 return text.replace(/-----BEGIN [^-\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]*PRIVATE KEY-----|$)/gi,'[redacted]')
  .replace(/\b(?:sk-[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]+|AKIA[A-Z\d]{16})\b/g,'[redacted]')
  .replace(/\b(?:api[_ -]?key|password|secret|access[_ -]?token|authorization)["']?\s*[:=]\s*["']?(?:bearer\s+)?[^\s"',}]+/gi,'[redacted]')
  .replace(/\bbearer(?: token)?\s*:?\s+[a-z\d_.+\/=~-]{12,}/gi,'[redacted]');
}
