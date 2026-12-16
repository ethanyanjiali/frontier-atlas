import {subscriptionProviders} from '../llm/providers/subscription.mjs';
import {apiConversationProvider} from './api-providers.mjs';
import {createLlmClient} from '../llm/index.mjs';
import {openaiConversationProvider} from './openai.mjs';
import {codexConversationProvider} from './codex.mjs';
// Separate registry: restricted artifact providers cannot acquire browsing via a request flag.
export function createConversationClient({readConfig,providers={...subscriptionProviders(),codex:codexConversationProvider(),openai:openaiConversationProvider(),muse:apiConversationProvider('muse'),claude:apiConversationProvider('claude'),gemini:apiConversationProvider('gemini'),openrouter:apiConversationProvider('openrouter')}}){
 const client=createLlmClient({readConfig,providers,role:'conversation'});
 return {...client,async generateText(request){
   const config=await readConfig();if(!providers[config.provider])throw Object.assign(Error('Conversation browsing is not configured for this provider.'),{code:'conversation-provider-unavailable'});
   return client.generateText(request);
 }};
}
