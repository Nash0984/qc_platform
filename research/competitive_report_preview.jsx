import React from "react";
import { createRoot } from "react-dom/client";
import report from "./competitive_report_preview_data.json";

function App() {
  const [active, setActive] = React.useState(0);
  const goTo = (index) => {
    const bounded = Math.max(0, Math.min(index, report.sections.length - 1));
    setActive(bounded);
    document.getElementById(`page-${bounded}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  React.useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(Number(visible.target.dataset.index));
      },
      { rootMargin: "-18% 0px -64% 0px", threshold: [0.05, 0.25, 0.5] },
    );
    document.querySelectorAll("[data-report-page]").forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="layout">
      <a className="skip" href="#report-content">Skip to report</a>
      <aside className="rail" aria-label="Report navigation">
        <div className="brand"><span className="brand-mark">QC</span><span>MARKET REVIEW<br /><b>SNAP QUALITY CONTROL</b></span></div>
        <div className="rail-label">REPORT SECTIONS</div>
        <nav>
          {report.sections.map((section, index) => (
            <button
              key={section.title}
              className={index === active ? "nav-item active" : "nav-item"}
              aria-current={index === active ? "location" : undefined}
              onClick={() => goTo(index)}
            >
              <span className="nav-number">{String(index + 1).padStart(2, "0")}</span>
              <span>{section.title}</span>
            </button>
          ))}
        </nav>
        <div className="rail-foot">Evidence cutoff<br /><b>November 11, 2026</b></div>
      </aside>
      <main id="report-content">
        <header className="topbar">
          <div><span className="eyebrow">COMPETITIVE INTELLIGENCE</span><span className="topbar-dot" aria-hidden="true">•</span><span>Written report</span></div>
          <button className="print" onClick={() => window.print()}>Print or save PDF</button>
        </header>
        <section className="hero">
          <div className="hero-copy">
            <span className="kicker">PRODUCT STRATEGY BRIEF · NOVEMBER 2026</span>
            <h1>SNAP Quality Control<br /><em>Competitive Analysis</em></h1>
            <p className="hero-deck">Where QC Platform can win, where it is behind buyer expectations, and what to prove before claiming superiority.</p>
            <div className="hero-meta"><span>Prepared for QC Platform</span><span>Public-source and repository analysis</span><span>Synthetic-data product review</span></div>
          </div>
          <div className="hero-mark" aria-hidden="true"><div className="orbit orbit-a" /><div className="orbit orbit-b" /><div className="orbit orbit-c" /><div className="core">QC</div></div>
        </section>
        <div className="stats">
          <div><b>26</b><span>cited public sources</span></div>
          <div><b>8</b><span>market alternatives</span></div>
          <div><b>4</b><span>priority roadmap stages</span></div>
        </div>
        <div className="progress-wrap"><div className="progress-label"><span>READING PROGRESS</span><span>{String(active + 1).padStart(2, "0")} / {String(report.sections.length).padStart(2, "0")}</span></div><div className="progress"><span style={{ width: `${((active + 1) / report.sections.length) * 100}%` }} /></div></div>
        <div className="pages">
          {report.sections.map((section, index) => (
            <article className="report-page" id={`page-${index}`} data-report-page data-index={index} key={section.title} aria-labelledby={`title-${index}`}>
              <div className="page-number">SECTION {String(index + 1).padStart(2, "0")} <span>·</span> {String(report.sections.length).padStart(2, "0")}</div>
              <h2 id={`title-${index}`}>{section.title}</h2>
              <div className="page-body" dangerouslySetInnerHTML={{ __html: section.html }} />
              <div className="page-nav">
                <button onClick={() => goTo(index - 1)} disabled={index === 0}>Previous section</button>
                <span>{String(index + 1).padStart(2, "0")} of {String(report.sections.length).padStart(2, "0")}</span>
                <button onClick={() => goTo(index + 1)} disabled={index === report.sections.length - 1}>Next section</button>
              </div>
            </article>
          ))}
        </div>
        <footer className="footer"><span>QC PLATFORM · COMPETITIVE REVIEW</span><span>Evidence cutoff · November 11, 2026</span></footer>
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
