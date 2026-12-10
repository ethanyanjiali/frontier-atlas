// Classify bounded native diagnostics without exposing session text, paths or credentials.
export function claudeReportError(result){
 const text=(String(result.stderr||'')+'\n'+String(result.stdout||'')).slice(0,65536);
 if(/rate.?limit|usage limit|hit your limit|too many requests|429/i.test(text))return 'Claude Code is temporarily rate-limited. Try the progress check again after your usage limit resets.';
 if(/overloaded|529|service unavailable|503/i.test(text))return 'Claude Code is temporarily unavailable. Retry the progress check in a few minutes.';
 if(/not logged in|authentication|unauthorized|invalid.*(?:token|credential)|login required|401/i.test(text))return 'Claude Code needs sign-in. Open the connected client, sign in, then retry the progress check.';
 if(/no conversation found|session (?:not found|does not exist)|could not find.*session/i.test(text))return 'Claude Code could not find the connected conversation on this Mac. Open that session in Claude Code, then retry.';
 if(/unknown option|unrecognized option|unexpected argument/i.test(text))return 'This Claude Code version does not support the isolated progress-check options. Update the selected client and retry.';
 if(/context.*(?:exceed|too (?:long|large))|prompt is too long/i.test(text))return 'This Claude Code conversation exceeds its current context limit. Compact it in the connected client, then retry.';
 return 'Claude Code could not complete the progress check. The connected session and previous timeline were kept. Open Claude Code to check its availability, then retry.';
}
