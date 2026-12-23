export function moveEntry<Value>(saved: Record<string, Value>, from: string, to: string): Record<string, Value> {
  if (from === to || !Object.prototype.hasOwnProperty.call(saved, from)) return saved;
  const { [from]: value, ...others } = saved;
  return { [to]: value, ...others };
}
