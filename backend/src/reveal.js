export function buildRevealItems(chain, playerCount) {
  const items = [{ type: 'intro', authorId: chain.ownerId }];
  if (playerCount % 2 === 0 && chain.steps[0]?.input !== null) {
    items.push({
      type: 'prompt',
      content: chain.steps[0].input,
      authorId: chain.ownerId,
    });
  }
  for (const step of chain.steps) {
    if (step.status === 'blank') continue;
    if (step.kind === 'prompt') {
      items.push({ type: 'prompt', content: step.output, authorId: step.ownerId });
    } else if (Array.isArray(step.output)) {
      items.push({ type: 'draw', content: step.output, authorId: step.ownerId });
    } else {
      items.push({ type: 'guess', content: step.output, authorId: step.ownerId });
    }
  }
  return items;
}

export function itemDurationMs(item, config) {
  return item.type === 'draw' ? config.revealDrawingMs : config.revealPromptMs;
}
