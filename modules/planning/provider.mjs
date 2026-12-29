// A graph can outlive several provider configurations. Recheck persisted choices
// at dispatch, including background work that runs without a composer.
export async function generatePlanning(client, request) {
  if (request.model && client.models) {
    const catalog = await client.models();
    if (catalog.configuredOnly) {
      request.signal?.throwIfAborted();
      return client.generateText(request);
    }
    const selected = catalog.models?.find(m => m.id === request.model);
    if (!selected && catalog.defaultModel) {
      request = {...request, model: catalog.defaultModel, reasoningEffort: catalog.defaultEffort};
    } else if (selected?.efforts?.length && !selected.efforts.includes(request.reasoningEffort)) {
      request = {...request, reasoningEffort: selected.efforts.includes(catalog.defaultEffort) ? catalog.defaultEffort : selected.efforts[0]};
    }
  }
  request.signal?.throwIfAborted();
  return client.generateText(request);
}

export function planningFailure(error) {
  let reason = 'Check the provider and model in Settings, then retry.';
  if (error?.code === 'invalid-response' || error instanceof SyntaxError) reason = 'The model returned an invalid planning response. Retry or choose another model.';
  else if (error?.message === 'Planning tool limit reached.') reason = 'The assistant reached its action limit. Ask it to continue from the last saved change.';
  else if (error?.message === 'Planning timed out.' || error?.name === 'AbortError' || error?.code === 'provider-timeout') reason = 'The request timed out. Try a smaller task.';
  else if (error?.code === 'subscription-limit') reason = 'The subscription limit was reached. Switch providers in Settings or retry after the limit resets.';
  else if (error?.code === 'provider-unavailable' || error?.message?.includes?.('not signed in')) reason = 'The provider could not complete the request. Check sign-in, model access and usage limits.';
  return 'Saved changes and your message were kept. ' + reason;
}
