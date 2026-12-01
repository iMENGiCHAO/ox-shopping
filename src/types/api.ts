/** 统一 API 响应类型 */

export interface ApiResponse<T> {
  data: T;
}

export interface Paginated<T> {
  data: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "CUSTOMER" | "SUPPORT";
  status: "ACTIVE" | "DISABLED";
  emailVerified: boolean;
  /** 真实邮箱验证时间：null = 从未真实验证（含存量 true 行，迁移不回填） */
  emailVerifiedAt: Date | null;
  /** 管理员已发放临时密码，须先改密（见 `requireUser` 的强制门控） */
  mustChangePassword: boolean;
}
