// 도구 인자 검사: AI가 보낸 값을 앱에 쓰기 전에 모양을 맞춰 본다 (JSON Schema 중 쓰는 부분만).
export function checkArgs(schema, value, path = '') {
  const at = path || '값';
  const errs = [];
  if (!schema) return errs;
  const t = schema.type;
  const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
  const typeOk = t === 'object' ? value && typeof value === 'object' && !Array.isArray(value)
    : t === 'array' ? Array.isArray(value)
      : t === 'string' ? typeof value === 'string'
        : t === 'number' ? typeof value === 'number' && Number.isFinite(value)
          : t === 'integer' ? isInt(value)
            : t === 'boolean' ? typeof value === 'boolean' : true;
  if (!typeOk) return [`${at}: ${t} 이어야 해요`];
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${at}: ${schema.enum.join('·')} 중 하나여야 해요`);
  if (t === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) errs.push(`${at}: 비어 있어요`);
    if (schema.maxLength != null && value.length > schema.maxLength) errs.push(`${at}: ${schema.maxLength}자 이하로`);
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errs.push(`${at}: 모양이 맞지 않아요`);
  }
  if (t === 'number' || t === 'integer') {
    if (schema.minimum != null && value < schema.minimum) errs.push(`${at}: ${schema.minimum} 이상`);
    if (schema.maximum != null && value > schema.maximum) errs.push(`${at}: ${schema.maximum} 이하`);
  }
  if (t === 'array') {
    if (schema.minItems != null && value.length < schema.minItems) errs.push(`${at}: ${schema.minItems}개 이상`);
    if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${at}: ${schema.maxItems}개 이하`);
    if (schema.items) value.forEach((v, i) => errs.push(...checkArgs(schema.items, v, `${at}[${i}]`)));
  }
  if (t === 'object') {
    for (const k of schema.required || []) if (value[k] === undefined || value[k] === null) errs.push(`${path ? `${path}.` : ''}${k}: 꼭 있어야 해요`);
    for (const [k, s] of Object.entries(schema.properties || {})) {
      if (value[k] !== undefined && value[k] !== null) errs.push(...checkArgs(s, value[k], path ? `${path}.${k}` : k));
    }
  }
  return errs;
}

// Gemini가 받지 않는 칸을 뺀다
export function forGemini(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  if (Array.isArray(schema)) return schema.map(forGemini);
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'additionalProperties' || k === 'default' || k === '$schema') continue;
    out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, forGemini(pv)])) : forGemini(v);
  }
  return out;
}
