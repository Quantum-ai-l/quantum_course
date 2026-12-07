"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { courseApi } from "@/lib/admin/courseApi";
import { api } from "@/lib/api";

/** Ответ GET /admin/me (1.7): кто я в админке и что мне можно с курсами. */
export type AdminMe = {
  role: "admin" | "teacher";
  can_create_courses: boolean;
  /** null — без ограничений */
  course_limit: number | null;
  courses_created: number;
};

type Ctx = {
  me: AdminMe;
  isTeacher: boolean;
  /** Число курсов «На проверке» — счётчик в меню администратора */
  reviewCount: number;
  refresh: () => Promise<void>;
};

const AdminCtx = createContext<Ctx | null>(null);

export function useAdmin(): Ctx {
  const ctx = useContext(AdminCtx);
  if (!ctx) throw new Error("useAdmin вне AdminProvider");
  return ctx;
}

/** Общие данные админки: роль из сессии сразу, остальное — из /admin/me и списка курсов на проверке. */
export function AdminProvider({ role, children }: { role: "admin" | "teacher"; children: React.ReactNode }) {
  const [me, setMe] = useState<AdminMe>({ role, can_create_courses: role === "admin", course_limit: null, courses_created: 0 });
  const [reviewCount, setReviewCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      setMe(await api<AdminMe>("/admin/me"));
    } catch {
      // оставляем значения по умолчанию: права всё равно проверяет сервер
    }
    if (role === "admin") {
      try {
        setReviewCount((await courseApi.list("review")).length);
      } catch {
        setReviewCount(0);
      }
    }
  }, [role]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => ({ me, isTeacher: me.role === "teacher", reviewCount, refresh }), [me, reviewCount, refresh]);
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>;
}
