export function VisualizerPlaceholder() {
  return (
    <section className="trace-card" aria-labelledby="visualizer-heading">
      <div style={{ marginBottom: 'var(--space-4)' }}>
        <span className="trace-eyebrow">2D Visualizer</span>
        <h2 id="visualizer-heading">Search Range &amp; Midpoint Trace</h2>
      </div>

      <div className="wb-visualizer-stage">
        <span className="trace-status trace-status--neutral">Awaiting Trace</span>
        <p className="wb-visualizer-title">Interactive 2D visualizer area</p>
        <p className="wb-visualizer-note">
          Active search boundaries, midpoint inspections, and eliminated ranges will appear
          here in the next stage.
        </p>
      </div>
    </section>
  );
}
