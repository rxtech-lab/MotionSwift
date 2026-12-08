// Tool declarations belong to the caller. Flowcy chooses a name and the caller handles it.
export const finishTool = {
  kind: 'custom',
  name: 'finish',
  description: 'End the current Studio turn. After proposing the Remotion file edits, call finish once with a brief final reply in the user’s language. Then wait for the next user message. For replies without file edits, answer in text or use finish.',
  inputSchema: {
    type: 'object',
    properties: {message: {type: 'string', minLength: 1, maxLength: 8000}},
    required: ['message'],
    additionalProperties: false,
  },
};

export function declaredToolNames(tools) {
  if (!Array.isArray(tools) || tools.length > 32) throw Error('Expected up to 32 tool declarations');
  const names = new Set();
  for (const item of tools) {
    if (typeof item?.name !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(item.name)) throw Error('Invalid tool name');
    if (names.has(item.name)) throw Error('Duplicate tool name');
    const schema = item.inputSchema;
    if (!schema || typeof schema !== 'object' || Array.isArray(schema) || (item.kind === 'custom' && schema.type !== 'object')) {
      throw Error('Invalid tool input schema');
    }
    if (item.kind !== undefined && !['custom','builtin'].includes(item.kind)) throw Error('Invalid tool kind');
    if (item.description != null && (typeof item.description !== 'string' || item.description.length > 10000)) throw Error('Invalid tool description');
    names.add(item.name);
  }
  return names;
}

export function isDeclaredCall(event, names) {
  return event?.type === 'tool-call' && names.has(event.name) && typeof event.id === 'string' && event.id.length > 0 &&
    event.id.length <= 256 && event.arguments !== null && typeof event.arguments === 'object' && !Array.isArray(event.arguments);
}

export function tokenUsage(usage) {
  if (!usage) return;
  const {inputTokens, outputTokens, totalTokens = inputTokens + outputTokens} = usage;
  if ([inputTokens, outputTokens, totalTokens].every(count => Number.isSafeInteger(count) && count >= 0)) {
    return {inputTokens, outputTokens, totalTokens};
  }
}

// Object key order can differ between deliveries of the same JSON call.
export function callSignature(name, args) {
  return JSON.stringify([name,args], (_key,value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key,value[key]]));
  });
}

export async function requestToolTurn({messages,modelId,tools=[],includeUsage=true,onText,onCalls,signal}) {
  const names = declaredToolNames(tools);
  const response = await fetch('/api/v1/agent/chat', {
    method:'POST', headers:{'Content-Type':'application/json'}, signal,
    body:JSON.stringify({messages,modelId,tools,includeUsage}),
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw Object.assign(Error('Flowcy could not complete this request'),{detail});
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const calls = new Map();
  let pending = '', finished = false, message = '';
  let finalReply, usage;
  function read(line) {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (finished) throw Error('Unexpected data after Flowcy finished');
    if (event.type === 'finish') {
      finished = true;
      usage = tokenUsage(event.usage);
      return;
    }
    // The provider still needs to finish settling this request and report usage.
    if (finalReply !== undefined && (event.type === 'text' || isDeclaredCall(event,names))) return;
    if (event.type === 'text' && typeof event.text === 'string') {
      message += event.text;
      onText?.(message);
      return;
    }
    if (!isDeclaredCall(event,names)) throw Error('Flowcy interrupted the turn');
    const previous = calls.get(event.id);
    if (previous) {
      if (callSignature(previous.name,previous.arguments) !== callSignature(event.name,event.arguments)) throw Error('Conflicting tool call ID');
      return;
    }
    if (event.name === finishTool.name) {
      const {message} = event.arguments;
      if (Object.keys(event.arguments).length !== 1 || typeof message !== 'string' || !message.trim() ||
          message.length > finishTool.inputSchema.properties.message.maxLength) {
        throw Error('Flowcy supplied an invalid final reply');
      }
      finalReply = message.trim();
      return;
    }
    if (calls.size >= 32) throw Error('Too many tool calls');
    calls.set(event.id,event);
    onCalls?.([...calls.values()]);
  }
  try {
    while (true) {
      signal?.throwIfAborted();
      const {done,value} = await reader.read();
      if (done) break;
      const lines = (pending + value).split('\n');
      pending = lines.pop();
      if (pending.length > 1_000_000) throw Error('Invalid response');
      for (const line of lines) read(line);
    }
    read(pending);
    signal?.throwIfAborted();
    if (!finished) throw Error('Flowcy interrupted the turn');
    return {message:finalReply ?? message,calls:[...calls.values()],finishedByTool:finalReply !== undefined,usage};
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
