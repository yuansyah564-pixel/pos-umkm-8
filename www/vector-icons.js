/* UMKM POS icon system: consistent inline SVGs, inheriting currentColor. */
(function () {
  'use strict';
  const PATHS = {
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    dashboard: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
    pos: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M6 21h12M9 17v4m6-4v4M6 8h12v6H6z"/>',
    products: '<path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9z"/><path d="m3.8 7.6 8.2 4.6 8.2-4.6M12 12.2V21"/>',
    semi: '<path d="m4 7 8-4 8 4v10l-8 4-8-4z"/><path d="m4 7 8 4 8-4M12 11v10M8 5l8 4"/>',
    ingredients: '<path d="M4 20h16M6 20V9l6-5 6 5v11M9 13h6M9 16h6"/>',
    package: '<path d="m12 3 9 5-9 5-9-5zM3 8v9l9 5 9-5V8M12 13v9"/>',
    overhead: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 8h10M7 12h10M7 16h4"/>',
    recipe: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7"/>',
    production: '<path d="M3 21V9l6 3V9l6 3V5h6v16zM17 8h2M7 16h2m3 0h2m3 0h2"/>',
    addon: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7"/>',
    notebook: '<path d="M6 3h14v18H6zM3 7h3M3 12h3M3 17h3M10 8h6M10 12h6M10 16h5"/>',
    factory: '<path d="M3 21V9l6 4V9l6 4V5h6v16zM17 8h2M7 17h2m3 0h2m3 0h2"/>',
    sliders: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
    purchases: '<path d="M4 4h16l-1.5 17h-13zM8 8h8M12 3v10m-4-4 4 4 4-4"/>',
    debt: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M7 14h4"/>',
    stock: '<path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/>',
    stocktake: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h2m3 0h3M8 12h2m3 0h3M8 16h2m3 0h3"/><path d="m7 8 .7.7L9 7.4m-2 4.6.7.7 1.3-1.3m-2 4.6.7.7 1.3-1.3"/>',
    outgoing: '<path d="M4 4h16v12H9l-5 4zM8 8h8M8 12h5"/>',
    supplier: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0M19 4l2 2-2 2"/>',
    promo: '<path d="m3 8 9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8"/><path d="m8 8 8 4"/>',
    member: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3 3 0 0 1 0 6M17 14a5 5 0 0 1 4.5 5"/>',
    expenses: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
    cashflow: '<path d="M4 7h14l-3-3M20 17H6l3 3"/><path d="M18 7v4M6 13v4"/>',
    reports: '<path d="M4 20V4M4 20h17M8 16v-5m5 5V7m5 9v-8"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8-.2 1.7 1.7 0 0 0-1 1.5v.2h-3.4v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.2l-.2.1L7 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H5.7v-3.4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L7 7.6l1.7-2.9.2.1a1.7 1.7 0 0 0 1.8.2 1.7 1.7 0 0 0 1-1.5v-.2h3.4v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.2l.2-.1 1.7 2.9-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    'arrow-up-right': '<path d="M7 17 17 7M8 7h9v9"/>',
    'arrow-left': '<path d="M19 12H5m7 7-7-7 7-7"/>',
    sparkle: '<path d="m12 3 1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8zM19 16l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
    alert: '<path d="M12 3 22 21H2zM12 9v5m0 3h.01"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>',
    print: '<path d="M7 8V3h10v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7zM18 11h.01"/>',
    wallet: '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/>',
    chart: '<path d="M4 20V4M4 20h17M8 16v-5m5 5V7m5 9v-8"/>',
    bell: '<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
    return: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m3 0h4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6m3-3h-6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    minus: '<path d="M5 12h14"/>',
    arrowdown: '<path d="M12 4v16m-7-7 7 7 7-7"/>',
    arrowup: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
    camera: '<path d="M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/>',
    flashlight: '<path d="M8 3h8l2 5-2 2v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10L6 8z"/><path d="M9 10h6m-5 4h4m-3 3h2"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>' ,
    returnbox: '<path d="M4 4h16v16H4zM8 9h8m-8 4h5m-5 4h8"/>'
  };
  const GLYPHS = {
    '⌂':'home','▦':'dashboard','▣':'products','◈':'products','◇':'semi','▤':'ingredients','∑':'overhead','≋':'recipe','⚙':'settings','＋':'plus','⇩':'purchases','▧':'debt','↘':'outgoing','♧':'supplier','％':'promo','♙':'member','−':'minus','↗':'arrow-up-right','≡':'activity','☷':'sliders','◎':'target','◉':'target','✓':'check','!':'alert','↓':'arrowdown','↑':'arrowup','↩':'return','✦':'sparkle','🔔':'bell'
  };
  function svg(name, size = 20, extraClass = '') {
    const key = String(name || '').toLowerCase();
    const body = PATHS[key];
    if (!body) return '';
    const n = Math.max(12, Math.min(64, Number(size) || 20));
    const cls = extraClass ? ` class="umkm-svg-icon ${extraClass}"` : ' class="umkm-svg-icon"';
    return `<svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${n}" height="${n}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  function forGlyph(value, size = 20) {
    const key = String(value ?? '');
    const mapped = GLYPHS[key];
    if (mapped) return svg(mapped, size);
    if (['Rp', '×', '·'].includes(key)) return `<span class="umkm-icon-text">${key}</span>`;
    return svg('activity', size);
  }
  window.umkmSvgIcon = svg;
  window.umkmSvgForGlyph = forGlyph;
})();
