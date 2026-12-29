import {subscriptionProviders} from './providers/subscription.mjs';
import {assertFeatureRole} from './contracts.mjs';
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import {openaiProvider} from './providers/openai.mjs';
import {museProvider} from './providers/muse.mjs';
import {claudeProvider} from './providers/claude.mjs';
import {geminiProvider} from './providers/gemini.mjs';
import {openrouterProvider} from './providers/openrouter.mjs';
import {codexProvider} from './providers/codex.mjs';

export function localLlmConfig(file,{env=process.env}={}){return async()=>{
  let local={};try{local=parseEnv(await readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  const settings={...local,...env};
  const provider=settings.LLM_PROVIDER||'openai';
  return {provider,model:provider==='codex'?(settings.CODEX_MODEL||'codex-default'):(settings.LLM_MODEL||(provider==='openai'?'gpt-6-luna':'')),economyModel:settings.LLM_ECONOMY_MODEL||'',apiKey:settings.LLM_API_KEY||({openai:settings.OPENAI_API_KEY,muse:settings.MODEL_API_KEY,claude:settings.ANTHROPIC_API_KEY,gemini:settings.GEMINI_API_KEY,openrouter:settings.OPENROUTER_API_KEY}[provider])||'',baseUrl:settings.LLM_BASE_URL||'',codexBinary:settings.CODEX_BINARY||'codex'};
};}

export function createLlmClient({readConfig,providers={...subscriptionProviders(),openai:openaiProvider(),codex:codexProvider(),muse:museProvider(),claude:claudeProvider(),gemini:geminiProvider(),openrouter:openrouterProvider()},role='generation'}){
  return {
    async models(){
      const config=await readConfig(),provider=providers[config.provider];
      const options=provider?.models?(await provider.models(config)).map(m=>({id:m.id,label:m.label||m.id,...(Number.isSafeInteger(m.contextWindow)&&m.contextWindow>0?{contextWindow:m.contextWindow}:{}),...(m.efforts?{efforts:m.efforts}:{}),...(m.costTier?{costTier:m.costTier}:{})})):[];
      const defaultModel=config.model==='codex-default'?(options[0]?.id||config.model):config.model;
      if(defaultModel&&!options.some(m=>m.id===defaultModel))options.unshift({id:defaultModel,label:defaultModel==='codex-default'?'Codex default (model not reported)':defaultModel});
      if(config.economyModel&&!options.some(m=>m.id===config.economyModel))options.push({id:config.economyModel,label:config.economyModel,costTier:'economy'});
      const defaultEffort=provider?.defaultEffort||'none';
      return {provider:config.provider,...(!provider?.models?{configuredOnly:true}:{}),defaultModel,defaultEffort,economyModel:config.economyModel||options.find(m=>m.costTier==='economy')?.id||defaultModel,capabilities:{webSearch:role==='conversation'&&provider?.capabilities?.webSearch===true},models:options.map(m=>({...m,efforts:m.efforts?.length?m.efforts:[defaultEffort]}))};
    },
    async status(){const config={...await readConfig()},provider=providers[config.provider];if(config.model==='codex-default'&&provider?.models)config.model=(await provider.models(config))[0]?.id||config.model;return {configured:!!provider&&(provider.available?await provider.available(config):(!!config.apiKey||provider.requiresKey===false)),provider:config.provider,model:config.model};},
    async generateText(request){
      assertFeatureRole(request.purpose,role);
      const config=await readConfig(),provider=providers[config.provider];
      if(request.expectedProvider!==undefined&&request.expectedProvider!==config.provider)throw Error('The approved provider changed.');
      if(!provider)throw new Error('The configured LLM provider is not installed.');
      if(!config.apiKey&&provider.requiresKey!==false)throw new Error('The local LLM API key is not configured.');
      if(provider.available&&!await provider.available(config))throw new Error('The selected LLM provider is not signed in with the required account.');
      const {expectedProvider,...selected}=request;
      if(request.modelClass==='economy'&&!request.model){const catalog=await this.models();selected.model=catalog.economyModel;const levels=catalog.models.find(m=>m.id===selected.model)?.efforts||[catalog.defaultEffort];selected.reasoningEffort=levels.includes('low')?'low':levels[0];}
      if(expectedProvider!==undefined){
        request.signal?.throwIfAborted();
        if((await readConfig()).provider!==expectedProvider)throw Error('The approved provider changed.');
      }
      return provider.generateText({...config,model:selected.model||config.model},selected);
    }
  };
}
