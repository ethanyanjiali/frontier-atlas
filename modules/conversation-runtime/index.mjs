import {subscriptionProviders} from '../llm/providers/subscription.mjs';
import {apiConversationProvider} from './api-providers.mjs';
import {createLlmClient} from '../llm/index.mjs';
import {openaiConversationProvider} from './openai.mjs';
import {codexConversationProvider} from './codex.mjs';
// Separate registry: restricted artifact providers cannot acquire browsing via a request flag.
export function createConversationClient({readConfig,providers:installed,restrictedProviders=installed}){
 const providers=installed??{...subscriptionProviders(),codex:codexConversationProvider(),openai:openaiConversationProvider(),muse:apiConversationProvider('muse'),claude:apiConversationProvider('claude'),gemini:apiConversationProvider('gemini'),openrouter:apiConversationProvider('openrouter')};
 const client=createLlmClient({readConfig,providers,role:'conversation'});
 // Built-in browsing adapters enable search by construction. Use their
 // text-only equivalents for evidence-bound requests under the same role.
 const restricted=createLlmClient({readConfig,providers:restrictedProviders,role:'conversation'});
 return {...client,async generateText(request){
   const config=await readConfig();if(!providers[config.provider])throw Object.assign(Error('Conversation browsing is not configured for this provider.'),{code:'conversation-provider-unavailable'});
   if(request.purpose==='planning.closure'&&['codex','openai','muse','claude','gemini','openrouter'].includes(config.provider))return restricted.generateText(request);
   return client.generateText(request);
 }};
}
