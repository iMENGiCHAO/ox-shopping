import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver } from "react-hook-form";
import type { z } from "zod";

/**
 * 表单统一 zodResolver 工厂。
 *
 * Zod 4 + @hookform/resolvers v5：zodResolver 的返回类型带上了 input/output 两侧
 * （Resolver<z.input<S>, any, z.output<S>>），而本仓库表单字段类型统一取
 * z.infer(= output)。这里把 resolver 类型钉回 output 侧，等价于 resolvers v3 的
 * 行为：运行时不变（safeParse 本来就产出 output），仅修正类型层——
 * 否则 .default()/.coerce 字段会在渲染层退化成 optional/unknown。
 */
export function formResolver<T extends z.ZodType<FieldValues, FieldValues>>(
  schema: T,
): Resolver<z.output<T>, unknown, z.output<T>> {
  return zodResolver(schema) as unknown as Resolver<z.output<T>, unknown, z.output<T>>;
}
