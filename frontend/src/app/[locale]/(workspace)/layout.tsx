import { Header } from "@/components/layout/Header";

/** WorkspaceLayout: шапка и рабочие панели на всю высоту экрана, без футера (ТЗ фронтенда, 3). */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen flex-col">
      <Header wide />
      {children}
    </div>
  );
}
