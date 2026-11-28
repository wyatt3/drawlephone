export function shuffle(items, rng = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function stepKind(playerCount, index) {
  if (playerCount % 2 === 0) {
    return index % 2 === 0 ? 'draw' : 'guess';
  }
  if (index === 0) {
    return 'prompt';
  }
  return index % 2 === 1 ? 'draw' : 'guess';
}

export function effectiveStepKind(step) {
  if (!step) return 'guess';
  if (step.kind === 'prompt') return 'prompt';
  if (Array.isArray(step.input)) return 'guess';
  if (typeof step.input === 'string') return 'draw';
  return step.kind;
}

export function createRound(playerIds, rng = Math.random) {
  const passOrder = shuffle(playerIds, rng);
  const count = passOrder.length;
  const chains = [];
  const queues = Object.fromEntries(playerIds.map((id) => [id, []]));
  let counter = 0;

  for (let offset = 0; offset < count; offset += 1) {
    const ownerId = passOrder[offset];
    const steps = [];
    for (let index = 0; index < count; index += 1) {
      steps.push({
        id: `step-${counter}`,
        index,
        chainOwnerId: ownerId,
        ownerId: passOrder[(offset + index) % count],
        kind: stepKind(count, index),
        status: 'pending',
        input: null,
        output: null,
      });
      counter += 1;
    }
    chains.push({ ownerId, steps, complete: false });
  }

  return { passOrder, chains, queues, playerCount: count };
}

export function findStep(round, stepId) {
  for (const chain of round.chains) {
    const step = chain.steps.find((candidate) => candidate.id === stepId);
    if (step) return { chain, step };
  }
  return null;
}

export function activeStep(round, playerId) {
  const queue = round.queues[playerId] ?? [];
  if (queue.length === 0) return null;
  return findStep(round, queue[0]);
}

export function deliver(round, chain, step, input, isAbsent) {
  if (step.status === 'blank') return;
  step.input = input;
  if (isAbsent(step.ownerId)) {
    step.status = 'blank';
    const queue = round.queues[step.ownerId];
    if (queue) {
      const index = queue.indexOf(step.id);
      if (index !== -1) queue.splice(index, 1);
    }
    const next = chain.steps[step.index + 1];
    if (next) {
      deliver(round, chain, next, input, isAbsent);
    } else {
      chain.complete = true;
    }
    return;
  }
  round.queues[step.ownerId].push(step.id);
}

export function beginRound(round, promptsById, isAbsent) {
  for (const chain of round.chains) {
    const prompt = promptsById[chain.ownerId];
    if (round.playerCount % 2 === 1) {
      const first = chain.steps[0];
      first.output = prompt;
      first.status = 'complete';
      deliver(round, chain, chain.steps[1], prompt, isAbsent);
    } else {
      deliver(round, chain, chain.steps[0], prompt, isAbsent);
    }
  }
}

export function allChainsComplete(round) {
  return round.chains.every((chain) => chain.complete);
}

function validOutput(kind, output) {
  if (kind === 'draw') {
    return (
      Array.isArray(output) &&
      output.length <= 300 &&
      output.every(
        (stroke) =>
          stroke &&
          typeof stroke === 'object' &&
          Number.isFinite(stroke.size) &&
          Array.isArray(stroke.points) &&
          stroke.points.length <= 3000 &&
          stroke.points.every(
            (point) =>
              point &&
              Number.isFinite(point.x) &&
              Number.isFinite(point.y) &&
              point.x >= 0 &&
              point.x <= 1 &&
              point.y >= 0 &&
              point.y <= 1,
          ),
      )
    );
  }
  return typeof output === 'string' && output.trim().length > 0 && output.length <= 200;
}

export function submitStep(round, playerId, stepId, output, isAbsent) {
  const queue = round.queues[playerId] ?? [];
  if (queue[0] !== stepId) {
    return { ok: false, error: 'Finish your oldest task first.' };
  }
  const found = findStep(round, stepId);
  if (!found || found.step.ownerId !== playerId || found.step.status !== 'pending') {
    return { ok: false, error: 'That task is no longer active.' };
  }
  if (isAbsent(playerId)) {
    return { ok: false, error: 'You are not participating in this round.' };
  }
  if (!validOutput(effectiveStepKind(found.step), output)) {
    return { ok: false, error: 'Invalid submission.' };
  }

  queue.shift();
  found.step.output = output;
  found.step.status = 'complete';
  const next = found.chain.steps[found.step.index + 1];
  if (next) {
    deliver(round, found.chain, next, output, isAbsent);
  } else {
    found.chain.complete = true;
  }
  return { ok: true, allComplete: allChainsComplete(round) };
}

export function skipPlayerSteps(round, playerId, isAbsent) {
  const queued = [...(round.queues[playerId] ?? [])];
  for (const stepId of queued) {
    const found = findStep(round, stepId);
    if (!found || found.step.status !== 'pending') continue;
    deliver(round, found.chain, found.step, found.step.input, isAbsent);
  }
  return allChainsComplete(round);
}
