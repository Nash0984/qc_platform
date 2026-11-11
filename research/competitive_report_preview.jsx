// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Renders the read-only competitive report with section navigation.
 * @module research/competitive_report_preview
 * @remarks
 * Data handled: escaped static report content only; no household records or credentials.
 * Access: no sign-in, application API or database access.
 */
import React from "react";
import { createRoot } from "react-dom/client";
import report from "./competitive_report_preview_data.json";

function App() {
  const [active, setActive] = React.useState(0);
  const goTo = (index) => {
    const bounded = Math.max(0, Math.min(index, report.sections.length - 1));
    setActive(bounded);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document
      .getElementById(`page-${bounded}`)
      ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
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
        <div className="brand"><span className="brand-mark">QC</span><span>MARKET REVIEW<br /><b>BENEFITS + TAX ACCURACY</b></span></div>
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
          <div><span className="eyebrow">PRODUCT STRATEGY</span><span className="topbar-dot" aria-hidden="true">•</span><span>Written assessment</span></div>
          <button className="print" onClick={() => window.print()}>Print or save PDF</button>
        </header>
        <section className="hero">
          <div className="hero-copy">
            <span className="kicker">PRODUCT STRATEGY · NOVEMBER 2026</span>
            <h1>Public-Benefit &amp; Tax<br /><em>Accuracy Platform</em></h1>
            <p className="hero-deck">A white-label analytics opportunity across benefit and tax errors, with SNAP Quality Control as the first specialist module.</p>
            <div className="hero-meta"><span>Prepared for QC Platform</span><span>Public sources + checked-out code</span><span>Synthetic-data product review</span></div>
          </div>
          <div className="hero-mark" aria-hidden="true"><div className="orbit orbit-a" /><div className="orbit orbit-b" /><div className="orbit orbit-c" /><div className="core">QC</div></div>
        </section>
        <div className="stats">
          <div><b>{report.sourceCount}</b><span>cited public sources</span></div>
          <div><b>6</b><span>research areas assessed</span></div>
          <div><b>6</b><span>whole-platform roadmap steps</span></div>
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
