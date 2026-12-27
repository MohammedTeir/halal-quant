export default function Loading() {
  return (
    <div className="form-stack" aria-busy="true" aria-label="Loading">
      <div className="skeleton" style={{ height: 36, width: "32%" }} />
      <div className="skeleton" style={{ height: 18, width: "55%" }} />
      <div className="kpi-grid">
        <div className="skeleton" style={{ height: 108 }} />
        <div className="skeleton" style={{ height: 108 }} />
        <div className="skeleton" style={{ height: 108 }} />
        <div className="skeleton" style={{ height: 108 }} />
      </div>
      <div className="two-col">
        <div className="skeleton" style={{ height: 220 }} />
        <div className="skeleton" style={{ height: 220 }} />
      </div>
    </div>
  );
}
