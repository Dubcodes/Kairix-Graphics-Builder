(() => {
  const CHARTS = [
    { id: "bar", name: "Bar chart", note: "Clear ranked values with strong motion." },
    { id: "hbar", name: "Horizontal bars", note: "Best for long labels and comparisons." },
    { id: "line", name: "Line chart", note: "Trend over time with animated points." },
    { id: "area", name: "Area chart", note: "Trend with a filled base for emphasis." },
    { id: "pie", name: "Pie chart", note: "Part-to-whole slices." },
    { id: "donut", name: "Circular chart", note: "Part-to-whole ring with center value." },
    { id: "concentric", name: "Concentric diagram", note: "Nested circular progress rings." },
    { id: "cards", name: "Stat cards", note: "Individual numbers and labels." },
    { id: "callout", name: "Text callout", note: "Large animated text and a key stat." },
    { id: "list", name: "List graphic", note: "Clean ranking or bullet-style stats." },
    { id: "comparison", name: "Side by side", note: "Two columns of paired bars." },
    { id: "timeline", name: "Timeline", note: "Milestones along a moving line." },
    { id: "bubble", name: "Bubble chart", note: "Size-based circles for relative values." },
    { id: "bubbleRace", name: "Bubble race", note: "Bars with moving bubble leaders." },
    { id: "scatter", name: "Scatter plot", note: "Position plus bubble size." },
    { id: "venn", name: "Venn diagram", note: "Overlapping groups and relationships." },
    { id: "sunburst", name: "Sunburst chart", note: "Layered circular hierarchy approximation." },
    { id: "fan", name: "Fan chart", note: "Radial spread for ranges or categories." },
    { id: "windrose", name: "Windrose", note: "Directional radial values." },
    { id: "tape", name: "Tape diagram", note: "Stacked proportional strip." },
    { id: "gantt", name: "Gantt chart", note: "Timeline bars for tasks or phases." },
    { id: "treemap", name: "Tree map", note: "Space-filling proportional blocks." },
    { id: "grid", name: "Grid", note: "Tile-based repeated values." },
    { id: "decision", name: "Decision tree", note: "Root choice with branch outcomes." },
    { id: "radar", name: "Radar chart", note: "Multi-axis profile shape." },
    { id: "chord", name: "Chord chart", note: "Circular relationship approximation." },
    { id: "conveyor", name: "Conveyor belt", note: "Moving items across a belt." },
    { id: "electronics", name: "Power flow", note: "Nodes and animated electrical pulses." },
    { id: "lowerThird", name: "Lower third", note: "Name/title strap for speakers or segments." },
    { id: "titleCard", name: "Title card", note: "Full-frame title graphic." },
    { id: "counter", name: "Counter", note: "One big number with supporting copy." },
    { id: "gauge", name: "Gauge", note: "Semi-circular meter for progress or ratings." },
    { id: "progress", name: "Progress meter", note: "Simple animated progress bar." },
    { id: "scoreboard", name: "Scoreboard", note: "Two-sided score or comparison panel." },
    { id: "ticker", name: "Ticker", note: "Scrolling label/value strip." }
  ];

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function render() {
    const library = document.getElementById("chartLibrary");
    library.innerHTML = CHARTS.map((chart) => `
      <article class="chart-card">
        <div>
          <h2>${escapeHtml(chart.name)}</h2>
          <p>${escapeHtml(chart.note)}</p>
        </div>
        <a class="button primary" href="/controller?chart=${encodeURIComponent(chart.id)}" title="Load ${escapeHtml(chart.name)} into the controller">Use this</a>
      </article>
    `).join("");
  }

  render();
})();
