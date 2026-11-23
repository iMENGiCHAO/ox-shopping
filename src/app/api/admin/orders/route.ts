import { apiHandler, jsonPaginated, searchParam } from "@/lib/api";
import { requireStaff } from "@/lib/auth/session";
import { serializeOrder } from "@/server/serializers";
import { prisma } from "@/lib/prisma";
import { parsePagination } from "@/lib/utils";
import { buildAdminOrderWhere } from "@/server/services/admin-order-filter";

export const runtime = "nodejs";

/** GET /api/admin/orders */
export const GET = apiHandler(async (req) => {
  await requireStaff();
  const sp = new URL(req.url).searchParams;
  const status = searchParam(sp, "status");
  const q = searchParam(sp, "q");
  const from = searchParam(sp, "from");
  const to = searchParam(sp, "to");
  const { page, pageSize, skip, take } = parsePagination(sp);

  const where = buildAdminOrderWhere({ status, q, from, to, presale: searchParam(sp, "presale") });

  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      include: {
        items: true,
        user: { select: { id: true, name: true, email: true } },
        assignee: { select: { id: true, name: true, email: true } },
        shippingMethod: true,
      },
      // 排序：未读 + 需处理状态置顶（desc），再按时间倒序
      orderBy: [{ isUnread: "desc" }, { createdAt: "desc" }],
      skip,
      take,
    }),
    prisma.order.count({ where }),
  ]);

  // 拉取后批量标记 isUnread=false（admin 看到就视为已读）
  const visibleIds = rows.map((r) => r.id);
  if (visibleIds.length > 0) {
    await prisma.order.updateMany({
      where: { id: { in: visibleIds }, isUnread: true },
      data: { isUnread: false },
    });
  }

  // 管理端专用端点：带上内部备注（adminNote 在 serializeOrder 里默认剥离，
  // 因为该函数同时服务顾客侧接口——这里显式开启，详情抽屉才能读写内部备注）
  return jsonPaginated(
    rows.map((r) => serializeOrder(r, { includeInternal: true })),
    {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  );
});
