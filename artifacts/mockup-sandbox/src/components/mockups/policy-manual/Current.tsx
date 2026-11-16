import './_group.css';

const sections = [
  {
    section: '100',
    title: 'Purpose and scope',
    text: 'This synthetic preview section demonstrates how policy text appears in the current reader. Replace this example with approved manual content before relying on it.',
    rules: [
      {
        title: 'Sample review period',
        kind: 'Value',
        value: '12 months',
        effective: 'Jan 1, 2026',
        tier: 'A',
      },
    ],
  },
  {
    section: '110',
    title: 'Reviewing a record',
    text: 'A reviewer checks the materials listed for the review, records the source for each decision, and asks for clarification when the record is incomplete.',
    rules: [
      {
        title: 'Sample evidence check',
        kind: 'Formula',
        value: 'Record source and review date',
        effective: 'Jan 1, 2026',
        tier: 'B',
      },
    ],
  },
  {
    section: '120',
    title: 'Recording a decision',
    text: 'Document the reason for the result in the review record. This sample text is illustrative and is not an approved policy statement.',
    rules: [],
  },
];

export function Current() {
  return (
    <main className="policy-manual-current min-h-screen px-6 py-7">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[#c6cace] pb-4">
        <div>
          <h1 className="text-3xl font-bold">Policy manual</h1>
          <p className="mt-1 text-base text-[#454545]">
            Read the policy manual and the rules built from each section.
          </p>
        </div>
      </header>

      <nav
        aria-label="Policy manual sections"
        className="mb-5 flex border-b-2 border-[#c6cace] text-base font-bold"
      >
        <a
          href="#read"
          className="-mb-0.5 border-b-4 border-[#005ea2] px-4 py-3 text-[#005ea2]"
        >
          Read
        </a>
        <a href="#flags" className="px-4 py-3 hover:bg-[#f0f0f0]">
          Flags and changes
        </a>
        <a href="#setup" className="px-4 py-3 hover:bg-[#f0f0f0]">
          Set up
        </a>
      </nav>

      <label
        className="mb-5 block max-w-md text-sm font-semibold"
        htmlFor="manual-current-select"
      >
        Manual
        <select
          id="manual-current-select"
          className="mt-1 block min-h-11 w-full border border-[#565c65] bg-white px-3 text-base"
        >
          <option>Sample policy manual · Demonstration edition</option>
        </select>
      </label>

      <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
        <nav
          aria-label="Contents"
          className="max-h-[70vh] overflow-y-auto text-sm"
        >
          <ul>
            {sections.map(section => (
              <li key={section.section}>
                <a
                  className="block py-1 underline-offset-2 hover:underline"
                  href={`#current-${section.section}`}
                >
                  {section.section} {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <article className="space-y-6">
          <p className="text-sm text-[#454545]">
            Sample policy manual · Demonstration edition · In effect from Jan 1,
            2026 · 3 sections
          </p>
          {sections.map(section => (
            <section
              id={`current-${section.section}`}
              key={section.section}
              className="scroll-mt-4 border-b border-[#c6cace] pb-6"
            >
              <h2 className="text-xl font-bold">
                {section.section} {section.title}
              </h2>
              <p className="mt-2 max-w-prose whitespace-pre-line text-base leading-7">
                {section.text}
              </p>
              {section.rules.length > 0 && (
                <div className="mt-3 rounded border border-[#c6cace] bg-[#f7f7f7] p-3">
                  <h3 className="mb-2 text-sm font-bold">
                    Rules built from this section
                  </h3>
                  {section.rules.map(rule => (
                    <div key={rule.title} className="mb-2 text-sm">
                      <strong>{rule.title}</strong>{' '}
                      <span className="inline-flex border border-[#565c65] px-2 py-0.5 text-xs font-bold">
                        {rule.kind}
                      </span>
                      <p className="mt-1 text-[#454545]">
                        From {rule.effective} · evidence level {rule.tier}
                      </p>
                      <p className="mt-1">Value: {rule.value}</p>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="min-h-11 border border-[#005ea2] px-3 text-sm font-semibold text-[#005ea2] hover:bg-[#e7f6f8]"
                >
                  Ask about this section
                </button>
                <button
                  type="button"
                  className="min-h-11 border border-[#005ea2] px-3 text-sm font-semibold text-[#005ea2] hover:bg-[#e7f6f8]"
                >
                  Flag as unclear or wrong
                </button>
              </div>
            </section>
          ))}
        </article>
      </div>
    </main>
  );
}
