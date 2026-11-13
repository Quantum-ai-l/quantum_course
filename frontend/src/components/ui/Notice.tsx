/** Сообщение формы: линия слева 2 px своего цвета, без заливки «таблеткой». */
export function Notice({
  kind,
  children,
}: {
  kind: "error" | "success" | "info";
  children: React.ReactNode;
}) {
  const border = { error: "border-danger", success: "border-success", info: "border-primary" }[kind];
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`border-l-2 ${border} bg-surface px-4 py-2 text-text`}
    >
      {children}
    </div>
  );
}
