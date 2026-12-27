export function Mark({ busy = false }: { busy?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-16 -16 32 32"
      width="30"
      height="30"
      className={busy ? "brand-mark working" : "brand-mark"}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="M0 -5V-14" stroke="currentColor" strokeWidth="3.1" transform={`rotate(${i * 30})`} />
      ))}
    </svg>
  );
}
