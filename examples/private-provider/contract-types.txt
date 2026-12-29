/** Atlas provider API v1: feature modules depend on this service, never a vendor SDK. */
export type Purpose = 'memory.investigate' | 'memory.rank' | 'memory.reconcile' | 'memory.consolidate' | 'projects.progress-question' | 'projects.progress-summary' | 'projects.final-analysis' | 'planning.closure' | 'planning.turn' | 'planning.priorityLinks' | 'import.title' | 'import.extract' | 'import.cleanup' | 'import.correct' | 'dashboard.table-plan' | 'dashboard.table-data' | 'dashboard.research-plan' | 'dashboard.research' | 'dashboard.render' | 'dashboard.icon' | 'dashboard.routine' | 'study.images' | 'study.structure' | 'study.turn' | 'artifact.enrich' | 'artifact.short-summaries' | 'artifact.read-images' | 'artifact.capture-recovery' | 'artifact.suggest-topics' | 'artifact.research-date' | 'artifact.find-podcast-transcript' | 'artifact.verify-podcast-transcript' | 'journal.title' | 'discussion.title' | 'discussion.turn' | 'graph.icon' | 'understanding.revise' | 'understanding.diagram';
export interface Model { id:string; label?:string; efforts?:string[]; contextWindow?:number; costTier?:'economy' }
export interface Activity { id:string; tool:'web_search'|'open_page'|'internal_search'|'internal_read'; status:'running'|'complete'; query?:string; url?:string; sources?:{title:string;url:string}[] }
export interface AgentPolicy { webSearch:boolean; internalTools:boolean; toolAccess:'all-available'|'none'; instructions:string }
export interface FollowUp { id:string; text:string; images?:string[]; intent?:string; items?:unknown[]; pills?:unknown[]; bindings?:Record<string,string>; insert?:boolean }
export interface Request { signal?:AbortSignal; getFollowUps?:()=>Promise<FollowUp[]>; acknowledgeFollowUps?:(ids:string[])=>Promise<unknown>; agentPolicy?:AgentPolicy; purpose?:Purpose; instructions:string; input:string; model?:string; modelClass?:'economy'; reasoningEffort?:string; images?:string[]; jsonSchema?:Record<string,unknown>; maxOutputTokens?:number; onActivity?:(activity:Activity)=>Promise<void>|void }
export interface Config {provider:string;model:string;economyModel?:string;apiKey?:string;baseUrl?:string;settings:Record<string,string>;credentials:Record<string,string>}
export interface Result {text:string;model:string;provider:string;reasoningEffort?:string;usage?:unknown}
export interface Adapter {models(config:Config):Promise<Model[]>|Model[];available?(config:Config):Promise<boolean>|boolean;requiresKey?:boolean;defaultEffort?:string;generateText(config:Config,request:Request):Promise<Result>}
export interface Plugin {createProvider(host:{apiVersion:1}):Promise<ProviderAdapters>|ProviderAdapters}
export interface ModelService {models():Promise<{provider:string;configuredOnly?:boolean;defaultModel:string;economyModel:string;defaultEffort:string;models:Model[];capabilities:{webSearch:boolean}}>;status():Promise<{configured:boolean;provider:string;model:string}>;generateText(request:Request):Promise<Result>}

/** Optional third createProvider result. Manifest capture.hosts lists exact hosts. */
export interface SourcePerson {name?:string;email?:string}
export interface SourceComment {text:string;author?:string|SourcePerson;authorEmail?:string;createdAt?:string;resolved?:boolean;replies?:SourceComment[]}
export interface CaptureResult {title:string;text:string;mimeType:'text/markdown'|'text/plain'|'text/html';metadata?:{resourceType?:'post'|'document';documentId?:string;author?:string;authorEmail?:string;authors?:SourcePerson[];owners?:SourcePerson[];contributors?:SourcePerson[];lastModifiedBy?:SourcePerson;createdAt?:string;modifiedAt?:string;publishedAt?:string};comments?:SourceComment[];coverage?:string}
export interface CaptureAdapter { fetch(config:Config,request:{url:string;maxBytes:number;signal:AbortSignal}):Promise<CaptureResult> }
export interface SourcePlugin {createPlugin(host:{apiVersion:1}):{capture:CaptureAdapter}|Promise<{capture:CaptureAdapter}>}
export interface ProviderAdapters {generation:Adapter;conversation:Adapter;capture?:CaptureAdapter;agent?:ProjectAgent}

/** Optional provider.json/plugin.json field; does not alter model adapters. */
export interface AgentLauncher {protocol:'codex'|'claude-code'|'grok'|'antigravity';executable:string;args?:string[];auth?:'chatgpt'|'native';modelProvider?:string}

export type ProjectAgentManifest = AgentLauncher | {protocol:'custom'};
export interface ProjectAgentConfig {settings:Record<string,string>; credentials:Record<string,string>}
export interface ProjectAgentRequest {directory:string; signal:AbortSignal}
export interface ProjectSessionRequest extends ProjectAgentRequest {sessionId:string}
export interface ProjectAgent {
 createSession(config:ProjectAgentConfig, request:ProjectAgentRequest & {name:string}):Promise<{sessionId:string}|ProjectAgentFailure>;
 terminalSession?(config:ProjectAgentConfig, request:ProjectSessionRequest & {contextFile:string;fresh:boolean;handoff:boolean}):Promise<{sessionId:string;directory:string;interactive:true;executable:string;args:string[]}|ProjectAgentFailure>;
 terminalStatus?(config:ProjectAgentConfig, request:ProjectSessionRequest):Promise<{sessionId:string;directory:string;running:boolean;tty?:string}|ProjectAgentFailure>;
 inspectSession?(config:ProjectAgentConfig, request:{sessionId:string;signal:AbortSignal}):Promise<{sessionId:string;verified:true;identity:string;title?:string;cwd?:string}|ProjectAgentFailure>;
 searchSessions?(config:ProjectAgentConfig, request:{query:string;signal:AbortSignal}):Promise<Array<{sessionId:string;title?:string;updated?:string}>|ProjectAgentFailure>;
 readMemory?(config:ProjectAgentConfig, request:ProjectSessionRequest):Promise<{sessionId:string;updatedAt:string;complete:true;messages:Array<{role:'user'|'assistant';text:string;at?:string}>}>;
 consultMemory?(config:ProjectAgentConfig, request:ProjectSessionRequest & {question:string}):Promise<{sessionId:string;isolated:true;text:string}>;
 checkProgress?(config:ProjectAgentConfig, request:ProjectSessionRequest & {question:string}):Promise<{sessionId:string;text:string}>;
}
export type ProjectAgentFailure={error:'auth'|'bridge'|'executable'|'resume'|'unsupported'|'import'|'terminal'};
export interface ProjectAgentPlugin {createPlugin(host:{apiVersion:1}):{agent:ProjectAgent}|Promise<{agent:ProjectAgent}>}
