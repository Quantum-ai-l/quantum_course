import "katex/dist/katex.min.css";
import { Header } from "@/components/layout/Header";

/** LessonLayout: шапка на всю ширину; колонки собирает LessonShell на странице (ТЗ фронтенда, 3). */
export default function LessonGroupLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="print:hidden">
        <Header wide />
      </div>
      {children}
    </>
  );
}
