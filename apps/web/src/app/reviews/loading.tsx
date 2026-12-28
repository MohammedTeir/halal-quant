export default function ReviewsLoading() {
  return (
    <div className="form-stack" aria-busy="true">
      <div className="skeleton" style={{ height: 42, width: "38%" }} />
      <div className="skeleton" style={{ height: 320 }} />
      <div className="skeleton" style={{ height: 220 }} />
    </div>
  );
}
