function completionMessages({role, content}) {
  if (role === 'tool') return content.map(part => ({
    role,
    tool_call_id: part.toolCallId,
    content: JSON.stringify(part.output.value),
  }));
  if (role !== 'assistant' || typeof content === 'string') return [{role, content}];

  const text = content.filter(part => part.type === 'text').map(part => part.text).join('');
  const calls = content.filter(part => part.type === 'tool-call').map(part => ({
    id: part.toolCallId,
    type: 'function',
    function: {name: part.toolName, arguments: JSON.stringify(part.input)},
  }));
  return [{role, content: text || null, ...(calls.length ? {tool_calls: calls} : {})}];
}

export function completionRequest({modelId, messages, tools}) {
  return {
    model: modelId,
    label: 'chat',
    messages: messages.flatMap(completionMessages),
    tools: tools.map(({name,description,inputSchema}) => ({
      type: 'function',
      function: {name, description, parameters: inputSchema},
    })),
    stream: true,
    stream_options: {include_usage: true},
  };
}

export function completionEvents() {
  let finished = false;
  let usage;
  return frame => {
    const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart()).join('\n');
    if (!data) return [];
    if (data === '[DONE]') return [{type: finished ? 'finish' : 'error', usage}];

    const {choices, usage: counts} = JSON.parse(data);
    if (finished && choices?.length === 0) {
      if (counts) usage = {inputTokens: counts.prompt_tokens, outputTokens: counts.completion_tokens, totalTokens: counts.total_tokens};
      return [];
    }
    if (finished || choices?.length !== 1) return [{type: 'error'}];

    const {delta, finish_reason: reason} = choices[0];
    if (reason != null) {
      if (reason !== 'stop' && reason !== 'tool_calls') return [{type: 'error'}];
      finished = true;
    }
    const events = [];
    if (typeof delta?.content === 'string') events.push({type: 'text', text: delta.content});
    // Flowcy emits each function's complete arguments in one delta.
    for (const call of delta?.tool_calls ?? []) {
      events.push({type: 'tool-call', id: call.id, name: call.function.name, arguments: JSON.parse(call.function.arguments)});
    }
    return events;
  };
}
