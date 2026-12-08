export function formatMessage(message, values) {
  return values ? message.replace(/\{(\w+)\}/g, (placeholder, key) => values[key] ?? placeholder) : message;
}
