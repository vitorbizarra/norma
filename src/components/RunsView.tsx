import type { Run } from "../abnt/references";

/** Trechos formatados de uma referência. */
export function RunsView({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) => {
        let node: React.ReactNode = r.s;
        if (r.b) node = <strong>{node}</strong>;
        if (r.i) node = <em>{node}</em>;
        return <span key={i}>{node}</span>;
      })}
    </>
  );
}
