// lib/validate.js —— 极简 JSON Schema 校验器（零依赖，够用就好）
//
// 为什么要自己写：工具参数是模型「写」出来的字符串，必须当成外部输入校验。
// 真实项目请用 zod / ajv；这里手写 60 行，是为了让你看清校验到底在查什么。
// 支持：type、required、enum、minimum/maximum、pattern、items、properties。

export function validate(schema, value, path = "参数") {
  const errors = [];
  check(schema, value, path, errors);
  return { ok: errors.length === 0, errors };
}

function check(schema, value, path, errors) {
  if (!schema || typeof schema !== "object") return;
  const { type } = schema;
  if (value === undefined || value === null) {
    if (type) errors.push(`${path} 缺失，应为 ${type}`);
    return;
  }
  if (type === "object") {
    if (typeof value !== "object" || Array.isArray(value)) return errors.push(`${path} 应为对象`);
    for (const key of schema.required ?? []) {
      if (value[key] === undefined) errors.push(`${path}.${key} 是必填项`);
    }
    for (const [key, sub] of Object.entries(schema.properties ?? {})) {
      if (value[key] !== undefined) check(sub, value[key], `${path}.${key}`, errors);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(schema.properties ?? {}, key)) errors.push(`${path}.${key} 不是允许的字段`);
      }
    }
    return;
  }
  if (type === "array") {
    if (!Array.isArray(value)) return errors.push(`${path} 应为数组`);
    if (schema.minItems && value.length < schema.minItems) errors.push(`${path} 至少需要 ${schema.minItems} 项`);
    value.forEach((item, i) => check(schema.items, item, `${path}[${i}]`, errors));
    return;
  }
  if (type === "string" && typeof value !== "string") return errors.push(`${path} 应为字符串，收到 ${typeof value}`);
  if (type === "number" && typeof value !== "number") return errors.push(`${path} 应为数字，收到 ${typeof value}`);
  if (type === "integer" && !Number.isInteger(value)) return errors.push(`${path} 应为整数`);
  if (type === "boolean" && typeof value !== "boolean") return errors.push(`${path} 应为布尔值`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path} 只能是 ${schema.enum.join(" / ")}，收到 ${JSON.stringify(value)}`);
  if (schema.pattern && !new RegExp(schema.pattern).test(String(value))) errors.push(`${path} 不符合格式 ${schema.pattern}`);
  if (typeof schema.minimum === "number" && value < schema.minimum) errors.push(`${path} 不能小于 ${schema.minimum}`);
  if (typeof schema.maximum === "number" && value > schema.maximum) errors.push(`${path} 不能大于 ${schema.maximum}`);
}
