// A stable feature contract. Transport-specific model names, secrets and SDK options never belong here.
export const featureContracts=Object.freeze({
 'projects.progress-question':{role:'generation',modelClass:'economy',output:'question; status-only question for the exact linked agent session'},
 'projects.progress-summary':{role:'generation',modelClass:'economy',output:'summary, delta, hasChanges, blockers, nextStep; current state and significant changes grounded in the actual agent-session reply'},
 'planning.priorityLinks':{role:'conversation',output:'taskIds; advisory matching of supplied active tasks to a priority'},
 'planning.closure':{role:'conversation',output:'summary, situation, note, readUrls; closed-task outcome grounded in supplied links'},
 'planning.turn':{role:'conversation',output:'answer or Planning application tool request; graph-scoped planning with provider-native source access'},
 'artifact.enrich':{role:'generation',modelClass:'economy',output:'title, summary, eventDate'},
 'artifact.suggest-topics':{role:'generation',modelClass:'economy',output:'suggestions[] with node id and reason'},
 'artifact.find-podcast-transcript':{role:'conversation',output:'podcast boolean and candidate transcript URLs for the exact episode'},
 'artifact.verify-podcast-transcript':{role:'generation',output:'sameEpisode, transcript, complete, publicAccess, reason; compare complete fetched evidence without browsing'},
 'artifact.research-date':{role:'conversation',modelClass:'economy',output:'value, basis, evidence, sourceUrl; requires observed web activity'},
 'study.images':{role:'generation',output:'placements[]; contextual source-image anchors, unmatched images remain separate'},
 'study.structure':{role:'generation',output:'section labels and start boundaries (Atlas derives ends), or labels for fixed source sections; all source preserved'},
 'dashboard.icon':{role:'generation',modelClass:'economy',output:'icon key from the supplied dashboard icon enum'},
 'dashboard.routine':{role:'conversation',output:'headline, text, html, sources, fetchPlan; tile discussion or refresh over saved evidence'},
 'study.turn':{role:'conversation',output:'text, html, title, height; contextual annotation with optional visual'},
 'import.title':{role:'generation',modelClass:'economy',output:'title; concise draft title from extracted text'},
 'import.extract':{role:'generation',modelClass:'economy',output:'text; faithful per-page image transcription'},
 'import.cleanup':{role:'generation',modelClass:'main',output:'text and summary: complete cleaned combined import draft, glossary guided'},
 'import.correct':{role:'generation',modelClass:'economy',output:'changes: exact before/after glossary spelling suggestions'},
 'journal.title':{role:'generation',modelClass:'economy',output:'title'},
 'discussion.title':{role:'generation',modelClass:'economy',output:'title'},
 'discussion.turn':{role:'conversation',output:'kind, text, tool, arguments (JSON string)'},
 'graph.icon':{role:'generation',modelClass:'economy',output:'icon key constrained by request enum'},
 'understanding.revise':{role:'conversation',output:'action, sourceType, id, markdown, summary'},
 'understanding.diagram':{role:'generation',output:'format, title, html, height'}
});
export function assertFeatureRole(purpose,role){if(purpose&&(!featureContracts[purpose]||featureContracts[purpose].role!==role))throw Error('LLM feature requested the wrong service role.');}
