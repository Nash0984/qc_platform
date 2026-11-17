import './_group.css';
import {useMemo, useState} from 'react';
import type {KeyboardEvent, ReactNode} from 'react';

interface Section {
  id: string;
  title: string;
  page: string;
  text: string[];
  rules: {
    id: string;
    title: string;
    kind: 'Value' | 'Formula';
    value: string;
    effective: string;
    tier: string;
    source: string;
  }[];
}

const sections: Section[] = [
  {
    id: '100',
    title: 'Purpose and scope',
    page: '01',
    text: [
      'This section introduces a sample quality review manual and demonstrates how source text, derived rules, and edition history can sit together in one reading view.',
      'This is synthetic demonstration content. It is not approved policy and must not be used to make a service or case decision.',
    ],
    rules: [
      {
        id: 'R-100-A',
        title: 'Sample review window',
        kind: 'Value',
        value: '12 months',
        effective: 'Jan 1, 2026',
        tier: 'A',
        source: 'Derived from section 100 · Demonstration only',
      },
    ],
  },
  {
    id: '110',
    title: 'Reviewing a record',
    page: '02',
    text: [
      'A reviewer checks the materials identified for a review, records the source for each decision, and requests clarification when the record is incomplete.',
      'For this preview, treat the paragraph as illustrative sample wording. The companion rule below shows how an operational rule can link back to its source section.',
    ],
    rules: [
      {
        id: 'R-110-B',
        title: 'Sample evidence check',
        kind: 'Formula',
        value: 'Record source + review date',
        effective: 'Jan 1, 2026',
        tier: 'B',
        source: 'Derived from section 110 · Demonstration only',
      },
    ],
  },
  {
    id: '120',
    title: 'Recording a decision',
    page: '03',
    text: [
      'Document the reason for the result in the review record. Include enough context for another authorized reviewer to understand how the result was reached.',
      'This text is illustrative, not an approved policy statement.',
    ],
    rules: [],
  },
  {
    id: '130',
    title: 'Questions and interpretation',
    page: '04',
    text: [
      'Questions about a section can help staff locate related wording and rules. A response is advice only; it does not amend the manual, determine a case, or replace director review.',
    ],
    rules: [
      {
        id: 'R-130-A',
        title: 'Sample interpretation note',
        kind: 'Value',
        value: 'Advice only · no case effect',
        effective: 'Jan 1, 2026',
        tier: 'C',
        source: 'Demonstration reference',
      },
    ],
  },
];

const editions = [
  {edition: 'Demonstration edition 2', date: 'Jan 1, 2026', status: 'Current'},
  {
    edition: 'Demonstration edition 1',
    date: 'Oct 1, 2025',
    status: 'Superseded',
  },
];

function Icon({
  name,
  size = 18,
}: {
  name:
    | 'search'
    | 'book'
    | 'history'
    | 'settings'
    | 'chevron'
    | 'arrow'
    | 'close'
    | 'menu'
    | 'expand'
    | 'bookmark'
    | 'flag'
    | 'question'
    | 'check'
    | 'clock'
    | 'external';
  size?: number;
}) {
  const paths: Record<string, ReactNode> = {
    search: (
      <>
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4.5 4.5" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
        <path d="M4 5.5v16M8 7h8M8 11h7" />
      </>
    ),
    history: (
      <>
        <path d="M3 11a8.5 8.5 0 1 1 2.3 5.8" />
        <path d="M3 4v7h7M12 7v5l3 2" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m19.4 15 .1.1 1.2 1-.9 1.6-1.5-.5a7.7 7.7 0 0 1-1.7 1l-.3 1.6h-1.9l-.4-1.6a7.8 7.8 0 0 1-1.8-.1l-1 1.3-1.7-.8.4-1.6a7.4 7.4 0 0 1-1.2-1.5l-1.6.2-.7-1.8 1.3-.9a7.6 7.6 0 0 1-.1-1.9l-1.4-.9.7-1.8 1.6.4a7.5 7.5 0 0 1 1.4-1.3l-.1-1.6 1.8-.6.9 1.3a7.7 7.7 0 0 1 1.9-.1l.9-1.4 1.8.7-.4 1.6a7.5 7.5 0 0 1 1.3 1.4l1.6-.1.6 1.8-1.3.9a7.8 7.8 0 0 1 .1 1.9l1.4.9-.7 1.8z" />
      </>
    ),
    chevron: <path d="m7 10 5 5 5-5" />,
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m13 6 6 6-6 6" />
      </>
    ),
    close: (
      <>
        <path d="m6 6 12 12M18 6 6 18" />
      </>
    ),
    menu: (
      <>
        <path d="M4 6h16M4 12h16M4 18h16" />
      </>
    ),
    expand: (
      <>
        <path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3M21 16v3a2 2 0 0 1-2 2h-3" />
      </>
    ),
    bookmark: (
      <>
        <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" />
      </>
    ),
    flag: (
      <>
        <path d="M5 21V4" />
        <path d="M5 4c5-3 9 3 14 0v11c-5 3-9-3-14 0" />
      </>
    ),
    question: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.5 9a2.6 2.6 0 1 1 4.4 1.9c-1 .9-1.9 1.3-1.9 2.6M12 17h.01" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    external: (
      <>
        <path d="M14 4h6v6M20 4l-9 9" />
        <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

export function Modern() {
  const [tab, setTab] = useState<'read' | 'flags' | 'setup'>('read');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('100');
  const [edition, setEdition] = useState(0);
  const [fontScale, setFontScale] = useState(1);
  const [wideText, setWideText] = useState(false);
  const [expanded, setExpanded] = useState<string[]>(['R-100-A']);
  const [askId, setAskId] = useState<string | null>(null);
  const [flagId, setFlagId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [flagNote, setFlagNote] = useState('');
  const [mobileContents, setMobileContents] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const filteredSections = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return sections;
    return sections.filter(section =>
      `${section.id} ${section.title} ${section.text.join(' ')} ${section.rules.map(rule => `${rule.title} ${rule.value}`).join(' ')}`
        .toLowerCase()
        .includes(term),
    );
  }, [query]);

  const jumpTo = (sectionId: string) => {
    setSelected(sectionId);
    setMobileContents(false);
    document
      .getElementById(`modern-section-${sectionId}`)
      ?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const toggleRule = (id: string) =>
    setExpanded(current =>
      current.includes(id)
        ? current.filter(item => item !== id)
        : [...current, id],
    );
  const handleTabKey = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: typeof tab,
  ) => {
    const order = ['read', 'flags', 'setup'] as const;
    let next: typeof tab | undefined;
    if (event.key === 'ArrowRight')
      next = order[(order.indexOf(current) + 1) % order.length];
    if (event.key === 'ArrowLeft')
      next = order[(order.indexOf(current) + order.length - 1) % order.length];
    if (event.key === 'Home') next = order[0];
    if (event.key === 'End') next = order[order.length - 1];
    if (next) {
      event.preventDefault();
      setTab(next);
      window.requestAnimationFrame(() =>
        document.getElementById(`pm-tab-${next}`)?.focus(),
      );
    }
  };

  return (
    <main className="pm-modern">
      <style>{`
        .pm-modern {
          --pm-ink: #152f3b; --pm-muted: #5c6d73; --pm-line: #d7e1df; --pm-paper: #fbfcf9;
          --pm-canvas: #f1f5f2; --pm-teal: #176b68; --pm-deep: #103f48; --pm-sky: #d9efeb;
          --pm-gold: #d1a45a; --pm-red: #a7463e; --pm-blue: #426a78;
          min-height: 100dvh; background: var(--pm-canvas); color: var(--pm-ink);
          font-family: 'Public Sans', sans-serif; font-size: 14px; line-height: 1.55;
        }
        .pm-modern * { box-sizing: border-box; }
        .pm-modern button, .pm-modern input, .pm-modern select, .pm-modern textarea { font: inherit; }
        .pm-modern button { cursor: pointer; }
        .pm-modern button:focus-visible, .pm-modern a:focus-visible, .pm-modern input:focus-visible,
        .pm-modern select:focus-visible, .pm-modern textarea:focus-visible { outline: 3px solid #d28a32; outline-offset: 3px; }
        .pm-topline { height: 5px; background: linear-gradient(90deg, var(--pm-teal) 0 72%, var(--pm-gold) 72% 100%); }
        .pm-shell { max-width: 1460px; margin: 0 auto; padding: 0 48px 72px; }
        .pm-masthead { min-height: 76px; display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--pm-line); }
        .pm-brand { display:flex; align-items:center; gap:12px; color:var(--pm-deep); font-weight:700; letter-spacing:-.02em; }
        .pm-brandmark { width:34px; height:34px; border-radius:9px 9px 9px 3px; background:var(--pm-deep); color:#f4f3e9; display:grid; place-items:center; }
        .pm-brand small { display:block; color:var(--pm-muted); font-size:10px; letter-spacing:.12em; text-transform:uppercase; font-weight:600; }
        .pm-utility { display:flex; align-items:center; gap:20px; color:var(--pm-muted); font-size:12px; }
        .pm-scope { display:flex; align-items:center; gap:8px; border-left:1px solid var(--pm-line); padding-left:20px; }
        .pm-dot { width:8px; height:8px; border-radius:50%; background:#4c8b75; box-shadow:0 0 0 3px #dcebe1; }
        .pm-title-row { display:flex; align-items:flex-end; justify-content:space-between; gap:24px; padding:30px 0 22px; }
        .pm-kicker { color:var(--pm-teal); text-transform:uppercase; letter-spacing:.14em; font-size:10px; font-weight:800; }
        .pm-title-row h1 { margin:6px 0 4px; font-size:clamp(28px,3vw,38px); line-height:1.1; letter-spacing:-.045em; font-weight:700; color:var(--pm-deep); }
        .pm-title-row p { margin:0; color:var(--pm-muted); font-size:14px; }
        .pm-private { white-space:nowrap; border:1px solid #c8d9d5; color:#45665f; background:#f6faf6; border-radius:999px; padding:7px 11px; display:flex; align-items:center; gap:7px; font-size:11px; font-weight:700; }
        .pm-tabs { display:flex; gap:4px; border-bottom:1px solid #bdcfcb; }
        .pm-tab { border:0; border-bottom:3px solid transparent; color:var(--pm-muted); background:transparent; min-height:48px; padding:0 18px; font-weight:700; display:flex; align-items:center; gap:9px; margin-bottom:-1px; }
        .pm-tab:hover { color:var(--pm-deep); background:#e9f0ed; }
        .pm-tab[aria-selected="true"] { color:var(--pm-deep); border-bottom-color:var(--pm-teal); }
        .pm-tab-count { font-size:10px; border-radius:99px; background:#e5ece8; padding:1px 7px; color:#55716b; }
        .pm-reading-layout { display:grid; grid-template-columns:250px minmax(0,1fr); gap:34px; padding-top:24px; align-items:start; }
        .pm-sidebar { position:sticky; top:14px; }
        .pm-manual-select { display:block; width:100%; border:1px solid #c5d4d0; border-radius:8px; padding:11px 12px; color:var(--pm-ink); background:var(--pm-paper); font-weight:700; }
        .pm-current-label { display:flex; gap:7px; align-items:center; margin:10px 1px 18px; color:#55716b; font-size:11px; }
        .pm-tiny-dot { width:7px; height:7px; border-radius:50%; background:#4d8a73; }
        .pm-side-heading { font-size:10px; letter-spacing:.12em; text-transform:uppercase; color:#788984; font-weight:800; margin:22px 0 9px; }
        .pm-search { position:relative; }
        .pm-search svg { position:absolute; left:11px; top:11px; color:#71817d; }
        .pm-search input { height:40px; width:100%; border:1px solid #c7d4d0; background:#fbfcf9; border-radius:7px; padding:0 11px 0 37px; color:var(--pm-ink); }
        .pm-search input::placeholder { color:#82908c; }
        .pm-outline { border-left:1px solid #cad7d3; margin-left:8px; padding-left:0; list-style:none; }
        .pm-outline li { margin:2px 0; }
        .pm-outline button { display:flex; align-items:flex-start; width:calc(100% + 1px); gap:10px; padding:8px 9px 8px 12px; margin-left:-1px; text-align:left; border:0; border-left:2px solid transparent; border-radius:0 6px 6px 0; background:transparent; color:#53666a; font-size:12px; line-height:1.35; }
        .pm-outline button:hover { background:#e6efeb; color:var(--pm-deep); }
        .pm-outline button[aria-current="location"] { border-left-color:var(--pm-teal); background:#e1eeea; color:var(--pm-deep); font-weight:700; }
        .pm-outline-id { min-width:29px; color:#879590; font-variant-numeric:tabular-nums; font-size:10px; padding-top:1px; }
        .pm-outline-empty { color:var(--pm-muted); font-size:12px; padding:10px; }
        .pm-side-note { margin-top:25px; border-top:1px solid var(--pm-line); padding-top:14px; color:#71817d; font-size:11px; line-height:1.55; }
        .pm-maincol { min-width:0; }
        .pm-editionbar { background:var(--pm-paper); border:1px solid var(--pm-line); border-radius:10px 10px 0 0; padding:13px 17px; display:flex; align-items:center; justify-content:space-between; gap:12px; }
        .pm-edition-meta { display:flex; align-items:center; gap:10px; min-width:0; }
        .pm-edition-icon { color:var(--pm-teal); }
        .pm-edition-name { font-size:13px; font-weight:700; color:var(--pm-deep); }
        .pm-edition-sub { font-size:11px; color:var(--pm-muted); margin-top:1px; }
        .pm-status { flex-shrink:0; border:1px solid #c6dbd1; border-radius:4px; color:#326859; background:#eff6f0; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.1em; padding:4px 7px; }
        .pm-controlbar { display:flex; align-items:center; justify-content:space-between; gap:12px; background:#edf3f0; border:1px solid var(--pm-line); border-top:0; padding:8px 16px; }
        .pm-control-label { color:#74837e; text-transform:uppercase; letter-spacing:.1em; font-size:9px; font-weight:800; margin-right:3px; }
        .pm-control-group { display:flex; align-items:center; gap:6px; }
        .pm-control-btn { border:1px solid transparent; background:transparent; color:#566d6a; border-radius:5px; min-height:30px; min-width:31px; display:inline-flex; align-items:center; justify-content:center; gap:6px; font-size:11px; padding:4px 8px; }
        .pm-control-btn:hover, .pm-control-btn[aria-pressed="true"] { border-color:#c7d8d2; background:#fbfcf9; color:var(--pm-deep); }
        .pm-control-btn.pm-text-size { font-weight:700; font-size:12px; }
        .pm-callout { border:1px solid #e8d9b7; border-top:0; background:#fbf5e8; color:#6d5832; padding:10px 16px; display:flex; gap:10px; align-items:flex-start; font-size:11px; line-height:1.5; }
        .pm-callout strong { color:#604a26; }
        .pm-book { background:var(--pm-paper); border:1px solid var(--pm-line); border-top:0; padding:8px 0 20px; border-radius:0 0 10px 10px; }
        .pm-book-info { margin:0 34px; padding:18px 0 14px; border-bottom:1px solid #e3eae6; display:flex; align-items:center; justify-content:space-between; gap:16px; color:var(--pm-muted); font-size:11px; }
        .pm-book-info strong { color:#45605d; font-weight:700; }
        .pm-section { margin:0 34px; padding:26px 0 28px; border-bottom:1px solid #e1e9e5; scroll-margin-top:18px; }
        .pm-section:last-child { border-bottom:0; }
        .pm-section-head { display:flex; align-items:flex-start; gap:15px; }
        .pm-section-number { font-size:11px; color:#778982; font-weight:700; font-variant-numeric:tabular-nums; padding-top:7px; min-width:30px; }
        .pm-section-title { margin:0; font-size:21px; line-height:1.3; letter-spacing:-.025em; color:var(--pm-deep); }
        .pm-section-title span { color:#83908a; font-weight:400; margin-right:6px; font-size:16px; }
        .pm-section-body { max-width:720px; margin:12px 0 0 45px; color:#344b50; font-size:15px; line-height:1.85; }
        .pm-section-body p { margin:0 0 12px; }
        .pm-sample-line { margin:13px 0 0 45px; padding:7px 10px; border-left:2px solid #d2a354; color:#806d4a; background:#fbf7ed; font-size:10px; letter-spacing:.015em; }
        .pm-rules { margin:18px 0 0 45px; border:1px solid #d8e4df; background:#f5f8f5; border-radius:8px; overflow:hidden; }
        .pm-rules-header { padding:10px 13px; display:flex; align-items:center; justify-content:space-between; gap:12px; border-bottom:1px solid #dfe8e3; }
        .pm-rules-header strong { color:#32554f; font-size:11px; }
        .pm-rules-header span { color:#798984; font-size:9px; text-transform:uppercase; letter-spacing:.1em; }
        .pm-rule { border-bottom:1px solid #e2e9e5; }
        .pm-rule:last-child { border-bottom:0; }
        .pm-rule-trigger { width:100%; display:flex; align-items:center; justify-content:space-between; gap:12px; border:0; background:transparent; padding:11px 13px; text-align:left; color:var(--pm-ink); }
        .pm-rule-trigger:hover { background:#edf4ef; }
        .pm-rule-titlegroup { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
        .pm-rule-title { font-size:12px; font-weight:700; color:#264e4b; }
        .pm-rule-type { padding:2px 6px; border-radius:3px; color:#526b62; border:1px solid #ccd9d1; font-size:9px; text-transform:uppercase; letter-spacing:.08em; font-weight:800; }
        .pm-rule-value { font-size:11px; color:#47625c; }
        .pm-rule-details { padding:0 13px 12px; font-size:11px; color:#5f716c; }
        .pm-rule-details dl { margin:0; display:grid; grid-template-columns:110px 1fr; gap:5px 12px; }
        .pm-rule-details dt { color:#81908a; }
        .pm-rule-details dd { margin:0; color:#435d56; }
        .pm-section-actions { margin:16px 0 0 45px; display:flex; flex-wrap:wrap; gap:8px; }
        .pm-action { border:1px solid #b9cec8; color:#1d625d; background:transparent; border-radius:6px; min-height:37px; padding:7px 11px; display:inline-flex; align-items:center; gap:7px; font-size:11px; font-weight:700; }
        .pm-action:hover { background:#eaf3ef; border-color:#8cafa4; }
        .pm-action.secondary { color:#6a6150; border-color:#d8ceba; }
        .pm-action.secondary:hover { background:#f8f3e8; }
        .pm-inline-panel { margin:12px 0 0 45px; padding:14px; border:1px solid #cbdcd5; border-radius:8px; background:#f5f9f6; }
        .pm-inline-panel h4 { margin:0 0 5px; font-size:12px; color:#244e49; }
        .pm-inline-panel p { margin:0 0 10px; font-size:11px; color:#62746e; }
        .pm-field { display:block; width:100%; border:1px solid #bacbc5; border-radius:5px; background:#fff; color:var(--pm-ink); padding:9px 10px; resize:vertical; }
        .pm-field-label { display:block; font-size:11px; font-weight:700; color:#385550; margin-bottom:5px; }
        .pm-help { display:block; margin-top:5px; font-size:10px; color:#72817b; }
        .pm-preview-disabled { margin-top:9px; display:inline-flex; align-items:center; gap:7px; color:#73817c; font-size:10px; }
        .pm-preview-disabled button { border:1px solid #d1dad5; color:#87918d; border-radius:5px; background:#e9eeea; min-height:32px; padding:5px 10px; cursor:not-allowed; }
        .pm-contents-toggle { display:none; }
        .pm-section-list { margin:0; }
        .pm-lower { padding-top:25px; display:grid; grid-template-columns:1fr 300px; gap:25px; }
        .pm-history-card, .pm-feedback-card { border:1px solid var(--pm-line); background:var(--pm-paper); border-radius:9px; padding:17px; }
        .pm-card-title { margin:0; color:var(--pm-deep); font-size:13px; letter-spacing:-.01em; display:flex; align-items:center; gap:8px; }
        .pm-card-hint { margin:5px 0 14px; font-size:10px; color:var(--pm-muted); }
        .pm-edition-row { border-top:1px solid #e5ebe7; padding:11px 0 0; margin-top:10px; display:flex; align-items:center; justify-content:space-between; gap:10px; }
        .pm-edition-row strong { display:block; font-size:11px; color:#38534e; }
        .pm-edition-row small { color:#788680; font-size:10px; }
        .pm-edition-tag { color:#6d7c76; font-size:9px; text-transform:uppercase; letter-spacing:.08em; border:1px solid #d4dfd9; border-radius:3px; padding:3px 5px; }
        .pm-edition-tag.current { color:#38705e; border-color:#c8dbd1; background:#f0f6f0; }
        .pm-feedback-card { background:#e9f1ed; border-color:#d5e1db; }
        .pm-feedback-card p { color:#566b64; font-size:11px; margin:8px 0 0; line-height:1.6; }
        .pm-feedback-card button { margin-top:12px; background:transparent; border:0; color:#1c6560; padding:0; font-size:10px; font-weight:700; text-decoration:underline; text-underline-offset:3px; }
        .pm-history-toggle { border:0; padding:0; background:transparent; display:flex; width:100%; align-items:center; justify-content:space-between; text-align:left; }
        .pm-footer { display:flex; justify-content:space-between; gap:16px; color:#7a8983; font-size:10px; margin-top:30px; border-top:1px solid var(--pm-line); padding-top:14px; }
        .pm-simple-page { margin-top:24px; background:var(--pm-paper); border:1px solid var(--pm-line); border-radius:10px; overflow:hidden; }
        .pm-page-banner { background:#e7efeb; padding:23px 26px; border-bottom:1px solid var(--pm-line); }
        .pm-page-banner .pm-kicker { margin-bottom:5px; }
        .pm-page-banner h2 { margin:0; color:var(--pm-deep); font-size:23px; letter-spacing:-.03em; }
        .pm-page-banner p { margin:5px 0 0; color:var(--pm-muted); font-size:12px; }
        .pm-page-content { padding:24px 26px 28px; }
        .pm-review-note { display:flex; gap:12px; border:1px solid #e2d6b9; background:#fbf6eb; padding:13px 15px; border-radius:7px; color:#665838; font-size:11px; max-width:820px; }
        .pm-review-note strong { color:#594824; }
        .pm-flag-item { padding:17px 0; border-bottom:1px solid #e4eae6; display:grid; grid-template-columns:1fr auto; gap:15px; align-items:start; }
        .pm-flag-item:last-child { border-bottom:0; }
        .pm-flag-meta { display:flex; flex-wrap:wrap; gap:8px; align-items:center; color:#75827d; font-size:10px; }
        .pm-flag-meta b { color:#36534d; font-size:12px; }
        .pm-flag-item p { margin:7px 0 0; font-size:12px; color:#425953; max-width:690px; }
        .pm-review-status { background:#f5efdf; color:#76633e; border:1px solid #e7d8b3; border-radius:4px; padding:4px 7px; font-size:9px; font-weight:800; text-transform:uppercase; letter-spacing:.08em; }
        .pm-blocked { color:#6b7873; font-size:10px; text-align:right; max-width:170px; }
        .pm-setup-grid { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
        .pm-setup-card { border:1px solid #d8e3de; border-radius:8px; padding:17px; background:#fbfcf9; }
        .pm-setup-card h3 { margin:0; font-size:13px; color:#31534d; }
        .pm-setup-card p { font-size:11px; color:#6d7b76; line-height:1.6; }
        .pm-setup-card label { display:block; color:#49625b; font-size:10px; font-weight:700; margin-top:11px; }
        .pm-setup-card input, .pm-setup-card select { display:block; width:100%; margin-top:5px; min-height:37px; border:1px solid #cbd8d2; border-radius:5px; padding:7px 9px; background:#f1f3ef; color:#7a8781; }
        .pm-setup-card input:disabled, .pm-setup-card select:disabled { opacity:.82; }
        .pm-setup-card .pm-preview-disabled { margin-top:14px; }
        .pm-mobile-shade { display:none; }
        @media (max-width: 900px) {
          .pm-shell { padding:0 25px 55px; }
          .pm-reading-layout { grid-template-columns:205px minmax(0,1fr); gap:21px; }
          .pm-lower { grid-template-columns:1fr; }
          .pm-feedback-card { display:grid; grid-template-columns:1fr auto; align-items:center; gap:0 14px; }
          .pm-feedback-card p { grid-column:1; }
          .pm-feedback-card button { grid-column:2; grid-row:1 / span 2; margin-top:0; }
        }
        @media (max-width: 650px) {
          .pm-shell { padding:0 16px 36px; }
          .pm-masthead { min-height:62px; }
          .pm-brandmark { width:30px; height:30px; }
          .pm-utility { font-size:10px; gap:0; }
          .pm-scope { padding-left:12px; }
          .pm-utility .pm-team-label { display:none; }
          .pm-title-row { padding:24px 0 19px; align-items:flex-start; flex-direction:column; gap:12px; }
          .pm-title-row h1 { font-size:30px; }
          .pm-tabs { margin:0 -16px; padding:0 8px; }
          .pm-tab { padding:0 12px; font-size:11px; gap:6px; }
          .pm-tab svg { width:15px; }
          .pm-reading-layout { display:block; padding-top:14px; }
          .pm-contents-toggle { display:flex; min-height:40px; width:100%; align-items:center; justify-content:space-between; background:#e5efeb; color:#254f4a; border:1px solid #cbdcd5; border-radius:7px; padding:7px 11px; font-size:11px; font-weight:700; }
          .pm-sidebar { display:none; position:static; margin-top:8px; background:#f9fbf8; border:1px solid var(--pm-line); border-radius:8px; padding:13px; }
          .pm-sidebar.pm-sidebar-open { display:block; }
          .pm-side-heading { margin-top:14px; }
          .pm-outline { max-height:220px; overflow:auto; }
          .pm-side-note { display:none; }
          .pm-editionbar { padding:11px; }
          .pm-edition-sub { max-width:200px; }
          .pm-controlbar { padding:7px 9px; }
          .pm-control-label { display:none; }
          .pm-control-btn { min-width:29px; padding:4px 6px; }
          .pm-control-btn.pm-show-wide { font-size:0; }
          .pm-callout { padding:9px 11px; }
          .pm-book-info { margin:0 16px; padding:14px 0 11px; align-items:flex-start; }
          .pm-section { margin:0 16px; padding:22px 0; }
          .pm-section-title { font-size:18px; }
          .pm-section-title span { font-size:13px; }
          .pm-section-body { margin-left:0; font-size:14px; line-height:1.8; }
          .pm-sample-line, .pm-rules, .pm-section-actions, .pm-inline-panel { margin-left:0; }
          .pm-rule-trigger { align-items:flex-start; }
          .pm-rule-value { display:none; }
          .pm-rule-details dl { grid-template-columns:88px 1fr; }
          .pm-lower { gap:13px; padding-top:14px; }
          .pm-footer { flex-direction:column; gap:5px; }
          .pm-setup-grid { grid-template-columns:1fr; }
          .pm-page-content, .pm-page-banner { padding-left:16px; padding-right:16px; }
          .pm-flag-item { grid-template-columns:1fr; }
          .pm-blocked { text-align:left; max-width:none; }
        }
      `}</style>
      <div className="pm-topline" />
      <div className="pm-shell">
        <header className="pm-masthead">
          <div className="pm-brand">
            <span className="pm-brandmark">
              <Icon name="book" size={18} />
            </span>
            <span>
              <small>QC Platform</small>Policy library
            </span>
          </div>
          <div className="pm-utility">
            <span className="pm-team-label">Quality control workspace</span>
            <span className="pm-scope">
              <span className="pm-dot" /> Authorized staff
            </span>
          </div>
        </header>

        <div className="pm-title-row">
          <div>
            <div className="pm-kicker">Reference · policy operations</div>
            <h1>Policy manual</h1>
            <p>Read the source. Follow the rule. Keep the record connected.</p>
          </div>
          <div className="pm-private">
            <span className="pm-dot" /> Staff reference
          </div>
        </div>

        <nav
          className="pm-tabs"
          role="tablist"
          aria-label="Policy manual workspace"
        >
          <button
            id="pm-tab-read"
            className="pm-tab"
            type="button"
            role="tab"
            tabIndex={tab === 'read' ? 0 : -1}
            aria-controls="pm-panel-read"
            aria-selected={tab === 'read'}
            onKeyDown={event => handleTabKey(event, 'read')}
            onClick={() => setTab('read')}
          >
            <Icon name="book" />
            Read
          </button>
          <button
            id="pm-tab-flags"
            className="pm-tab"
            type="button"
            role="tab"
            tabIndex={tab === 'flags' ? 0 : -1}
            aria-controls="pm-panel-flags"
            aria-selected={tab === 'flags'}
            onKeyDown={event => handleTabKey(event, 'flags')}
            onClick={() => setTab('flags')}
          >
            <Icon name="flag" />
            Flags and changes<span className="pm-tab-count">2</span>
          </button>
          <button
            id="pm-tab-setup"
            className="pm-tab"
            type="button"
            role="tab"
            tabIndex={tab === 'setup' ? 0 : -1}
            aria-controls="pm-panel-setup"
            aria-selected={tab === 'setup'}
            onKeyDown={event => handleTabKey(event, 'setup')}
            onClick={() => setTab('setup')}
          >
            <Icon name="settings" />
            Set up
          </button>
        </nav>

        {tab === 'read' && (
          <div id="pm-panel-read" role="tabpanel" aria-labelledby="pm-tab-read">
            <>
              <div className="pm-reading-layout">
                <button
                  className="pm-contents-toggle"
                  type="button"
                  aria-expanded={mobileContents}
                  onClick={() => setMobileContents(!mobileContents)}
                >
                  <span>Contents · {sections.length} sections</span>
                  <Icon name={mobileContents ? 'close' : 'menu'} size={16} />
                </button>
                <aside
                  className={`pm-sidebar ${mobileContents ? 'pm-sidebar-open' : ''}`}
                  aria-label="Manual navigation"
                >
                  <label className="pm-side-heading" htmlFor="pm-edition">
                    Choose a manual
                  </label>
                  <select
                    id="pm-edition"
                    className="pm-manual-select"
                    value={edition}
                    onChange={event => setEdition(Number(event.target.value))}
                  >
                    {editions.map((item, index) => (
                      <option value={index} key={item.edition}>
                        Sample policy manual · Edition {index === 0 ? '2' : '1'}
                      </option>
                    ))}
                  </select>
                  <div className="pm-current-label">
                    <span className="pm-tiny-dot" />
                    {edition === 0 ? 'Current edition' : 'Superseded edition'}
                  </div>
                  <label className="pm-side-heading" htmlFor="pm-search">
                    Find in this manual
                  </label>
                  <div className="pm-search">
                    <Icon name="search" size={16} />
                    <input
                      id="pm-search"
                      type="search"
                      value={query}
                      onChange={event => setQuery(event.target.value)}
                      placeholder="Search words or section"
                    />
                  </div>
                  <div className="pm-side-heading">
                    Contents{' '}
                    <span style={{fontWeight: 500, letterSpacing: 0}}>
                      ({filteredSections.length})
                    </span>
                  </div>
                  <nav aria-label="Manual contents">
                    <ul className="pm-outline">
                      {filteredSections.length ? (
                        filteredSections.map(section => (
                          <li key={section.id}>
                            <button
                              type="button"
                              aria-current={
                                selected === section.id ? 'location' : undefined
                              }
                              onClick={() => jumpTo(section.id)}
                            >
                              <span className="pm-outline-id">
                                {section.id}
                              </span>
                              <span>{section.title}</span>
                            </button>
                          </li>
                        ))
                      ) : (
                        <li className="pm-outline-empty">
                          No matching sections. Try another term.
                        </li>
                      )}
                    </ul>
                  </nav>
                  <p className="pm-side-note">
                    A rule is shown with its source section, value or formula,
                    effective date, and evidence level.
                  </p>
                </aside>

                <div className="pm-maincol">
                  <div className="pm-editionbar">
                    <div className="pm-edition-meta">
                      <span className="pm-edition-icon">
                        <Icon name="book" size={19} />
                      </span>
                      <div>
                        <div className="pm-edition-name">
                          Sample policy manual · Demonstration edition{' '}
                          {edition === 0 ? '2' : '1'}
                        </div>
                        <div className="pm-edition-sub">
                          In effect{' '}
                          {edition === 0 ? 'Jan 1, 2026' : 'Oct 1, 2025'} ·{' '}
                          {sections.length} sections
                        </div>
                      </div>
                    </div>
                    <span className="pm-status">
                      {edition === 0 ? 'Current' : 'Older edition'}
                    </span>
                  </div>
                  <div className="pm-controlbar" aria-label="Reading controls">
                    <div className="pm-control-group">
                      <span className="pm-control-label">Reading</span>
                      <button
                        className="pm-control-btn pm-text-size"
                        type="button"
                        aria-label="Decrease text size"
                        onClick={() =>
                          setFontScale(
                            Math.max(0.9, Number((fontScale - 0.1).toFixed(1))),
                          )
                        }
                      >
                        A−
                      </button>
                      <button
                        className="pm-control-btn pm-text-size"
                        type="button"
                        aria-label="Increase text size"
                        onClick={() =>
                          setFontScale(
                            Math.min(1.3, Number((fontScale + 0.1).toFixed(1))),
                          )
                        }
                      >
                        A+
                      </button>
                    </div>
                    <div className="pm-control-group">
                      <button
                        className="pm-control-btn pm-show-wide"
                        type="button"
                        aria-pressed={wideText}
                        onClick={() => setWideText(!wideText)}
                      >
                        <Icon name="expand" size={14} />
                        {wideText ? 'Comfort width' : 'Wide text'}
                      </button>
                      <button
                        className="pm-control-btn"
                        type="button"
                        onClick={() => setHistoryOpen(!historyOpen)}
                      >
                        <Icon name="history" size={14} />
                        Edition history
                      </button>
                    </div>
                  </div>
                  <div className="pm-callout">
                    <Icon name="question" size={16} />
                    <span>
                      <strong>
                        Demonstration content — not approved policy.
                      </strong>{' '}
                      This synthetic sample is for interface review only. Do not
                      rely on it for a service or case decision.
                    </span>
                  </div>
                  <div className="pm-book">
                    <div className="pm-book-info">
                      <span>
                        <strong>Source text</strong> · Related rules appear with
                        their source below.
                      </span>
                      <span>
                        Effective date:{' '}
                        {edition === 0 ? 'Jan 1, 2026' : 'Oct 1, 2025'}
                      </span>
                    </div>
                    {sections.map(section => (
                      <section
                        className="pm-section"
                        id={`modern-section-${section.id}`}
                        key={section.id}
                      >
                        <div className="pm-section-head">
                          <span className="pm-section-number">
                            {section.page} /{' '}
                            {sections.length.toString().padStart(2, '0')}
                          </span>
                          <h2 className="pm-section-title">
                            <span>{section.id}</span>
                            {section.title}
                          </h2>
                        </div>
                        <div
                          className="pm-section-body"
                          style={{
                            maxWidth: wideText ? 'none' : 720,
                            fontSize: `${15 * fontScale}px`,
                          }}
                        >
                          {section.text.map((paragraph, index) => (
                            <p key={index}>{paragraph}</p>
                          ))}
                        </div>
                        <div className="pm-sample-line">
                          SYNTHETIC SAMPLE TEXT · Not an approved policy
                          statement
                        </div>
                        {section.rules.length > 0 && (
                          <div className="pm-rules">
                            <div className="pm-rules-header">
                              <strong>
                                Rules derived from section {section.id}
                              </strong>
                              <span>
                                {section.rules.length} linked{' '}
                                {section.rules.length === 1 ? 'rule' : 'rules'}
                              </span>
                            </div>
                            {section.rules.map(rule => (
                              <div className="pm-rule" key={rule.id}>
                                <button
                                  type="button"
                                  className="pm-rule-trigger"
                                  aria-expanded={expanded.includes(rule.id)}
                                  onClick={() => toggleRule(rule.id)}
                                >
                                  <span className="pm-rule-titlegroup">
                                    <span className="pm-rule-title">
                                      {rule.title}
                                    </span>
                                    <span className="pm-rule-type">
                                      {rule.kind}
                                    </span>
                                    <span className="pm-rule-value">
                                      {rule.value}
                                    </span>
                                  </span>
                                  <Icon name="chevron" size={15} />
                                </button>
                                {expanded.includes(rule.id) && (
                                  <div className="pm-rule-details">
                                    <dl>
                                      <dt>Value / formula</dt>
                                      <dd>{rule.value}</dd>
                                      <dt>Effective from</dt>
                                      <dd>{rule.effective}</dd>
                                      <dt>Evidence level</dt>
                                      <dd>{rule.tier}</dd>
                                      <dt>Source link</dt>
                                      <dd>{rule.source}</dd>
                                    </dl>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="pm-section-actions">
                          <button
                            type="button"
                            className="pm-action"
                            onClick={() => {
                              setAskId(
                                askId === section.id ? null : section.id,
                              );
                              setFlagId(null);
                            }}
                          >
                            <Icon name="question" size={15} />
                            Ask about this section
                          </button>
                          <button
                            type="button"
                            className="pm-action secondary"
                            onClick={() => {
                              setFlagId(
                                flagId === section.id ? null : section.id,
                              );
                              setAskId(null);
                            }}
                          >
                            <Icon name="flag" size={15} />
                            Flag unclear or wrong
                          </button>
                        </div>
                        {askId === section.id && (
                          <div className="pm-inline-panel">
                            <h4>Ask about section {section.id}</h4>
                            <p>
                              Questions are advice only. They do not change
                              policy or determine a case. This preview does not
                              send or retain questions.
                            </p>
                            <label
                              className="pm-field-label"
                              htmlFor={`pm-question-${section.id}`}
                            >
                              Your question
                            </label>
                            <textarea
                              id={`pm-question-${section.id}`}
                              className="pm-field"
                              rows={2}
                              value={question}
                              onChange={event =>
                                setQuestion(event.target.value)
                              }
                              placeholder="Ask about wording or a linked rule"
                            />
                            <span className="pm-help">
                              Do not enter personal or case-identifying
                              information.
                            </span>
                            <div className="pm-preview-disabled">
                              <button type="button" disabled>
                                Ask unavailable in preview
                              </button>
                              <span>Nothing will be submitted.</span>
                            </div>
                          </div>
                        )}
                        {flagId === section.id && (
                          <div className="pm-inline-panel">
                            <h4>Flag section {section.id}</h4>
                            <p>
                              Staff flags go to director review. The person who
                              raised a flag cannot decide it.
                            </p>
                            <label
                              className="pm-field-label"
                              htmlFor={`pm-flag-${section.id}`}
                            >
                              What is unclear or wrong?
                            </label>
                            <textarea
                              id={`pm-flag-${section.id}`}
                              className="pm-field"
                              rows={2}
                              value={flagNote}
                              onChange={event =>
                                setFlagNote(event.target.value)
                              }
                              placeholder="Describe the concern; do not include case details"
                            />
                            <div className="pm-preview-disabled">
                              <button type="button" disabled>
                                Submit unavailable in preview
                              </button>
                              <span>No flag is being sent.</span>
                            </div>
                          </div>
                        )}
                      </section>
                    ))}
                  </div>
                </div>
              </div>
              <div className="pm-lower">
                <section className="pm-history-card">
                  <button
                    className="pm-history-toggle"
                    type="button"
                    aria-expanded={historyOpen}
                    onClick={() => setHistoryOpen(!historyOpen)}
                  >
                    <span>
                      <span className="pm-card-title">
                        <Icon name="history" size={16} />
                        Edition history
                      </span>
                      <span className="pm-card-hint">
                        Manual editions retain their dates and status.
                      </span>
                    </span>
                    <Icon name="chevron" size={16} />
                  </button>
                  {historyOpen &&
                    editions.map((item, index) => (
                      <div className="pm-edition-row" key={item.edition}>
                        <div>
                          <strong>{item.edition}</strong>
                          <small>Effective {item.date}</small>
                        </div>
                        <span
                          className={`pm-edition-tag ${index === 0 ? 'current' : ''}`}
                        >
                          {item.status}
                        </span>
                      </div>
                    ))}
                </section>
                <aside className="pm-feedback-card">
                  <span className="pm-card-title">
                    <Icon name="flag" size={16} />A note on staff feedback
                  </span>
                  <p>
                    Flags are reviewed by a director. A person who raised a flag
                    cannot decide its outcome. Sample entries in this mockup are
                    illustrative only.
                  </p>
                  <button type="button" onClick={() => setTab('flags')}>
                    View flags and changes <Icon name="arrow" size={13} />
                  </button>
                </aside>
              </div>
            </>
          </div>
        )}

        {tab === 'flags' && (
          <section
            id="pm-panel-flags"
            role="tabpanel"
            aria-labelledby="pm-tab-flags"
            className="pm-simple-page"
          >
            <div className="pm-page-banner">
              <div className="pm-kicker">Review queue · Sample records</div>
              <h2 id="pm-flags-title">Flags and edition changes</h2>
              <p>
                Trace staff feedback and compare what changed between manual
                editions.
              </p>
            </div>
            <div className="pm-page-content">
              <div className="pm-review-note">
                <Icon name="check" size={17} />
                <span>
                  <strong>Review safeguard.</strong> A director decides each
                  staff flag. The person who raised it cannot decide it. This
                  preview does not record decisions or submit changes.
                </span>
              </div>
              <h3 className="pm-card-title" style={{marginTop: 24}}>
                Open items <span className="pm-tab-count">2 samples</span>
              </h3>
              <div className="pm-flag-item">
                <div>
                  <div className="pm-flag-meta">
                    <b>Section 110 · Reviewing a record</b>
                    <span>Staff flag · Demonstration edition 2</span>
                    <span>Raised Feb 12, 2026</span>
                  </div>
                  <p>
                    Sample concern: the illustrative wording may need a clearer
                    link to its derived evidence check. Synthetic note for
                    display only.
                  </p>
                  <div className="pm-help">
                    Raised by: Sample staff member · Demo entry
                  </div>
                </div>
                <div>
                  <span className="pm-review-status">Director review</span>
                  <div className="pm-blocked" style={{marginTop: 8}}>
                    Raised by this staff member — decision unavailable to them
                  </div>
                </div>
              </div>
              <div className="pm-flag-item">
                <div>
                  <div className="pm-flag-meta">
                    <b>Section 120 · Recording a decision</b>
                    <span>Edition change · Demonstration edition 1 → 2</span>
                    <span>Effective Jan 1, 2026</span>
                  </div>
                  <p>
                    Sample edition comparison: wording was revised in the
                    demonstration text. No real policy change is represented.
                  </p>
                  <div className="pm-help">
                    Linked rule impact: none in this sample · No case impact
                    data
                  </div>
                </div>
                <div>
                  <span className="pm-review-status">Change notice</span>
                </div>
              </div>
              <div className="pm-preview-disabled" style={{marginTop: 18}}>
                <button type="button" disabled>
                  Decision actions unavailable in preview
                </button>
                <span>
                  Only an authorized, eligible director can decide a flag.
                </span>
              </div>
            </div>
          </section>
        )}

        {tab === 'setup' && (
          <section
            id="pm-panel-setup"
            role="tabpanel"
            aria-labelledby="pm-tab-setup"
            className="pm-simple-page"
          >
            <div className="pm-page-banner">
              <div className="pm-kicker">
                Manual administration · Preview only
              </div>
              <h2 id="pm-setup-title">Set up</h2>
              <p>
                Edition loading and split profiles are presented as a workflow
                preview. Nothing is saved from this screen.
              </p>
            </div>
            <div className="pm-page-content">
              <div className="pm-review-note">
                <Icon name="clock" size={17} />
                <span>
                  <strong>Traceable editions.</strong> Each loaded manual
                  edition carries its own effective date. Older editions remain
                  available for comparison rather than being overwritten.
                </span>
              </div>
              <div className="pm-setup-grid" style={{marginTop: 18}}>
                <div className="pm-setup-card">
                  <h3>Load a new edition</h3>
                  <p>
                    Identify the manual, edition, effective date, and source
                    before preparing a new edition for review.
                  </p>
                  <label>
                    Manual name
                    <input disabled value="Sample policy manual" readOnly />
                  </label>
                  <label>
                    Edition
                    <input disabled value="Demonstration edition 3" readOnly />
                  </label>
                  <label>
                    Effective from
                    <input type="date" disabled value="2026-07-01" readOnly />
                  </label>
                  <label>
                    Split profile
                    <select disabled value="numbered">
                      <option value="numbered">
                        Numbered headings · sample
                      </option>
                    </select>
                  </label>
                  <div className="pm-preview-disabled">
                    <button type="button" disabled>
                      Loading unavailable in preview
                    </button>
                    <span>Not saved or submitted.</span>
                  </div>
                </div>
                <div className="pm-setup-card">
                  <h3>Compare editions</h3>
                  <p>
                    Review sections added, removed, or changed, then inspect
                    linked rules and any impacts before director review.
                  </p>
                  <label>
                    Older edition
                    <select disabled value="edition1">
                      <option value="edition1">Demonstration edition 1</option>
                    </select>
                  </label>
                  <label>
                    Newer edition
                    <select disabled value="edition2">
                      <option value="edition2">Demonstration edition 2</option>
                    </select>
                  </label>
                  <div
                    style={{
                      borderTop: '1px solid #e2eae5',
                      marginTop: 15,
                      paddingTop: 13,
                      color: '#61746c',
                      fontSize: 11,
                    }}
                  >
                    <strong style={{color: '#375a50'}}>
                      Example comparison
                    </strong>
                    <div style={{marginTop: 5}}>
                      1 changed section · 0 added · 0 removed · 1 linked sample
                      rule
                    </div>
                  </div>
                  <div className="pm-preview-disabled">
                    <button type="button" disabled>
                      Compare unavailable in preview
                    </button>
                    <span>Example counts only.</span>
                  </div>
                </div>
              </div>
              <div className="pm-history-card" style={{marginTop: 16}}>
                <h3 className="pm-card-title">
                  <Icon name="settings" size={16} />
                  Split profiles
                </h3>
                <p className="pm-card-hint" style={{marginBottom: 0}}>
                  Profiles describe how a source document is split into numbered
                  manual sections. A later edition is split using the selected
                  profile; existing editions retain their original section
                  structure.
                </p>
              </div>
            </div>
          </section>
        )}

        <footer className="pm-footer">
          <span>QC Platform · Policy reference</span>
          <span>
            Synthetic content for interface review only · No actions are
            persisted
          </span>
        </footer>
      </div>
    </main>
  );
}
